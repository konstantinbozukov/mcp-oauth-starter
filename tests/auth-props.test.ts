import { describe, expect, it } from "vitest";
import { parseAuthProps } from "../shared/auth-props.js";
import { hasScope, MCP_SCOPES } from "../shared/oauth-scopes.js";

describe("shared auth helpers", () => {
  it("parses valid auth props", () => {
    const parsed = parseAuthProps({
      userId: "1",
      login: "octo",
      upstreamAccessToken: "gho_x",
      scopes: ["mcp:read"],
    });
    expect(parsed?.login).toBe("octo");
  });

  it("rejects malformed props", () => {
    expect(parseAuthProps({ userId: 1 } as never)).toBeUndefined();
  });

  it("tracks scope membership", () => {
    expect(hasScope(["mcp:read"], "mcp:write")).toBe(false);
    expect(MCP_SCOPES).toContain("offline_access");
  });
});