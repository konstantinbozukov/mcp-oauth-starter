export type AuditOutcome = "ok" | "error" | "insufficient_scope" | "rate_limited" | "validation";

export interface AuditRecord {
  timestamp: string;
  userId: string;
  tool: string;
  outcome: AuditOutcome;
  durationMs: number;
  upstreamStatus?: number;
}

/** Structured audit line — never includes tokens, props, or free-text arguments. */
export function formatAuditLine(record: AuditRecord): string {
  return JSON.stringify({
    type: "mcp_tool_audit",
    timestamp: record.timestamp,
    userId: record.userId,
    tool: record.tool,
    outcome: record.outcome,
    durationMs: record.durationMs,
    ...(record.upstreamStatus !== undefined ? { upstreamStatus: record.upstreamStatus } : {}),
  });
}

export function writeAudit(record: AuditRecord): void {
  console.log(formatAuditLine(record));
}