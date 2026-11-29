import { McpServer } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { parseAuthProps } from "../../shared/auth-props.js";
import { hasScope } from "../../shared/oauth-scopes.js";
import { type AuditOutcome, writeAudit } from "./audit.js";
import { createGithubClient } from "./github-api.js";

export interface CreateServerOptions {
  fetchImpl?: typeof fetch;
  onAudit?: typeof writeAudit;
}

function insufficientWriteScopeMessage(): string {
  return (
    "This tool requires the mcp:write scope. Re-authorize the MCP client and grant mcp:write, " +
    "then retry."
  );
}

function requireConfirm(confirm: boolean | undefined, action: string): string | null {
  if (confirm !== true) {
    return `${action} is disabled unless confirm is true. Set confirm: true only after the user explicitly asked for this change.`;
  }
  return null;
}

export function createMcpServerFactory(options: CreateServerOptions = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const audit = options.onAudit ?? writeAudit;

  return function createServer() {
    const server = new McpServer({
      name: "mcp-oauth-starter",
      version: "1.0.0",
    });

    const readOnly = {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    } as const;

    const writeAdditive = {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    } as const;

    const writeDestructive = {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    } as const;

    server.registerTool(
      "whoami",
      {
        title: "Who am I",
        description:
          "Returns the signed-in GitHub login, numeric user id, and MCP scopes granted on the current access token.",
        inputSchema: z.object({}).strict(),
        annotations: readOnly,
      },
      async () => {
        const started = Date.now();
        let outcome: AuditOutcome = "ok";
        const props = parseAuthProps(getMcpAuthContext()?.props as Record<string, unknown>);
        if (!props) {
          outcome = "validation";
          audit({
            timestamp: new Date().toISOString(),
            userId: "unknown",
            tool: "whoami",
            outcome,
            durationMs: Date.now() - started,
          });
          return {
            isError: true,
            content: [{ type: "text" as const, text: "Missing authenticated user context for whoami." }],
          };
        }
        const payload = {
          login: props.login,
          id: props.userId,
          grantedScopes: props.scopes,
        };
        audit({
          timestamp: new Date().toISOString(),
          userId: props.userId,
          tool: "whoami",
          outcome,
          durationMs: Date.now() - started,
        });
        return { content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
      },
    );

    server.registerTool(
      "list_my_repos",
      {
        title: "List my repositories",
        description:
          "Lists GitHub repositories visible to the signed-in user, including name, visibility, last update time, and web URL.",
        inputSchema: z.object({
          limit: z.number().int().min(1).max(50).default(20).describe("Maximum repositories to return (1–50)."),
          visibility: z
            .enum(["all", "public", "private"])
            .default("all")
            .describe("Filter repositories by visibility."),
        }),
        annotations: readOnly,
      },
      async ({ limit, visibility }) => {
        const started = Date.now();
        let outcome: AuditOutcome = "ok";
        let upstreamStatus: number | undefined;
        const props = parseAuthProps(getMcpAuthContext()?.props as Record<string, unknown>);
        if (!props) {
          outcome = "validation";
          audit({
            timestamp: new Date().toISOString(),
            userId: "unknown",
            tool: "list_my_repos",
            outcome,
            durationMs: Date.now() - started,
          });
          return {
            isError: true,
            content: [{ type: "text" as const, text: "Missing authenticated user context for list_my_repos." }],
          };
        }
        try {
          const client = createGithubClient(props.upstreamAccessToken, fetchImpl);
          const result = await client.listRepositories({ limit, visibility });
          upstreamStatus = 200;
          audit({
            timestamp: new Date().toISOString(),
            userId: props.userId,
            tool: "list_my_repos",
            outcome,
            durationMs: Date.now() - started,
            upstreamStatus,
          });
          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify({ repositories: result.items, truncated: result.truncated }),
              },
            ],
          };
        } catch (error) {
          outcome = "error";
          audit({
            timestamp: new Date().toISOString(),
            userId: props.userId,
            tool: "list_my_repos",
            outcome,
            durationMs: Date.now() - started,
            upstreamStatus,
          });
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: error instanceof Error ? error.message : "Failed to list repositories from GitHub.",
              },
            ],
          };
        }
      },
    );

    server.registerTool(
      "create_issue",
      {
        title: "Create issue",
        description:
          "Opens a new GitHub issue in the repository given by owner/name. Requires explicit user confirmation before creating.",
        inputSchema: z.object({
          repo: z.string().min(3).max(200).describe("Repository in owner/name format."),
          title: z.string().min(1).max(256).describe("Issue title."),
          body: z.string().max(32_000).optional().describe("Optional issue body."),
          confirm: z.boolean().describe("Must be true after the user explicitly requested creating an issue."),
        }),
        annotations: writeAdditive,
      },
      async ({ repo, title, body, confirm }) => {
        const started = Date.now();
        let outcome: AuditOutcome = "ok";
        const props = parseAuthProps(getMcpAuthContext()?.props as Record<string, unknown>);
        const userId = props?.userId ?? "unknown";
        if (!hasScope(props?.scopes, "mcp:write")) {
          outcome = "insufficient_scope";
          audit({ timestamp: new Date().toISOString(), userId, tool: "create_issue", outcome, durationMs: Date.now() - started });
          return { isError: true, content: [{ type: "text" as const, text: insufficientWriteScopeMessage() }] };
        }
        const confirmError = requireConfirm(confirm, "Creating an issue");
        if (confirmError) {
          outcome = "validation";
          audit({ timestamp: new Date().toISOString(), userId, tool: "create_issue", outcome, durationMs: Date.now() - started });
          return { isError: true, content: [{ type: "text" as const, text: confirmError }] };
        }
        if (!props) {
          outcome = "validation";
          audit({ timestamp: new Date().toISOString(), userId, tool: "create_issue", outcome, durationMs: Date.now() - started });
          return { isError: true, content: [{ type: "text" as const, text: "Missing authenticated user context for create_issue." }] };
        }
        try {
          const client = createGithubClient(props.upstreamAccessToken, fetchImpl);
          const created = await client.createIssue(repo, title, body);
          audit({
            timestamp: new Date().toISOString(),
            userId: props.userId,
            tool: "create_issue",
            outcome,
            durationMs: Date.now() - started,
            upstreamStatus: 201,
          });
          return { content: [{ type: "text" as const, text: JSON.stringify(created) }] };
        } catch (error) {
          outcome = "error";
          audit({ timestamp: new Date().toISOString(), userId: props.userId, tool: "create_issue", outcome, durationMs: Date.now() - started });
          return {
            isError: true,
            content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Failed to create GitHub issue." }],
          };
        }
      },
    );

    server.registerTool(
      "close_issue",
      {
        title: "Close issue",
        description:
          "Closes an existing GitHub issue by repository and issue number. Requires explicit user confirmation before closing.",
        inputSchema: z.object({
          repo: z.string().min(3).max(200).describe("Repository in owner/name format."),
          issue_number: z.number().int().positive().describe("Issue number to close."),
          confirm: z.boolean().describe("Must be true after the user explicitly requested closing an issue."),
        }),
        annotations: writeDestructive,
      },
      async ({ repo, issue_number, confirm }) => {
        const started = Date.now();
        let outcome: AuditOutcome = "ok";
        const props = parseAuthProps(getMcpAuthContext()?.props as Record<string, unknown>);
        const userId = props?.userId ?? "unknown";
        if (!hasScope(props?.scopes, "mcp:write")) {
          outcome = "insufficient_scope";
          audit({ timestamp: new Date().toISOString(), userId, tool: "close_issue", outcome, durationMs: Date.now() - started });
          return { isError: true, content: [{ type: "text" as const, text: insufficientWriteScopeMessage() }] };
        }
        const confirmError = requireConfirm(confirm, "Closing an issue");
        if (confirmError) {
          outcome = "validation";
          audit({ timestamp: new Date().toISOString(), userId, tool: "close_issue", outcome, durationMs: Date.now() - started });
          return { isError: true, content: [{ type: "text" as const, text: confirmError }] };
        }
        if (!props) {
          outcome = "validation";
          audit({ timestamp: new Date().toISOString(), userId, tool: "close_issue", outcome, durationMs: Date.now() - started });
          return { isError: true, content: [{ type: "text" as const, text: "Missing authenticated user context for close_issue." }] };
        }
        try {
          const client = createGithubClient(props.upstreamAccessToken, fetchImpl);
          const closed = await client.closeIssue(repo, issue_number);
          audit({
            timestamp: new Date().toISOString(),
            userId: props.userId,
            tool: "close_issue",
            outcome,
            durationMs: Date.now() - started,
            upstreamStatus: 200,
          });
          return { content: [{ type: "text" as const, text: JSON.stringify(closed) }] };
        } catch (error) {
          outcome = "error";
          audit({ timestamp: new Date().toISOString(), userId: props.userId, tool: "close_issue", outcome, durationMs: Date.now() - started });
          return {
            isError: true,
            content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Failed to close GitHub issue." }],
          };
        }
      },
    );

    return server;
  };
}