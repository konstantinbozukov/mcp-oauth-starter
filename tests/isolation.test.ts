import { describe, expect, it, vi } from "vitest";
import { createGithubClient } from "../mcp-server/src/github-api.js";

describe("per-user token isolation", () => {
  it("never mixes tokens under concurrent calls", async () => {
    const delays = new Map<string, number>([
      ["token-a", 30],
      ["token-b", 5],
    ]);
    const fetchMock = vi.fn(async (_input: RequestInfo, init?: RequestInit) => {
      const auth = String((init?.headers as Record<string, string>)?.Authorization ?? "");
      const token = auth.replace("Bearer ", "");
      await new Promise((r) => setTimeout(r, delays.get(token) ?? 0));
      return new Response(JSON.stringify({ id: token, login: token }), { status: 200 });
    });

    const results = await Promise.all(
      (["token-a", "token-b"] as const).map(async (token) => {
        const client = createGithubClient(token, fetchMock as typeof fetch);
        const user = await client.getAuthenticatedUser();
        return { token, user };
      }),
    );

    for (const entry of results) {
      expect(entry.user.login).toBe(entry.token);
    }
    const auths = fetchMock.mock.calls.map((call) =>
      String((call[1]?.headers as Record<string, string>)?.Authorization),
    );
    expect(auths).toContain("Bearer token-a");
    expect(auths).toContain("Bearer token-b");
  });
});