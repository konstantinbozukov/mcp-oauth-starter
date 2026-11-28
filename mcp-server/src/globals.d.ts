import type { InMemoryRateLimiter } from "./rate-limit.js";

declare global {
  // eslint-disable-next-line no-var
  var __mcpStarterRateLimiter: InMemoryRateLimiter | undefined;
}

export {};