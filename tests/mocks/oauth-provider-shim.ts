export { OAuthResourceServer } from "./oauth-resource-server.js";

export function insufficientScope(
  _auth: { scope: string[] },
  required: string[],
): Response {
  return new Response(
    JSON.stringify({
      error: "insufficient_scope",
      message: `This action requires scopes: ${required.join(", ")}`,
    }),
    { status: 403, headers: { "Content-Type": "application/json" } },
  );
}

export type OAuthResourceAuth = {
  token: string;
  audience: string;
  scope: string[];
  clientId: string;
};

export type AuthorizationServerBinding<T> = {
  validateToken: (resource: string, token: string) => Promise<unknown>;
};

export class OAuthAuthorizationServer<T> {
  constructor(_options: unknown) {}
  getOAuthApi() {
    return {};
  }
  fetch() {
    return new Response("not implemented", { status: 501 });
  }
  validateToken() {
    return Promise.resolve(null);
  }
}

export class AuthorizationError extends Error {}

export function authorizationErrorRedirect(): string {
  return "http://localhost/error";
}