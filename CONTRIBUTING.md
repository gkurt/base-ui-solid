# Contributing

The code mirrors upstream Base UI file by file: the same modules, part names, props, `data-*` attributes, ARIA wiring, CSS variables, stores and `onXChange(value, eventDetails)` callbacks, translated to Solid primitives.

- `AGENTS.md`: the porting rules (mirror upstream structure, shared modules before components, no inventions).
- `PORTING.md`: how each React pattern is translated, the Solid 2.0 pitfalls met so far, and testing conventions.
- `bench/`: benchmarks against `@base-ui/react` (see its README).
- `RELEASE.md`: the release checklist.

The upstream commit the port follows is recorded in the README's "Upstream" section. Each file starts with `// Port of packages/...` naming its upstream source (`(verbatim)` when copied unchanged by `scripts/port-verbatim.py`).

## Commands

```sh
pnpm install
pnpm dev                # playground at http://localhost:5199
pnpm test               # unit suite in Chromium (vitest browser mode), as upstream
pnpm test:jsdom         # unit suite in jsdom; test:firefox / test:webkit also exist
pnpm test:e2e           # Playwright e2e fixtures (test/e2e)
pnpm test:regressions   # screenshots of the playground demos (test/regressions)
pnpm test:screen-reader # NVDA/VoiceOver specs; CI runs them on Windows/NVDA (.github/workflows/ci.yml)
pnpm typecheck
pnpm build              # the npm package into dist/ (scripts/build.mjs)
pnpm build:playground   # the playground into playground/dist
```

## Layout

Same as upstream's `packages/`:

| Upstream | Here |
| --- | --- |
| `packages/utils/src` | `src/base-utils` (incl. the `Store`/`ReactStore` store) |
| `packages/react/src/internals` | `src/internals` (useRenderElement, composite, field/labelable internals, transitions...) |
| `packages/react/src/utils` | `src/utils` (incl. `utils/popups`: popup stores, focus management, portals, interactions, positioning) |
| `packages/react/src/<component>` | `src/<component>` with per-part folders (`root/`, `trigger/`, `popup/`...) |
| `packages/react/test` | `test/` (shared test harnesses) |

`src/base-utils/signal.ts` and `src/base-utils/createLiveProps.ts` are the only Solid-only helpers.

## Tests

Tests follow upstream's files case for case, including its `skipIf(isJSDOM)` browser-only and `skipIf(!isJSDOM)` jsdom-only gates, and run in both jsdom and Chromium. Each test file's header lists the upstream cases it dropped and why (React-only behaviour: StrictMode, render counts, SSR/hydration, `React.Activity`, React 17 branches). Upstream's shared suites (`describeConformance`, popup, dismiss, focus, list, portal, positioner, viewport, detached-trigger, filterable-popup, hidden-input and dialog-key suites) are ported to `test/` and run from every upstream call site.

Skipped and dropped cases beyond the known issues in the README:

- Upstream cases that pass a React element as `render` and read its `id` or `aria-*` props (e.g. `render={<div id="custom" />}`) are dropped: `render` here is a tag name or an opaque function, as in Kobalte, Ark UI and Corvu, so there is no element to read. The Solid equivalent is the `id` prop on the part (listed in each file's header).
- A component body runs once, so cases that swap refs or parents on re-render don't apply (3 cases).
- `MenuRoot.detached-triggers.test.tsx` doesn't run upstream's `beforeEach(resetBrowserPointer)`: with the real pointer parked at the body's center, 'does not restore the trigger-change instant after a hover close has started' fails whenever another test runs first (the switch to trigger 2 commits with `data-instant="trigger-change"` and no positioner animation). Not yet explained; see the file's header.
- The known issues in the README each account for 1–2 skipped cases (Combobox disabled flush, Listbox reorder, portal `render`, portal container exit, NumberField/OTPField focus `preventDefault`, Drawer `window` touch).

### Firefox and WebKit

Upstream's CI runs the unit suite in jsdom and Chromium; both are green here. `pnpm test:firefox` and `pnpm test:webkit` fail on the same cases upstream itself fails in those browsers (here 173 in Firefox and 376 in WebKit, against upstream's 180 and 384), mostly because desktop Firefox has no touch events and desktop WebKit can't construct `Touch`. Timing races that are flaky upstream in Firefox can fail more often here, e.g. Popover.Trigger 'should toggle closed with Enter or Space when rendering a `<div>`' (whether the popup's initial focus lands before Shift+Tab; fails in about half of upstream's Firefox runs).

Firefox: 2 NavigationMenu popup-size cases ('does not let … reapply popup sizes after a later switch') still fail in about 1 run in 8, more often on a loaded machine, where `main` fails them in Chromium too (they failed in most runs before `useTransitionStatus` deferred its frame-driven writes to a later task, as React renders them). Both wait for a 700px size that lasts one frame after that write. Solid renders the open synchronously inside userEvent's nested timer chain, so the test's `waitFor` drain timer is clamped to 4ms. When Firefox ticks frames 3ms apart, the size is gone before `waitFor` looks. Under React the render task lands a few ms later, so the same race is rarer there.

## Solid dev diagnostics

The playground shows no Solid dev diagnostics (warnings or errors). Combobox derives `selectedIndex` and its highlight corrections with `useSyncedValuesOnChange`, where upstream writes them from layout effects; a write from a part (Input, Chip, Clear, Item) holds until upstream's effect would have overwritten it.

Field.Root's `dirty` and validity are written when a control's value changes (`useValueChanged`), as upstream does from a layout effect. Validation reads the control's DOM validity, so Solid reports the re-run at `info`; `dirty` could be derived, but that means changing how each of the 12 controls reports it.

Other relays only show as `info`-level findings (not printed to the console), e.g. effects that emit popup-tree events or reconcile triggers when a popup opens.

With Solid's attribution on (`attribution.enable()`, or a dev server with the Vite plugin's performance tracks), opening and closing a popup reports nothing while animations can run. With animations disabled (`globalThis.BASE_UI_ANIMATIONS_DISABLED`, as in the test setup) or unsupported (jsdom has no `getAnimations`), a close completes synchronously inside the effect that sees `open` turn `false`, as upstream's does. The unmount then writes `useTransitionStatus.state`, `activeTriggerId` and similar keys from that effect, and attribution reports `EFFECT_RELAY_TEAR` / `EFFECT_WRITES_OWN_SOURCE` for them after a few repeats. React renders twice there too. Moving the completion out of the effect would change when popups unmount in every synchronous test, so these reports are left as they are.
