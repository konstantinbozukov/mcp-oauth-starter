import type { McpAuthProps } from "../../shared/auth-props.js";
import { formatAuditLine } from "./audit.js";
import { InMemoryRateLimiter, parseRateLimitFromEnv, type RateLimitConfig } from "./rate-limit.js";

export interface RateLimitGuardEnv {
  RATE_LIMIT_PER_MINUTE?: string;
}

export function enforceRateLimit(options: {
  userId: string;
  env: RateLimitGuardEnv;
  rateLimiter?: InMemoryRateLimiter;
  rateLimitConfig?: RateLimitConfig;
  props?: McpAuthProps;
}): { allowed: true } | { allowed: false; response: Response } {
  const limiter =
    options.rateLimiter ??
    globalThis.__mcpStarterRateLimiter ??
    new InMemoryRateLimiter(options.rateLimitConfig ?? parseRateLimitFromEnv(options.env));
  globalThis.__mcpStarterRateLimiter = limiter;
  const limit = limiter.check(options.userId);
  if (!limit.allowed) {
    console.log(
      formatAuditLine({
        timestamp: new Date().toISOString(),
        userId: options.userId,
        tool: "(request)",
        outcome: "rate_limited",
        durationMs: 0,
      }),
    );
    return {
      allowed: false,
      response: new Response(
        JSON.stringify({
          error: "rate_limited",
          message: `Per-user rate limit exceeded. Retry after ${limit.retryAfterSec} seconds.`,
          retryAfterSec: limit.retryAfterSec,
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(limit.retryAfterSec),
          },
        },
      ),
    };
  }
  return { allowed: true };
}