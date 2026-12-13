# Development context / handoff

This file exists so work on this repo can continue from a fresh session or a
different machine without re-deriving the decisions below. It documents *why*
things are the way they are, not what the code does (the code + README cover
that).

## Origin

Extracted from [`3xui-api-client`](https://github.com/iamhelitha/3xui-api-client)
(`mcp-server/` subfolder) into its own repo so it can be versioned, tested,
and published independently. It depends on `3xui-api-client` as a normal npm
dependency (`^3.2.0`), not a local path — there is no monorepo/workspace
relationship anymore.

## Scope decision

The first releases deliberately exposed only inbound and client CRUD, to keep
tool schemas from filling an agent's context. On 2026-12-13 the goal changed to
covering what the panel itself offers (3x-ui 3.12.0 also ships its own MCP
server). The context concern is handled by tool groups (`src/toolsets.ts`):
inbounds and clients load by default, everything else is opt-in. New features
target v3 panels only.

## Design choices worth knowing

- **`create_client` uses the library's `addClientWithCredentials` helper**, not
  the raw `addClient`. That helper auto-generates protocol-appropriate credentials (UUID, Reality
  keys, etc.) and accepts `totalGB` in GB / `expiryDays` in days, converting to
  the panel's byte/timestamp units internally — much better UX for an LLM
  caller than hand-computing bytes or Unix ms timestamps.
- **`update_client` and `update_inbound` live in `src/updates.ts`.** Both read
  the stored record, apply the changes and send the whole thing back.
  `updateClientWithCredentials` is not used because it never sends
  `expiryTime` (seen in 3.2.0 and 3.2.1), and the panel's inbound update resets
  any field left out of the request.
- **List tools return an allowlist of fields** (`src/summaries.ts`) so
  credentials never ride along, including ones a newer panel adds.
- **Every tool returns through `respond()`** (`src/format.ts`), which turns a
  `success: false` answer into a tool error.
- **`call_api` uses the library's `_request` method.** There is no public way to
  call an arbitrary route, and going around it would lose cookie auth, CSRF and
  session renewal. Check this when upgrading `3xui-api-client`.
- **`list_online_clients` calls `getOnlines()`, not `getOnlineClients()`.**
  The legacy `getOnlineClients()` (`/panel/api/inbounds/onlines`) 404s on
  modern (v3.x) panels — confirmed against both a fresh Docker
  `ghcr.io/mhsanaei/3x-ui:latest` container and a real production panel. The
  modern `getOnlines()` (`/panel/api/clients/onlines`) works on both. If you
  add more tools, sanity-check the legacy-vs-modern endpoint choice the same
  way rather than assuming the first method you find in `index.d.ts` is the
  live one — the library's legacy API family isn't universally supported by
  current panel builds.
- **Inbound config fields are typed loosely** (`z.union([z.string(), z.record(z.unknown())])`)
  because `settings`/`streamSettings`/`sniffing` are protocol-specific JSON
  blobs the panel accepts as either an object or a JSON string depending on
  panel version. The tool descriptions tell the agent to call `get_inbound`
  on a similar existing inbound first to learn the exact shape, rather than
  trying to model every protocol's schema in Zod.
- **`asInboundConfig()` cast in `tools/inbounds.ts`** works around
  `3xui-api-client`'s hand-maintained `index.d.ts` typing `InboundConfig`
  fields (e.g. `remark`) as required when they're actually optional at the
  HTTP layer — the library's own `InputValidator.validateInboundConfig` is
  the real source of truth and throws a clear runtime error on anything
  genuinely missing.
- **`panelTypeOption` cast in `client.ts`** works around a (now-fixed
  upstream, but not yet released to npm as of writing) bug where
  `3xui-api-client`'s `index.d.ts` typed the constructor option as
  `panelVersion` while the runtime only ever read `panelType`. **Check
  whether the installed `3xui-api-client` version's `index.d.ts` has this
  fixed** (`grep panelType node_modules/3xui-api-client/index.d.ts` — should
  show `panelType?:`, not `panelVersion?:`); once it has, delete the cast and
  pass `{ panelType }` directly.

## Testing performed

- Full CRUD cycle (create/list/get/update/delete for both inbounds and
  clients) verified against a throwaway `ghcr.io/mhsanaei/3x-ui:latest`
  Docker container via `@modelcontextprotocol/inspector --cli`.
- `list_online_clients` additionally verified against a real production 3x-ui
  panel (returned actual connected-client emails).
- `npm test` runs `test/panel.test.mjs`: the built server over stdio against a
  stand-in panel. Cookie auth is not covered there.

## Known follow-ups (not yet done)

- Once `3xui-api-client` ships the `panelType` type fix on npm, remove the
  `panelTypeOption` cast in `client.ts` (see above).

## Where to publish (decided, not yet executed)

- **npm** as `3xui-mcp` — primary distribution; lets users run it via
  `npx 3xui-mcp` without cloning.
- **GitHub** (this repo) — source of truth, referenced from npm's
  `repository` field.
- **Official MCP servers registry** (`github.com/modelcontextprotocol/servers`)
  — submit via PR once the server has some real-world usage/testing behind it.
- **Smithery.ai** / **Glama.ai MCP directory** — third-party discovery sites,
  free to list, worth doing after the npm package is stable.
