import { describe, expect, it, vi, beforeEach } from "vitest";
import { callTool, initializeAndListTools } from "./helpers/mcp-client.js";
import { createTestMcpHandler, workerContextForUser } from "../mcp-server/src/testing.js";

describe("scope gating", () => {
  beforeEach(() => {
    delete globalThis.__mcpStarterRateLimiter;
  });

  it("blocks write tools when mcp:write is missing", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    const { handler } = createTestMcpHandler({ fetchImpl: fetchMock as typeof fetch });
    const ctx = workerContextForUser(
      {
        userId: "9",
        login: "reader",
        upstreamAccessToken: "read-only",
        scopes: ["mcp:read"],
      },
      ["mcp:read"],
    );
    await initializeAndListTools(handler, ctx);
    const { body } = await callTool(
      handler,
      "create_issue",
      { repo: "octo/demo", title: "T", confirm: true },
      ctx,
    );
    const result = (body as { result: { isError?: boolean; content: { text: string }[] } }).result;
    expect(result.isError).toBe(true);
    expect(result.content[0].text.toLowerCase()).toContain("mcp:write");
  });
});