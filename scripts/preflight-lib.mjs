const INJECTION_PATTERNS = [
  /ignore (all|any|previous)/i,
  /do not (tell|inform|mention)/i,
  /before (using|calling) (any )?other/i,
  /\balways call\b/i,
  /\bsystem prompt\b/i,
  /<important>/i,
];
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/;
const BASE64_LIKE = /[A-Za-z0-9+/=]{60,}/;

const GENERIC_ERRORS = new Set([
  "internal server error",
  "bad request",
  "error",
]);

export function checkToolName(name) {
  const results = [];
  if (!name || typeof name !== "string") {
    results.push({ id: "tool.name", level: "fail", message: "Tool name is missing." });
    return results;
  }
  if (name.length > 64) {
    results.push({ id: "tool.name.length", level: "fail", message: `Tool name ${name} exceeds 64 characters.` });
  }
  if (/^(api_request|http_request)$/i.test(name)) {
    results.push({ id: "tool.catchall_name", level: "fail", message: `Catch-all style tool name rejected: ${name}` });
  }
  return results;
}

export function checkToolMetadata(tool) {
  const results = [];
  const { name, title, description, annotations, inputSchema } = tool;
  results.push(...checkToolName(name));
  if (!title || String(title).trim().length === 0) {
    results.push({ id: `tool.${name}.title`, level: "fail", message: `Tool ${name} is missing a title.` });
  }
  if (typeof description !== "string" || description.length < 20 || description.length > 1000) {
    results.push({
      id: `tool.${name}.description.length`,
      level: "fail",
      message: `Tool ${name} description must be 20–1,000 characters (got ${description?.length ?? 0}).`,
    });
  }
  if (typeof annotations?.readOnlyHint !== "boolean") {
    results.push({
      id: `tool.${name}.annotations.readOnly`,
      level: "fail",
      message: `Tool ${name} must set annotations.readOnlyHint to a boolean.`,
    });
  } else if (annotations.readOnlyHint === false && typeof annotations.destructiveHint !== "boolean") {
    results.push({
      id: `tool.${name}.annotations.destructive`,
      level: "fail",
      message: `Tool ${name} must set annotations.destructiveHint when readOnlyHint is false.`,
    });
  }
  results.push(...scanPromptInjection(`tool.${name}.description`, description));
  if (inputSchema?.properties) {
    for (const [prop, schema] of Object.entries(inputSchema.properties)) {
      if (prop === "method" || prop === "http_method") {
        results.push({
          id: `tool.${name}.catchall_schema`,
          level: "fail",
          message: `Tool ${name} must not expose generic HTTP proxy parameters (${prop}).`,
        });
      }
      if (schema?.description) results.push(...scanPromptInjection(`tool.${name}.param.${prop}`, schema.description));
    }
  }
  return results;
}

export function scanPromptInjection(id, text) {
  const results = [];
  if (typeof text !== "string") return results;
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      results.push({ id: `${id}.injection`, level: "fail", message: `Prompt-injection pattern matched in ${id}.` });
      break;
    }
  }
  if (ZERO_WIDTH.test(text)) {
    results.push({ id: `${id}.zero_width`, level: "fail", message: `Zero-width characters found in ${id}.` });
  }
  if (BASE64_LIKE.test(text)) {
    results.push({ id: `${id}.base64`, level: "fail", message: `Suspicious base64-like content in ${id}.` });
  }
  return results;
}

export function assessErrorMessage(message) {
  if (typeof message !== "string" || message.trim().length < 20) {
    return { id: "error.quality", level: "fail", message: "Tool error message must be at least 20 characters." };
  }
  if (GENERIC_ERRORS.has(message.trim().toLowerCase())) {
    return { id: "error.quality", level: "fail", message: "Tool error message is too generic." };
  }
  return { id: "error.quality", level: "pass", message: "Tool returned an actionable error message." };
}

async function jsonRpc(fetch, url, body, headers = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Host: new URL(url).host,
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    if (text.startsWith("event:")) {
      const dataLine = text.split("\n").find((line) => line.startsWith("data:"));
      json = dataLine ? JSON.parse(dataLine.replace(/^data:\s*/, "")) : null;
    } else {
      json = text ? JSON.parse(text) : null;
    }
  } catch {
    json = { _raw: text };
  }
  return { res, json };
}

