export type PreflightLevel = "pass" | "warn" | "fail";

export interface PreflightResult {
  id: string;
  level: PreflightLevel;
  message: string;
}

export function runPreflight(options: {
  url: string;
  fetch?: typeof fetch;
  auth?: "none" | "oauth";
  sampleCall?: string | Record<string, unknown>;
}): Promise<PreflightResult[]>;

export function checkToolMetadata(tool: Record<string, unknown>): PreflightResult[];
export function scanPromptInjection(id: string, text: string): PreflightResult[];
export function assessErrorMessage(message: string): PreflightResult;
export function printResults(results: PreflightResult[]): void;