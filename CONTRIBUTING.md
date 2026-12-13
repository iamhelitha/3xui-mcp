# Contributing to 3xui-mcp

## Scope

The goal is to cover what the 3x-ui panel itself offers. Every tool costs an agent context, so tools are split into groups in `src/toolsets.ts` and only inbounds and clients load by default. Put a new area in its own group. Read [`CONTEXT.md`](CONTEXT.md) for the design decisions already made.

## Development setup

```bash
git clone https://github.com/iamhelitha/3xui-mcp.git
cd 3xui-mcp
npm install
npm run build
```

`npm run dev` runs `tsc --watch` for iterative development.

## Adding a new tool

Follow the pattern in `src/tools/inbounds.ts` / `src/tools/clients.ts`: one `registerTool` call per tool, a Zod `inputSchema`, `respond()` from `src/format.ts` so a panel refusal is reported as an error, and `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) set accurately — MCP clients use these to decide whether to prompt for confirmation.

## Testing locally

```bash
npm test
```

builds the server and runs it against a stand-in panel (`test/panel.test.mjs`). Add a test there for each new tool. To try tools against a real panel:

```bash
npm run inspector
```

Opens the [MCP Inspector](https://github.com/modelcontextprotocol/inspector) against your local build — lets you call tools directly and inspect request/response shapes without wiring up a full MCP client. Point `THREEXUI_BASE_URL`/`THREEXUI_USERNAME`/`THREEXUI_PASSWORD` at a real (ideally throwaway/test) 3x-ui panel, or a local Docker instance:

```bash
docker run -d -p 2053:2053 ghcr.io/mhsanaei/3x-ui:latest
```

## Pull requests

- `npm test` must pass; CI runs it on `main` and on pull requests.
- Update `README.md`'s tool tables and `skills/3xui-mcp/SKILL.md` if you add, remove, or change a tool's fields.

## Release process

Versioning lives in GitHub Releases, not in manual `package.json` commits:

1. Draft a [new GitHub Release](https://github.com/iamhelitha/3xui-mcp/releases/new) with tag `vX.Y.Z` (must match `vX.Y.Z` or `vX.Y.Z-prerelease`).
2. Publishing the release triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which builds, sets `package.json`'s version to match the tag, and runs `npm publish`.
3. If the release event doesn't fire the workflow (GitHub occasionally misses it), trigger it manually: Actions → **Publish to npm** → **Run workflow**, entering the same tag. Add `dry_run: true` there to validate the build/versioning/publish steps via `npm publish --dry-run` without actually publishing.

Publishing uses npm's [Trusted Publishing](https://docs.npmjs.com/trusted-publishers): npm accepts the workflow's GitHub OIDC identity, so no npm token or repository secret is needed. The package's **Trusted Publisher** settings on npmjs.com must name this repository (`iamhelitha/3xui-mcp`) and the workflow file `release.yml`, with `npm publish` allowed. If you rename the workflow file or move the repository, update those settings too. The publish job needs `id-token: write` permission, npm 11.5.1 or later and Node 22.14.0 or later (it runs Node 24).

A dry run checks the build and packaging, but not that npm will accept the workflow. A new version can take a few minutes to appear on npm after the job succeeds.

The version checked into `package.json` on `main` is a starting point only; the release tag is the source of truth for what actually gets published. Bump it locally too when convenient so the repo doesn't drift too far from the last published version, but the workflow doesn't depend on it matching.
