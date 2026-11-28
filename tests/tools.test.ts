import { describe, expect, it, vi, beforeEach } from "vitest";
import { callTool, initializeAndListTools } from "./helpers/mcp-client.js";
import { createTestMcpHandler, workerContextForUser } from "../mcp-server/src/testing.js";

const userA = {
  userId: "1",
  login: "alice",
  upstreamAccessToken: "token-alice",
  scopes: ["mcp:read", "mcp:write"],
};

function githubFetchForIsolation() {
  return vi.fn(async (input: RequestInfo, init?: RequestInit) => {
    const auth = String((init?.headers as Record<string, string>)?.Authorization ?? "");
    const url = String(input);
    if (url.endsWith("/user")) {
      const login = auth.includes("alice") ? "alice" : "bob";
      return new Response(JSON.stringify({ id: login === "alice" ? 1 : 2, login }), { status: 200 });
    }
    if (url.includes("/repos/") && init?.method === "POST") {
      return new Response(JSON.stringify({ number: 9, html_url: "https://github.com/a/r/issues/9" }), {
        status: 201,
      });
    }
    if (url.includes("/issues/") && init?.method === "PATCH") {
      return new Response(JSON.stringify({ number: 9, state: "closed" }), { status: 200 });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  });
}

describe("mcp tools", () => {
  beforeEach(() => {
    delete globalThis.__mcpStarterRateLimiter;
  });

  it("lists four tools with annotations", async () => {
    const { handler } = createTestMcpHandler({ fetchImpl: githubFetchForIsolation() as typeof fetch });
    const ctx = workerContextForUser(userA);
    const { status, body } = await initializeAndListTools(handler, ctx);
    if (status !== 200) {
      throw new Error(`MCP failed: ${status} ${JSON.stringify(body)}`);
    }
    const tools = (body as { result: { tools: unknown[] } }).result.tools;
    expect(tools).toHaveLength(4);
    for (const tool of tools as Array<{ annotations: { readOnlyHint: boolean } }>) {
      expect(typeof tool.annotations.readOnlyHint).toBe("boolean");
    }
  });

  it("whoami returns login and scopes", async () => {
    const { handler } = createTestMcpHandler({ fetchImpl: githubFetchForIsolation() as typeof fetch });
    const ctx = workerContextForUser(userA);
    await initializeAndListTools(handler, ctx);
    const { body } = await callTool(handler, "whoami", {}, ctx);
    const text = (body as { result: { content: { text: string }[] } }).result.content[0].text;
    const payload = JSON.parse(text);
    expect(payload.login).toBe("alice");
    expect(payload.grantedScopes).toContain("mcp:read");
  });

  it("rejects create_issue without confirm", async () => {
    const { handler } = createTestMcpHandler({ fetchImpl: githubFetchForIsolation() as typeof fetch });
    const ctx = workerContextForUser(userA);
    await initializeAndListTools(handler, ctx);
    const { body } = await callTool(handler, "create_issue", {
      repo: "octo/demo",
      title: "Hello",
      confirm: false,
    }, ctx);
    const result = (body as { result: { isError?: boolean; content: { text: string }[] } }).result;
    expect(result.isError).toBe(true);
    expect(result.content[0].text.length).toBeGreaterThan(20);
  });

  it("uses caller token for upstream GitHub calls", async () => {
    const fetchMock = githubFetchForIsolation();
    const { handler } = createTestMcpHandler({ fetchImpl: fetchMock as typeof fetch });
    const ctxA = workerContextForUser(userA);
    const ctxB = workerContextForUser({
      userId: "2",
      login: "bob",
      upstreamAccessToken: "token-bob",
      scopes: ["mcp:read", "mcp:write"],
    });
    await initializeAndListTools(handler, ctxA);
    await callTool(handler, "list_my_repos", { limit: 5 }, ctxA);
    await callTool(handler, "list_my_repos", { limit: 5 }, ctxB);
    const auths = fetchMock.mock.calls.map((c) => String((c[1]?.headers as Record<string, string>)?.Authorization));
    expect(auths).toContain("Bearer token-alice");
    expect(auths).toContain("Bearer token-bob");
  });
});