// @ts-nocheck
import { describe, expect, it, vi, beforeEach } from "vitest";
import { OAuthResourceServer } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import { runPreflight } from "../scripts/preflight-lib.mjs";
import { createMcpServerFactory } from "../mcp-server/src/create-server.js";
import { workerContextForUser } from "../mcp-server/src/testing.js";

const MCP_URL = "http://127.0.0.1:8788/mcp";
const AUTH_URL = "http://127.0.0.1:8787";

function buildOAuthFetch(handler: ReturnType<typeof createMcpHandler>, validToken: string) {
  const resource = new OAuthResourceServer({
    resourceMetadata: {
      resource: MCP_URL,
      authorization_servers: [AUTH_URL],
    },
    requiredScopes: ["mcp:read"],
    validateToken: () => async (_resource: string, token: string) => {
      if (token !== validToken) return null;
      return {
        audience: MCP_URL,
        scope: ["mcp:read", "mcp:write", "offline_access"],
        clientId: "client",
        token,
        props: workerContextForUser({
          userId: "1",
          login: "alice",
          upstreamAccessToken: "gho_alice",
          scopes: ["mcp:read", "mcp:write"],
        }).props,
      };
    },
    handler: {
      fetch(request, env, ctx) {
        return handler(request, env, ctx);
      },
    },
  });

  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/.well-known/oauth-authorization-server")) {
      return new Response(
        JSON.stringify({
          authorization_endpoint: `${AUTH_URL}/authorize`,
          token_endpoint: `${AUTH_URL}/token`,
          code_challenge_methods_supported: ["S256"],
          registration_endpoint: `${AUTH_URL}/oauth/register`,
        }),
        { headers: { "Content-Type": "application/json" } },
      );
    }
  if (url.includes("/.well-known/oauth-protected-resource")) {
      return new Response(
        JSON.stringify({
          resource: MCP_URL,
          authorization_servers: [AUTH_URL],
        }),
        { headers: { "Content-Type": "application/json" } },
      );
    }
    const request = new Request(url, init);
    return resource.fetch(request, {} as never, {} as never);
  };
}

describe("preflight against in-process worker", () => {
  beforeEach(() => {
    delete globalThis.__mcpStarterRateLimiter;
  });

  it("passes directory checks without oauth", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.github.com")) {
        return new Response(JSON.stringify({ id: 1, login: "alice" }), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    });
    const handler = createMcpHandler(createMcpServerFactory({ fetchImpl: fetchMock as typeof fetch }), {
      route: "/mcp",
    });
    const ctx = workerContextForUser({
      userId: "1",
      login: "alice",
      upstreamAccessToken: "gho_alice",
      scopes: ["mcp:read", "mcp:write"],
    });
    const boundFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes("/mcp")) return new Response("not found", { status: 404 });
      return handler(new Request(url, init), {}, ctx);
    };
    const results = await runPreflight({ url: MCP_URL, fetch: boundFetch as typeof fetch, auth: "none" });
    expect(results.some((r) => r.level === "fail")).toBe(false);
  });

  it("validates oauth discovery requirements", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.github.com")) {
        return new Response(JSON.stringify({ id: 1, login: "alice" }), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    });
    const handler = createMcpHandler(createMcpServerFactory({ fetchImpl: fetchMock as typeof fetch }), {
      route: "/mcp",
    });
    const oauthFetch = buildOAuthFetch(handler, "valid-token");
    const results = await runPreflight({
      url: MCP_URL,
      fetch: oauthFetch as typeof fetch,
      auth: "oauth",
    });
    const failures = results.filter((r) => r.level === "fail");
    expect(failures).toEqual([]);
  });
});