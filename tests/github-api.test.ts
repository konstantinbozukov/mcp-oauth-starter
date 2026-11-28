import { describe, expect, it, vi } from "vitest";
import { createGithubClient } from "../mcp-server/src/github-api.js";

describe("github-api client", () => {
  it("uses the provided token on each request", async () => {
    const seen: string[] = [];
    const fetchMock = vi.fn(async (_input: RequestInfo, init?: RequestInit) => {
      seen.push(String((init?.headers as Record<string, string>)?.Authorization));
      return new Response(JSON.stringify({ id: 1, login: "octo" }), { status: 200 });
    });
    const client = createGithubClient("token-a", fetchMock as typeof fetch);
    await client.getAuthenticatedUser();
    expect(seen).toEqual(["Bearer token-a"]);
  });

  it("parses repository list", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            name: "demo",
            private: false,
            updated_at: "2026-01-01T00:00:00Z",
            html_url: "https://github.com/octo/demo",
          },
        ]),
        { status: 200 },
      ),
    );
    const client = createGithubClient("token", fetchMock as typeof fetch);
    const result = await client.listRepositories({ limit: 5, visibility: "all" });
    expect(result.items[0]?.name).toBe("demo");
  });
});