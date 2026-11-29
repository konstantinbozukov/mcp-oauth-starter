export interface GithubTokenResponse {
  access_token: string;
  token_type?: string;
  scope?: string;
}

export interface GithubUserResponse {
  id: number;
  login: string;
}

export function buildGithubAuthorizeUrl(options: {
  clientId: string;
  redirectUri: string;
  state: string;
  scopes?: string[];
}): string {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", options.clientId);
  url.searchParams.set("redirect_uri", options.redirectUri);
  url.searchParams.set("state", options.state);
  url.searchParams.set("scope", (options.scopes ?? ["read:user", "repo"]).join(" "));
  return url.toString();
}

export async function exchangeGithubCode(
  options: {
    clientId: string;
    clientSecret: string;
    code: string;
    redirectUri: string;
  },
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<GithubTokenResponse> {
  const res = await fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: options.clientId,
      client_secret: options.clientSecret,
      code: options.code,
      redirect_uri: options.redirectUri,
    }),
  });
  const body = (await res.json()) as GithubTokenResponse & { error?: string; error_description?: string };
  if (!res.ok || !body.access_token) {
    const detail = body.error_description ?? body.error ?? `status ${res.status}`;
    throw new Error(`GitHub token exchange failed: ${detail}`);
  }
  return body;
}

export async function fetchGithubUser(
  accessToken: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<GithubUserResponse> {
  const res = await fetchImpl("https://api.github.com/user", {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${accessToken}`,
      "User-Agent": "mcp-oauth-starter",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  const data = (await res.json()) as GithubUserResponse & { message?: string };
  if (!res.ok) {
    throw new Error(`GitHub user lookup failed: ${data.message ?? `status ${res.status}`}`);
  }
  return data;
}