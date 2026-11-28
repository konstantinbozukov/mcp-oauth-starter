import { describe, expect, it } from "vitest";
import { InMemoryRateLimiter } from "../mcp-server/src/rate-limit.js";

describe("rate limiter", () => {
  it("allows burst until limit", () => {
    const limiter = new InMemoryRateLimiter({ limit: 3, windowMs: 60_000 });
    expect(limiter.check("user-1", 1_000).allowed).toBe(true);
    expect(limiter.check("user-1", 1_000).allowed).toBe(true);
    expect(limiter.check("user-1", 1_000).allowed).toBe(true);
    const blocked = limiter.check("user-1", 1_000);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it("isolates users", () => {
    const limiter = new InMemoryRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("b", 0).allowed).toBe(true);
  });
});