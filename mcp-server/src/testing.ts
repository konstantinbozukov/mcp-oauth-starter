import { createMcpHandler, type StatelessMcpHandler } from "agents/mcp/server";
import type { McpAuthProps } from "../../shared/auth-props.js";
import { createMcpServerFactory } from "./create-server.js";
import { InMemoryRateLimiter } from "./rate-limit.js";
import type { AuditRecord } from "./audit.js";

export interface TestWorkerContext {
  props: McpAuthProps;
  auth: {
    token: string;
    audience: string;
    scope: string[];
    clientId: string;
  };
}

export interface TestMcpOptions {
  fetchImpl?: typeof fetch;
  auditLines?: AuditRecord[];
  rateLimiter?: InMemoryRateLimiter;
}

export function createTestMcpHandler(options: TestMcpOptions = {}) {
  const auditLines = options.auditLines ?? [];
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (options.rateLimiter) globalThis.__mcpStarterRateLimiter = options.rateLimiter;

  const factory = createMcpServerFactory({
    fetchImpl,
    onAudit: (record) => {
      auditLines.push(record);
    },
  });
  const handler = createMcpHandler(factory, { route: "/mcp" }) as StatelessMcpHandler;
  return {
    handler: handler as unknown as (request: Request, env: unknown, ctx: unknown) => Promise<Response>,
    call: (request: Request, ctx: TestWorkerContext) =>
      handler(request, {}, ctx as never),
    auditLines,
  };
}

export function workerContextForUser(
  props: McpAuthProps,
  scopes = ["mcp:read", "mcp:write", "offline_access"],
): TestWorkerContext & { waitUntil: () => void; passThroughOnException: () => void } {
  return {
    props,
    auth: {
      token: `token-${props.userId}`,
      audience: "http://127.0.0.1:8788/mcp",
      scope: scopes,
      clientId: "preflight-client",
    },
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
  };
}