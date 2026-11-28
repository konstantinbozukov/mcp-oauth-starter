import {
  AuthorizationError,
  OAuthAuthorizationServer,
  authorizationErrorRedirect,
} from "@cloudflare/workers-oauth-provider";
import { WorkerEntrypoint } from "cloudflare:workers";
import type { McpAuthProps } from "../../shared/auth-props.js";
import { MCP_SCOPES } from "../../shared/oauth-scopes.js";
import { renderConsentPage } from "./consent.js";
import {
  buildGithubAuthorizeUrl,
  exchangeGithubCode,
  fetchGithubUser,
} from "./github-upstream.js";

export interface Env {
  ISSUER: string;
  MCP_SERVER_URL: string;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  GITHUB_UPSTREAM_SCOPES?: string;
  OAUTH_KV: KVNamespace;
}

function authorizationServerFor(env: Env) {
  return new OAuthAuthorizationServer<Env>({
    issuer: env.ISSUER,
    resources: [env.MCP_SERVER_URL],
    scopesSupported: [...MCP_SCOPES],
    clientIdMetadataDocumentEnabled: true,
    clientRegistrationEndpoint: "/oauth/register",
  });
}

async function handleAuthorizeGet(request: Request, env: Env): Promise<Response> {
  const oauth = authorizationServerFor(env).getOAuthApi(env);
  try {
    const authRequest = await oauth.parseAuthRequest(request);
    const lookedUp = await oauth.lookupClient(authRequest.clientId);
    const client = lookedUp ?? {
      clientId: authRequest.clientId,
      clientName: authRequest.clientId,
      redirectUris: authRequest.redirectUri ? [authRequest.redirectUri] : [],
      tokenEndpointAuthMethod: "none" as const,
    };
    const consent = await oauth.beginConsent(authRequest);
    const body = renderConsentPage({
      client,
      handle: consent.handle,
      scopes: authRequest.scope.length > 0 ? authRequest.scope : [...MCP_SCOPES],
    });
  return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        ...Object.fromEntries(consent.headers),
      },
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
      return new Response(error.description ?? error.message, { status: 400 });
    }
    throw error;
  }
}

async function handleAuthorizePost(request: Request, env: Env): Promise<Response> {
  const oauth = authorizationServerFor(env).getOAuthApi(env);
  const form = await request.formData();
  const handle = String(form.get("handle") ?? "");
  const decision = String(form.get("decision") ?? "");
  const selectedScopes = form.getAll("scope").map(String);
  try {
    if (decision === "deny") {
      const denied = await oauth.denyConsent(request, handle);
      denied.headers.set("Location", denied.redirectTo);
      return new Response(null, { status: 302, headers: denied.headers });
    }

    const approved = await oauth.approveConsent(request, handle, {
      scope: selectedScopes.length > 0 ? selectedScopes : undefined,
    });

    const upstreamState = crypto.randomUUID();
    const { state, headers } = await oauth.beginUpstream(approved.request, {
      data: { upstreamState },
      headers: approved.headers,
    });

    const redirectUri = new URL("/callback/github", request.url).toString();
    const githubUrl = buildGithubAuthorizeUrl({
      clientId: env.GITHUB_CLIENT_ID,
      redirectUri,
      state,
      scopes: env.GITHUB_UPSTREAM_SCOPES?.split(/[\s,]+/).filter(Boolean),
    });

    headers.set("Location", githubUrl);
    return new Response(null, { status: 302, headers });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
      return new Response(error.description ?? error.message, { status: 400 });
    }
    throw error;
  }
}

async function handleGithubCallback(request: Request, env: Env): Promise<Response> {
  const oauth = authorizationServerFor(env).getOAuthApi(env);
  const url = new URL(request.url);
  const upstreamError = url.searchParams.get("error");
  try {
    const { request: original, headers: clearHeaders } = await oauth.finishUpstream(request);
    if (upstreamError) {
      clearHeaders.set("Location", authorizationErrorRedirect(original, "access_denied"));
      return new Response(null, { status: 302, headers: clearHeaders });
    }

    const code = url.searchParams.get("code");
    if (!code) {
      return new Response("Missing authorization code from GitHub.", { status: 400 });
    }

    const redirectUri = new URL("/callback/github", request.url).toString();
    const token = await exchangeGithubCode({
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      code,
      redirectUri,
    });
    const user = await fetchGithubUser(token.access_token);
    const grantedScopes =
      original.scope.length > 0
        ? original.scope.filter((scope) => (MCP_SCOPES as readonly string[]).includes(scope))
        : [...MCP_SCOPES];

    const props: McpAuthProps = {
      userId: String(user.id),
      login: user.login,
      upstreamAccessToken: token.access_token,
      scopes: grantedScopes,
    };

    const { redirectTo } = await oauth.completeAuthorization({
      request: original,
      userId: props.userId,
      metadata: { label: user.login },
      scope: grantedScopes,
      props,
    });

    clearHeaders.set("Location", redirectTo);
    return new Response(null, { status: 302, headers: clearHeaders });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
      return new Response(error.description ?? error.message, { status: 400 });
    }
    throw error;
  }
}

export default class AuthServer extends WorkerEntrypoint<Env> {
  fetch(request: Request): Response | Promise<Response> {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/authorize" && request.method === "GET") {
      return handleAuthorizeGet(request, this.env);
    }
    if (pathname === "/authorize" && request.method === "POST") {
      return handleAuthorizePost(request, this.env);
    }
    if (pathname === "/callback/github" && request.method === "GET") {
      return handleGithubCallback(request, this.env);
    }
    return authorizationServerFor(this.env).fetch(request, this.env, this.ctx);
  }

  validateToken(resource: string, token: string) {
    return authorizationServerFor(this.env).validateToken(resource, token, this.env);
  }
}