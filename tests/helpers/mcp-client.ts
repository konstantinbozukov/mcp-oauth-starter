const MCP_URL = "http://127.0.0.1:8788/mcp";

function parseMcpResponseBody(text: string): unknown {
  if (text.startsWith("event:")) {
    const dataLine = text
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.startsWith("data:"));
    return dataLine ? JSON.parse(dataLine.replace(/^data:\s*/, "")) : null;
  }
  return JSON.parse(text);
}

type McpCallable = (request: Request, env: unknown, ctx: unknown) => Promise<Response>;

export async function mcpRequest(
  handler: McpCallable,
  method: string,
  params: unknown,
  ctx?: unknown,
  id = 1,
): Promise<{ status: number; body: unknown }> {
  const request = new Request(MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Host: "127.0.0.1:8788",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const response = await handler(request, {}, ctx);
  const text = await response.text();
  return { status: response.status, body: text ? parseMcpResponseBody(text) : null };
}

export async function initializeAndListTools(handler: McpCallable, ctx: unknown) {
  const init = await mcpRequest(
    handler,
    "initialize",
    {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "vitest", version: "1.0.0" },
    },
    ctx,
    1,
  );
  if (!init.body || (init.body as { error?: unknown }).error) return init;
  await mcpRequest(handler, "notifications/initialized", {}, ctx, 0);
  return mcpRequest(handler, "tools/list", {}, ctx, 2);
}

export async function callTool(
  handler: McpCallable,
  name: string,
  args: Record<string, unknown>,
  ctx: unknown,
  id = 3,
) {
  return mcpRequest(handler, "tools/call", { name, arguments: args }, ctx, id);
}