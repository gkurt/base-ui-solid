# Initial release checklist (v0.1.0)

Proposed requirements for the first public release. All items approved on 2026-12-21.

Status column: ✅ already met · ⚠️ partly met · ❌ not done.

## A. Decisions (need your call)

| ID | Requirement | Status | Approved |
| --- | --- | --- | --- |
| A1 | **Package name** `solidjs-base-ui`, unscoped. npm blocks names equal to an existing one once `.`, `-`, `_` are dropped, so `solid-base-ui` (vs `solid-baseui`), `base-ui-solid` and `base-ui-solidjs` (other Solid ports of Base UI) are out; `@base-ui/*` is MUI's scope. `@gkurt/solid-base-ui@0.0.1` was a placeholder before the rename. | ✅ | [x] |
| A2 | **Version** `0.1.0`, semver 0.x: minor bumps may break, documented in CHANGELOG. | ✅ | [x] |
| A3 | **License** MIT, keeping MUI's copyright notice alongside yours (upstream is MIT; ported/verbatim files require it). | ✅ | [x] |
| A4 | **Scope of 0.1.0**: server rendering and hydration supported (upstream's hydration behaviour and its server-rendering tests ported), every upstream component included, `*Preview` components (PasswordField, Listbox) shipped as-is. | ✅ SSR added 2026-12-21 (was client-only); `pnpm test:ssr`, `pnpm test:package` | [x] |
| A5 | **Naming/trademark note**: README states it's an unofficial community port, not affiliated with MUI/Base UI. | ✅ README | [x] |

## B. Packaging

| ID | Requirement | Status | Approved |
| --- | --- | --- | --- |
| B1 | Library build (separate from the playground's `vite build`) emitting ESM to `dist/`. | ✅ `pnpm build` (`scripts/build.mjs`); playground is `build:playground` | [x] |
| B2 | Ship Solid's two flavours, as Solid libraries do: a `solid` export condition with JSX preserved (compiled by the consumer's plugin) plus compiled builds for non-Solid-plugin tooling: a server build (`node`/`worker`/`deno`) and a hydratable DOM build (`browser`/`default`). | ✅ | [x] |
| B3 | Emit `.d.ts` type declarations; `types` in each export. | ✅ | [x] |
| B4 | `exports` map: root `.` plus per-component subpaths (`./accordion`, …) and `./unstable-use-media-query`, mirroring `@base-ui/react`. | ✅ (exports checked against the entries at build time) | [x] |
| B5 | `solid-js` and `@solidjs/web` as **peerDependencies** (`^2.0.5`), not dependencies; `@floating-ui/*`, `reselect` stay dependencies. | ✅ | [x] |
| B6 | `"sideEffects": false`, `files` whitelist (`dist`, `LICENSE`, `README.md`), remove `"private": true`, fill `repository`, `license`, `keywords`, `description` (drop "Prototype"). | ✅ | [x] |
| B7 | Dev-only checks stripped in production (`process.env.NODE_ENV` handled for consumers, as upstream does). | ✅ left raw as upstream; replaced in a Vite consumer build | [x] |
| B8 | Smoke test of the packed tarball: `pnpm pack`, install into a fresh Vite + Solid 2 app, render a Dialog/Select/Combobox, build it, no dev diagnostics. | ✅ done once by hand (dev, prod build, typecheck, no-compiler esm consumer); CI builds and packs, and `pnpm test:package` (CI) installs the tarball and renders/hydrates it with and without the Solid compiler | [x] |

## C. Quality gates

| ID | Requirement | Status | Approved |
| --- | --- | --- | --- |
| C1 | `pnpm typecheck` green. | ✅ (CI) | [x] |
| C2 | Unit suite green in jsdom and Chromium. | ✅ (CI) | [x] |
| C3 | `test:e2e` and `test:regressions` green. | ✅ (CI) | [x] |
| C4 | Screen-reader job (Windows/NVDA) green, or explicitly non-blocking. | ✅ green on `75996ff` (2026-12-21) | [x] |
| C5 | Playground shows no Solid dev diagnostics. | ✅ | [x] |
| C6 | Bench run against `@base-ui/react` with results committed and summarised in README (the "worth switching to" claim). | ✅ run 2026-12-21; README "Performance" | [x] |
| C7 | Bundle-size check: per-component import size measured and recorded. | ✅ `bench/scripts/sizes.mjs`, 16 components + all; README "Performance" | [x] |
| C8 | Upstream sync recorded in README (currently `61293e9`; re-check against latest before tagging). | ✅ synced to `61293e9` (2026-12-21), re-checked right before tagging | [x] |

## D. Docs

| ID | Requirement | Status | Approved |
| --- | --- | --- | --- |
| D1 | README for users first: install, a minimal example, peer deps, link to base-ui.com docs as the API reference. Contributor material (porting, test commands) moves below or to `CONTRIBUTING.md`. | ✅ README; contributor material in CONTRIBUTING.md | [x] |
| D2 | "Differences from `@base-ui/react`" section (already exists: `class`, `render` function, refs, `onInput`). | ✅ | [x] |
| D3 | Known issues kept in README. | ✅ | [x] |
| D4 | `CHANGELOG.md` with the 0.1.0 entry. | ✅ (0.1.0 marked unreleased until tagged) | [x] |

## E. Release process

| ID | Requirement | Status | Approved |
| --- | --- | --- | --- |
| E1 | Publish workflow on tag `v*` (GitHub Actions, runs gates, `npm publish --provenance`). | ✅ `.github/workflows/publish.yml` on `v*` tags; npm trusted publisher set for `solidjs-base-ui` from `gkurt/solidjs-base-ui` `publish.yml` (placeholder 0.0.1 published to claim the name) | [x] |
| E2 | Git tag `v0.1.0` + GitHub release with the changelog. | ✅ tag `v0.1.0`, published to npm with provenance by `publish.yml`, GitHub release created (2026-12-21) | [x] |
| E3 | Repo public (if currently private) with LICENSE in place first. | ✅ public since 2026-12-21, as `gkurt/solidjs-base-ui`; LICENSE in place | [x] |
