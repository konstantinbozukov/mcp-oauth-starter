import {
  OAuthResourceServer,
  type AuthorizationServerBinding,
  type OAuthResourceContext,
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

const protectedHandler = {
  fetch(request: Request, env: Env, ctx: OAuthResourceContext<McpAuthProps>) {
    const guard = enforceMcpRequestGuards({ ctx, env });
    if (!guard.ok) return guard.response;
    return mcpHandler(request, env, ctx);
  },
};

/**
 * Build the resource server from Worker vars at request time.
 * OAuthResourceServer only serves the canonical resource origin in
 * `resourceMetadata` (and its RFC 9728 well-known URL), so hardcoding
 * the local wrangler-dev URLs would 404 on workers.dev.
 */
function createResourceServer(env: Env) {
  return new OAuthResourceServer<Env, McpAuthProps>({
    resourceMetadata: {
      resource: env.MCP_SERVER_URL,
      authorization_servers: [env.AUTH_SERVER_URL],
    },
    requiredScopes: ["mcp:read"],
    validateToken: (workerEnv) => workerEnv.AUTH_SERVER.validateToken,
    handler: protectedHandler,
  });
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    return createResourceServer(env).fetch(request, env, ctx);
  },
};
