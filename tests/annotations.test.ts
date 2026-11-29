import { describe, expect, it, vi, beforeEach } from "vitest";
import { initializeAndListTools } from "./helpers/mcp-client.js";
import { createTestMcpHandler, workerContextForUser } from "../mcp-server/src/testing.js";

const expected = {
  whoami: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  list_my_repos: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  create_issue: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  close_issue: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
};

describe("tool annotations", () => {
  beforeEach(() => {
    delete globalThis.__mcpStarterRateLimiter;
  });

  it("exposes title and required hints for all tools", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1, login: "x" }), { status: 200 }));
    const { handler } = createTestMcpHandler({ fetchImpl: fetchMock as typeof fetch });
    const ctx = workerContextForUser({
      userId: "1",
      login: "x",
      upstreamAccessToken: "t",
      scopes: ["mcp:read", "mcp:write"],
    });
    const { body } = await initializeAndListTools(handler, ctx);
    const tools = (body as { result: { tools: Array<{ name: string; title?: string; annotations: Record<string, boolean> }> } })
      .result.tools;
    for (const [name, hints] of Object.entries(expected)) {
      const tool = tools.find((t) => t.name === name);
      expect(tool?.title).toBeTruthy();
      expect(tool?.name.length).toBeLessThanOrEqual(64);
      expect(tool?.annotations).toMatchObject(hints);
    }
  });
});