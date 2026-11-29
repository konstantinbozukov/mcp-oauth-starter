import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000,
    deps: {
      optimizer: {
        ssr: {
          include: ["@cloudflare/workers-oauth-provider"],
        },
      },
    },
  },
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "shared"),
      "cloudflare:workers": path.resolve(__dirname, "tests/mocks/cloudflare-workers.ts"),
      "@cloudflare/workers-oauth-provider": path.resolve(__dirname, "tests/mocks/oauth-provider-shim.ts"),
    },
  },
});