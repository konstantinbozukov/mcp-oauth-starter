/** Encrypted props stored at authorization time and passed to MCP tool handlers. */
export interface McpAuthProps {
  userId: string;
  login: string;
  upstreamAccessToken: string;
  scopes: string[];
}

export function parseAuthProps(raw: Record<string, unknown> | undefined): McpAuthProps | undefined {
  if (!raw) return undefined;
  const { userId, login, upstreamAccessToken, scopes } = raw;
  if (
    typeof userId !== "string" ||
    typeof login !== "string" ||
    typeof upstreamAccessToken !== "string" ||
    !Array.isArray(scopes) ||
    !scopes.every((s) => typeof s === "string")
  ) {
    return undefined;
  }
  return { userId, login, upstreamAccessToken, scopes };
}