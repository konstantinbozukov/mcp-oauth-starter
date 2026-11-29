import { insufficientScope, type OAuthResourceAuth } from "@cloudflare/workers-oauth-provider";
import type { McpAuthProps } from "../../shared/auth-props.js";
import { formatAuditLine } from "./audit.js";
import { enforceRateLimit } from "./rate-limit-guard.js";

export interface OAuthLikeContext {
  auth: OAuthResourceAuth;
  props?: McpAuthProps;
}

export interface GuardedMcpEnv {
  RATE_LIMIT_PER_MINUTE?: string;
}

export function enforceMcpRequestGuards(options: {
  ctx: OAuthLikeContext;
  env: GuardedMcpEnv;
  rateLimiter?: import("./rate-limit.js").InMemoryRateLimiter;
}):
  | { ok: true; userId: string; scopes: string[] }
  | { ok: false; response: Response } {
  const userId = String(options.ctx.props?.userId ?? "unknown");
  if (!options.ctx.auth.scope.includes("mcp:read")) {
    console.log(
      formatAuditLine({
        timestamp: new Date().toISOString(),
        userId,
        tool: "(request)",
        outcome: "insufficient_scope",
        durationMs: 0,
      }),
    );
    return { ok: false, response: insufficientScope(options.ctx.auth, ["mcp:read"]) };
  }

  const rate = enforceRateLimit({
    userId,
    env: options.env,
    rateLimiter: options.rateLimiter,
    props: options.ctx.props,
  });
  if (!rate.allowed) return { ok: false, response: rate.response };

  return { ok: true, userId, scopes: options.ctx.auth.scope };
}