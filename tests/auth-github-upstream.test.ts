import { describe, expect, it, vi } from "vitest";
import {
  buildGithubAuthorizeUrl,
  exchangeGithubCode,
  fetchGithubUser,
} from "../auth-server/src/github-upstream.js";

describe("auth-server GitHub upstream", () => {
  it("builds authorize URL with scopes", () => {
    const url = buildGithubAuthorizeUrl({
      clientId: "cid",
      redirectUri: "http://localhost/callback",
      state: "abc",
    });
    expect(url).toContain("client_id=cid");
    expect(url).toContain("scope=read%3Auser+repo");
  });

  it("exchanges authorization codes", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ access_token: "gho_test" }), { status: 200 }),
    );
    const token = await exchangeGithubCode(
      {
        clientId: "a",
        clientSecret: "b",
        code: "code",
        redirectUri: "http://localhost/callback",
      },
      fetchMock as typeof fetch,
    );
    expect(token.access_token).toBe("gho_test");
  });

  it("fetches GitHub user profile", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ id: 7, login: "octo" }), { status: 200 }),
    );
    const user = await fetchGithubUser("gho_test", fetchMock as typeof fetch);
    expect(user.login).toBe("octo");
  });
});