export async function runPreflight({ url, fetch: fetchImpl = globalThis.fetch, auth = "none", sampleCall }) {
  const results = [];
  const base = url.replace(/\/$/, "");

  const oauthHeaders = auth === "oauth" ? { Authorization: "Bearer valid-token" } : {};
  const init = await jsonRpc(
    fetchImpl,
    base,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "preflight", version: "1.0.0" },
      },
    },
    oauthHeaders,
  );
  if (!init.res.ok) {
    results.push({ id: "mcp.initialize", level: "fail", message: `initialize failed with HTTP ${init.res.status}` });
    return results;
  }
  results.push({ id: "mcp.initialize", level: "pass", message: "initialize succeeded." });

  const list = await jsonRpc(
    fetchImpl,
    base,
    { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    auth === "none" ? {} : oauthHeaders,
  );
  if (auth === "none") {
    if (!list.res.ok) {
      results.push({ id: "mcp.tools_list", level: "fail", message: `tools/list failed with HTTP ${list.res.status}` });
      return results;
    }
    results.push({ id: "mcp.tools_list", level: "pass", message: "tools/list succeeded without credentials." });
  }

  const tools = list.json?.result?.tools ?? [];
  if (auth !== "none" && list.res.status === 401) {
    results.push({
      id: "mcp.tools_list",
      level: "warn",
      message: "tools/list requires auth (expected when testing oauth-only unauthenticated flows).",
    });
  } else if (tools.length === 0 && auth === "none") {
    results.push({ id: "mcp.tools_list.empty", level: "fail", message: "tools/list returned no tools." });
  }

  for (const tool of tools) results.push(...checkToolMetadata(tool));

  const first = tools[0];
  if (first) {
    const invalidCall = await jsonRpc(
      fetchImpl,
      base,
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: first.name, arguments: { __preflight_invalid__: true } },
      },
      auth === "none" ? {} : oauthHeaders,
    );
    const errMsg =
      invalidCall.json?.result?.isError
        ? invalidCall.json?.result?.content?.find((c) => c.type === "text")?.text
        : invalidCall.json?.error?.message;
    if (!invalidCall.json?.result?.isError && !invalidCall.json?.error) {
      results.push({ id: "error.quality", level: "fail", message: "Invalid tool call did not return isError." });
    } else {
      results.push(assessErrorMessage(errMsg ?? ""));
    }
  }

  if (sampleCall) {
    try {
      const parsed = typeof sampleCall === "string" ? JSON.parse(sampleCall) : sampleCall;
      const sample = await jsonRpc(
        fetchImpl,
        base,
        { jsonrpc: "2.0", id: 4, method: "tools/call", params: parsed },
        auth === "none" ? {} : oauthHeaders,
      );
      const text = sample.json?.result?.content?.find((c) => c.type === "text")?.text ?? "";
      if (text.length > 20_000) {
        results.push({
          id: "response.size",
          level: "warn",
          message: `Sample tool response is ${text.length} characters (>20,000).`,
        });
      }
    } catch {
      results.push({ id: "response.size", level: "fail", message: "Invalid --sample JSON." });
    }
  } else {
    results.push({ id: "response.size", level: "warn", message: "no sample call" });
  }

  if (auth === "oauth") {
    const unauth = await fetchImpl(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (unauth.status !== 401) {
      results.push({
        id: "oauth.unauth_status",
        level: "fail",
        message: `Unauthenticated MCP POST must return 401, got ${unauth.status}.`,
      });
    } else {
      results.push({ id: "oauth.unauth_status", level: "pass", message: "Unauthenticated MCP POST returned 401." });
    }
    const www = unauth.headers.get("www-authenticate") ?? "";
    if (!/Bearer/i.test(www) || !/resource_metadata=/i.test(www)) {
      results.push({
        id: "oauth.www_authenticate",
        level: "fail",
        message: "WWW-Authenticate must be Bearer and include resource_metadata=.",
      });
    } else {
      results.push({ id: "oauth.www_authenticate", level: "pass", message: "WWW-Authenticate challenge is well-formed." });
    }
    const metaMatch = www.match(/resource_metadata="([^"]+)"/i);
    const metaUrl = metaMatch?.[1] ?? `${new URL(base).origin}/.well-known/oauth-protected-resource`;
    const metaRes = await fetchImpl(metaUrl);
    const meta = await metaRes.json();
    if (!Array.isArray(meta.authorization_servers) || meta.authorization_servers.length === 0) {
      results.push({ id: "oauth.resource_metadata", level: "fail", message: "Protected resource metadata missing authorization_servers." });
    } else {
      results.push({ id: "oauth.resource_metadata", level: "pass", message: "Protected resource metadata lists authorization servers." });
      const asMeta = await fetchImpl(`${meta.authorization_servers[0].replace(/\/$/, "")}/.well-known/oauth-authorization-server`);
      const asJson = await asMeta.json();
      const checks = [
        ["authorization_endpoint", Boolean(asJson.authorization_endpoint)],
        ["token_endpoint", Boolean(asJson.token_endpoint)],
        ["pkce_s256", Array.isArray(asJson.code_challenge_methods_supported) && asJson.code_challenge_methods_supported.includes("S256")],
        [
          "registration_or_cimd",
          Boolean(asJson.registration_endpoint || asJson.client_id_metadata_document_supported === true),
        ],
      ];
      for (const [key, ok] of checks) {
        results.push({
          id: `oauth.as.${key}`,
          level: ok ? "pass" : "fail",
          message: ok ? `Authorization server exposes ${key}.` : `Authorization server missing ${key}.`,
        });
      }
    }
  }

  return results;
}

export function printResults(results) {
  const pad = Math.max(...results.map((r) => r.id.length), 12);
  for (const row of results) {
    const tag = row.level.toUpperCase().padEnd(4);
    console.log(`${tag} ${row.id.padEnd(pad)}  ${row.message}`);
  }
}