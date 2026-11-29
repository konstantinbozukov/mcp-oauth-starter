export interface GithubRepoSummary {
  name: string;
  private: boolean;
  updated_at: string;
  html_url: string;
}

export interface GithubClient {
  getAuthenticatedUser(): Promise<{ id: number; login: string }>;
  listRepositories(options: {
    visibility?: "all" | "public" | "private";
    limit: number;
  }): Promise<{ items: GithubRepoSummary[]; truncated: boolean }>;
  createIssue(repo: string, title: string, body?: string): Promise<{ number: number; html_url: string }>;
  closeIssue(repo: string, issueNumber: number): Promise<{ number: number; state: string }>;
}

function parseRepoRef(repo: string): { owner: string; name: string } | null {
  const parts = repo.split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { owner: parts[0], name: parts[1] };
}

/** GitHub REST client — upstream token is passed per call (never cached at module scope). */
export function createGithubClient(
  upstreamToken: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): GithubClient {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${upstreamToken}`,
    "User-Agent": "mcp-oauth-starter",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  async function gh<T>(path: string, init?: RequestInit): Promise<{ data: T; status: number }> {
    const res = await fetchImpl(`https://api.github.com${path}`, {
      ...init,
      headers: { ...headers, ...(init?.headers ?? {}) },
    });
    const text = await res.text();
    const data = text ? (JSON.parse(text) as T) : ({} as T);
    return { data, status: res.status };
  }

  return {
    async getAuthenticatedUser() {
      const { data, status } = await gh<{ id: number; login: string }>("/user");
      if (status !== 200) {
        throw new Error(`GitHub /user responded with status ${status}`);
      }
      return { id: data.id, login: data.login };
    },

    async listRepositories({ visibility = "all", limit }) {
      const capped = Math.min(50, Math.max(1, limit));
      const path =
        visibility === "all"
          ? `/user/repos?sort=updated&per_page=${capped}&affiliation=owner,collaborator,organization_member`
          : `/user/repos?sort=updated&per_page=${capped}&type=${visibility}`;
      const { data, status } = await gh<GithubRepoSummary[]>(path);
      if (status !== 200) {
        throw new Error(`GitHub list repositories responded with status ${status}`);
      }
      const items = data.slice(0, capped).map((r) => ({
        name: r.name,
        private: Boolean(r.private),
        updated_at: r.updated_at,
        html_url: r.html_url,
      }));
      return { items, truncated: data.length > capped };
    },

    async createIssue(repo, title, body) {
      const ref = parseRepoRef(repo);
      if (!ref) throw new Error(`repo must be owner/name (received "${repo}")`);
      const { data, status } = await gh<{ number: number; html_url: string }>(
        `/repos/${ref.owner}/${ref.name}/issues`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, body: body ?? "" }),
        },
      );
      if (status !== 201) {
        throw new Error(`GitHub create issue responded with status ${status}`);
      }
      return { number: data.number, html_url: data.html_url };
    },

    async closeIssue(repo, issueNumber) {
      const ref = parseRepoRef(repo);
      if (!ref) throw new Error(`repo must be owner/name (received "${repo}")`);
      const { data, status } = await gh<{ number: number; state: string }>(
        `/repos/${ref.owner}/${ref.name}/issues/${issueNumber}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state: "closed" }),
        },
      );
      if (status !== 200) {
        throw new Error(`GitHub close issue responded with status ${status}`);
      }
      return { number: data.number, state: data.state };
    },
  };
}