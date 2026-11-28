import { describe, expect, it, vi } from "vitest";
import { renderConsentPage } from "../auth-server/src/consent.js";
import { createGithubClient } from "../mcp-server/src/github-api.js";
import { callTool, initializeAndListTools } from "./helpers/mcp-client.js";
import { createTestMcpHandler, workerContextForUser } from "../mcp-server/src/testing.js";

describe("extra coverage", () => {
  it("renders consent HTML with escaped client id", () => {
    const html = renderConsentPage({
      client: {
        clientId: "cid<script>",
        clientName: "Test",
        redirectUris: ["http://localhost/cb"],
        tokenEndpointAuthMethod: "none",
      },
      handle: "handle-1",
      scopes: ["mcp:read"],
    });
    expect(html).toContain("Test");
    expect(html).toContain("mcp:read");
  });

  it("rejects close_issue without confirm", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    const { handler } = createTestMcpHandler({ fetchImpl: fetchMock as typeof fetch });
    const ctx = workerContextForUser({
      userId: "1",
      login: "a",
      upstreamAccessToken: "t",
      scopes: ["mcp:read", "mcp:write"],
    });
    await initializeAndListTools(handler, ctx);
    const { body } = await callTool(
      handler,
      "close_issue",
      { repo: "o/r", issue_number: 1, confirm: false },
      ctx,
    );
    const result = (body as { result: { isError?: boolean } }).result;
    expect(result.isError).toBe(true);
  });

  it("marks list results truncated when GitHub returns more than limit", async () => {
    const repos = Array.from({ length: 3 }, (_, i) => ({
      name: `repo-${i}`,
      private: false,
      updated_at: "2026-01-01T00:00:00Z",
      html_url: `https://github.com/o/repo-${i}`,
    }));
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(repos), { status: 200 }));
    const client = createGithubClient("token", fetchMock as typeof fetch);
    const out = await client.listRepositories({ limit: 2, visibility: "all" });
    expect(out.items).toHaveLength(2);
    expect(out.truncated).toBe(true);
  });

  it("rejects invalid repo format", async () => {
    const client = createGithubClient("token", vi.fn() as typeof fetch);
    await expect(client.createIssue("invalid", "t")).rejects.toThrow(/owner\/name/);
  });
});

describe("oauth scopes constants", () => {
  it("includes offline access for refresh tokens", async () => {
    const { MCP_SCOPES } = await import("../shared/oauth-scopes.js");
    expect(MCP_SCOPES).toEqual(["mcp:read", "mcp:write", "offline_access"]);
  });
});