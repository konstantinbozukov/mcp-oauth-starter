import type { ClientInfo } from "@cloudflare/workers-oauth-provider";

export function renderConsentPage(options: {
  client: ClientInfo;
  handle: string;
  scopes: string[];
  actionPath?: string;
}): string {
  const { client, handle, scopes } = options;
  const action = options.actionPath ?? "/authorize";
  const scopeRows = scopes
    .map(
      (scope) =>
        `<li><label><input type="checkbox" name="scope" value="${escapeHtml(scope)}" checked /> ${escapeHtml(scope)}</label></li>`,
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Authorize MCP client</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 40rem; margin: 2rem auto; padding: 0 1rem; }
    h1 { font-size: 1.25rem; }
    ul { list-style: none; padding: 0; }
    button { margin-right: 0.5rem; }
  </style>
</head>
<body>
  <h1>Authorize access</h1>
  <p>Client <strong>${escapeHtml(client.clientName ?? client.clientId)}</strong> requests access to your GitHub account via this MCP server.</p>
  <form method="post" action="${escapeHtml(action)}">
    <input type="hidden" name="handle" value="${escapeHtml(handle)}" />
    <p>Scopes:</p>
    <ul>${scopeRows}</ul>
    <button type="submit" name="decision" value="approve">Approve</button>
    <button type="submit" name="decision" value="deny">Deny</button>
  </form>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}