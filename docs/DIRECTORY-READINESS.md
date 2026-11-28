# Directory readiness mapping

This document maps common MCP directory review criteria (Claude connectors, ChatGPT remote MCP, Glama methodology) to artifacts in this repository, and lists what a customer must still provide before public listing.

## Claude connector review (criteria → repo)

| Criterion area | Where this repo satisfies it |
| --- | --- |
| OAuth 2.1 with PKCE | `auth-server/` uses `@cloudflare/workers-oauth-provider` with `S256` advertised in authorization-server metadata (verified in `scripts/preflight.mjs --auth oauth`). |
| Protected resource metadata | `mcp-server/` `OAuthResourceServer` serves RFC 9728 metadata and `401` + `WWW-Authenticate`. |
| Tool annotations & titles | All four tools set `title` and `readOnlyHint` / `destructiveHint` (`mcp-server/src/create-server.ts`; tests in `tests/annotations.test.ts`). |
| Least-privilege tools | Separate read/write tools; write tools require `mcp:write` and `confirm: true`. |
| No catch-all HTTP tool | Enforced in `scripts/preflight-lib.mjs` and tests. |
| Prompt-injection hardening | Description scan in `scripts/preflight-lib.mjs`; tests in `tests/preflight-lib.test.ts`. |
| Actionable errors | Tool handlers return `isError: true` with specific text; preflight check #5. |
| Security / logging | Structured audit JSON (`mcp-server/src/audit.ts`); no token or argument body logging (`tests/audit.test.ts`). |
| Rate limiting | Per-user window in `mcp-server/src/rate-limit-guard.ts` (`429` + `Retry-After`). |

## ChatGPT remote MCP app review (highlights)

| Requirement | Repo location |
| --- | --- |
| Streamable HTTP MCP transport | `agents` `createMcpHandler` on `/mcp` |
| OAuth authorization server separation | `auth-server/` + service binding in `mcp-server/wrangler.jsonc` |
| Multi-tenant isolation | Upstream token only from encrypted `props` per request (`tests/isolation.test.ts`, `tests/tools.test.ts`) |
| Pre-flight validation | `node scripts/preflight.mjs <url> [--auth oauth]` |

## Glama methodology

| Topic | Artifact |
| --- | --- |
| Server metadata | `glama.json` (not submitted) |
| Registry entry | `server.json` (not published) |
| CI / tests | `.github/workflows/ci.yml`, `npm test` (≥30 offline tests) |
| Documentation | `README.md`, this file |

## What the customer must still do

- Publish under an MCP Registry namespace you control (update `server.json` `name` — e.g. `io.github.<your-org>/<your-server>`).
- Deploy both Workers to your Cloudflare account and set production URLs in `wrangler.jsonc` (`ISSUER`, `MCP_SERVER_URL`, `AUTH_SERVER_URL`).
- Provide **privacy policy URL**, **support contact**, **product icon**, and **org verification** for directory submissions.
- Supply **test credentials** or a **sandbox tenant** for reviewers when the upstream API is not public GitHub.
- Complete GitHub (or your IdP) OAuth app setup and set secrets via `wrangler secret put` (never commit).

No directory submissions or registry publishes are performed from this repository.