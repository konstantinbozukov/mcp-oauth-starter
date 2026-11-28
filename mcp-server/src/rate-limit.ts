export interface RateLimitConfig {
  /** Maximum tool calls per window per user. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

const DEFAULT_CONFIG: RateLimitConfig = {
  limit: 60,
  windowMs: 60_000,
};

export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly config: RateLimitConfig = DEFAULT_CONFIG) {}

  check(userId: string, now = Date.now()): { allowed: true } | { allowed: false; retryAfterSec: number } {
    const bucket = this.buckets.get(userId);
    if (!bucket || now >= bucket.resetAt) {
      this.buckets.set(userId, { count: 1, resetAt: now + this.config.windowMs });
      return { allowed: true };
    }
    if (bucket.count >= this.config.limit) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      return { allowed: false, retryAfterSec };
    }
    bucket.count += 1;
    return { allowed: true };
  }
}

export function parseRateLimitFromEnv(env: {
  RATE_LIMIT_PER_MINUTE?: string;
}): RateLimitConfig {
  const parsed = Number(env.RATE_LIMIT_PER_MINUTE);
  const limit = Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_CONFIG.limit;
  return { limit, windowMs: DEFAULT_CONFIG.windowMs };
}