/** Scopes issued by the authorization server and enforced on the MCP resource server. */
export const MCP_SCOPES = ["mcp:read", "mcp:write", "offline_access"] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

export function hasScope(granted: string[] | undefined, scope: McpScope): boolean {
  return Boolean(granted?.includes(scope));
}