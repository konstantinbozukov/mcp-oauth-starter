import {
  OAuthResourceServer,
  type AuthorizationServerBinding,
} from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import type { McpAuthProps } from "../../shared/auth-props.js";
import { enforceMcpRequestGuards } from "./guarded-handler.js";
import { createMcpServerFactory } from "./create-server.js";

export interface Env {
  AUTH_SERVER: AuthorizationServerBinding<McpAuthProps>;
  AUTH_SERVER_URL: string;
  MCP_SERVER_URL: string;
  RATE_LIMIT_PER_MINUTE?: string;
}

const mcpHandler = createMcpHandler(createMcpServerFactory(), { route: "/mcp" });

export default new OAuthResourceServer<Env, McpAuthProps>({
  resourceMetadata: {
    resource: "http://127.0.0.1:8788/mcp",
    authorization_servers: ["http://127.0.0.1:8787"],
  },
  requiredScopes: ["mcp:read"],
  validateToken: (env) => env.AUTH_SERVER.validateToken,
  handler: {
    fetch(request, env, ctx) {
      const guard = enforceMcpRequestGuards({ ctx, env });
      if (!guard.ok) return guard.response;
      return mcpHandler(request, env, ctx);
    },
  },
});