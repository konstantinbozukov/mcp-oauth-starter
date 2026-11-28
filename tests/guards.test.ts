import { describe, expect, it } from "vitest";
import { enforceRateLimit } from "../mcp-server/src/rate-limit-guard.js";
import { InMemoryRateLimiter } from "../mcp-server/src/rate-limit.js";

describe("mcp request guards", () => {
  it("returns 429 when rate limit exceeded", () => {
    const limiter = new InMemoryRateLimiter({ limit: 1, windowMs: 60_000 });
    enforceRateLimit({ userId: "u1", env: {}, rateLimiter: limiter });
    const blocked = enforceRateLimit({
      userId: "u1",
      env: {},
      rateLimiter: limiter,
    });
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.response.status).toBe(429);
      expect(blocked.response.headers.get("Retry-After")).toBeTruthy();
    }
  });
});