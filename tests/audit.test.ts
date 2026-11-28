import { describe, expect, it } from "vitest";
import { formatAuditLine } from "../mcp-server/src/audit.js";

describe("audit log", () => {
  it("never includes token substrings in formatted output", () => {
    const line = formatAuditLine({
      timestamp: "2026-01-01T00:00:00.000Z",
      userId: "42",
      tool: "whoami",
      outcome: "ok",
      durationMs: 3,
    });
    expect(line).not.toMatch(/upstreamAccessToken|Bearer|gho_/);
    const parsed = JSON.parse(line);
    expect(parsed.type).toBe("mcp_tool_audit");
  });
});