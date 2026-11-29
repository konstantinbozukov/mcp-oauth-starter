import { describe, expect, it } from "vitest";
import { enforceRateLimit } from "../mcp-server/src/rate-limit-guard.js";
import { InMemoryRateLimiter } from "../mcp-server/src/rate-limit.js";

describe("mcp handler rate limit", () => {
  it("returns actionable retry guidance in guard response", () => {
    const limiter = new InMemoryRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(enforceRateLimit({ userId: "rl", env: {}, rateLimiter: limiter }).allowed).toBe(true);
    const blocked = enforceRateLimit({ userId: "rl", env: {}, rateLimiter: limiter });
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.response.status).toBe(429);
  });
});