export class OAuthResourceServer<Env = unknown, Props = unknown> {
  constructor(
    private readonly options: {
      resourceMetadata: { resource: string; authorization_servers: string[] };
      requiredScopes?: string[];
      validateToken: (env: Env) => (resource: string, token: string) => Promise<unknown>;
      handler: {
        fetch: (request: Request, env: Env, ctx: { auth: { scope: string[] }; props?: Props }) => Promise<Response>;
      };
    },
  ) {}

  async fetch(request: Request, env: Env, _ctx: unknown): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return Response.json({
        resource: this.options.resourceMetadata.resource,
        authorization_servers: this.options.resourceMetadata.authorization_servers,
      });
    }
    const authHeader = request.headers.get("authorization");
    if (!authHeader || authHeader.trim() === "Bearer") {
      const resourceMeta =
        `${url.origin}/.well-known/oauth-protected-resource` +
        (url.pathname.endsWith("/mcp") ? url.pathname.replace(/\/mcp$/, "") : "");
      return new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          "WWW-Authenticate": `Bearer resource_metadata="${resourceMeta}"`,
        },
      });
    }
    const token = authHeader.replace(/^Bearer\s+/i, "");
    const validator = this.options.validateToken(env);
    const validation = (await validator(this.options.resourceMetadata.resource, token)) as {
      props?: Props;
      scope?: string[];
    } | null;
    if (!validation) {
      return new Response(JSON.stringify({ error: "invalid_token" }), { status: 401 });
    }
    return this.options.handler.fetch(request, env, {
      auth: { scope: validation.scope ?? this.options.requiredScopes ?? [] },
      props: validation.props,
    } as { auth: { scope: string[] }; props?: Props });
  }
}