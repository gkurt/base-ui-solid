# base-ui-solid

Port of [Base UI](https://base-ui.com) (`@base-ui/react`) headless components to **SolidJS 2.0** (`solid-js` + `@solidjs/web` 2.0.5, `@solidjs/vite-plugin` 3).
The code mirrors upstream file by file: the same modules, part names, props, `data-*` attributes, ARIA wiring, CSS variables, stores and `onXChange(value, eventDetails)` callbacks, translated to Solid primitives.

```sh
pnpm install
pnpm dev        # playground at http://localhost:5199
pnpm test               # unit suite in Chromium (vitest browser mode), as upstream
pnpm test:jsdom         # unit suite in jsdom; test:firefox / test:webkit also exist
pnpm test:e2e           # Playwright e2e fixtures (test/e2e)
pnpm test:regressions   # screenshots of the playground demos (test/regressions)
pnpm test:screen-reader # NVDA/VoiceOver specs; CI runs them on Windows/NVDA (.github/workflows/ci.yml)
pnpm typecheck
pnpm build              # the npm package into dist/ (scripts/build.mjs)
```

## Upstream

Ported from Base UI at `37df60d` (2026-12-18); checked against `ba82e89` (2026-12-19), whose later commits only bump tooling and CI dependencies. Each file starts with `// Port of packages/...` naming its upstream source (`(verbatim)` when copied unchanged by `scripts/port-verbatim.py`).

- `AGENTS.md`: the porting rules (mirror upstream structure, shared modules before components, no inventions).
- `PORTING.md`: how each React pattern is translated, the Solid 2.0 pitfalls met so far, and testing conventions.

## Package

Published as `@gkurt/base-ui-solid` (MIT, see `LICENSE`), with `solid-js` and `@solidjs/web` 2 as peer dependencies. As `@base-ui/react`, it has one subpath per component (`@gkurt/base-ui-solid/dialog`, `/merge-props`, `/use-render`, `/types`, `/unstable-use-media-query`) next to the root entry, and `sideEffects: false`; upstream's `internals/*` subpaths, there for MUI's other packages, are not exported. Each entry resolves to:

- `solid`: `dist/source`, JSX preserved, so the app's Solid compiler compiles it (what `@solidjs/vite-plugin` resolves).
- `default`: `dist/esm`, compiled with `@solidjs/vite-plugin`, for tooling without the Solid compiler.
- `types`: `dist/types`.

Both keep one file per module. `process.env.NODE_ENV` checks are left for the app's bundler to replace, as upstream ships them. Client-only: no SSR or hydration build.

## Status

| Group | Ported |
| --- | --- |
| Basics | Button, Separator, Toggle, Collapsible, DirectionProvider, CSPProvider, `useRender`, `mergeProps`, `unstable-use-media-query` (subpath only, as upstream) |
| Forms | Field, Input, Fieldset, Form, Checkbox, CheckboxGroup, Radio, RadioGroup, Switch, ToggleGroup, Slider, NumberField, OTPField, PasswordField (`PasswordFieldPreview`) |
| Layout | Accordion, Tabs, Progress, Meter, Avatar, Toolbar, ScrollArea, NavigationMenu, Menubar |
| Overlays | Dialog, AlertDialog, Drawer, Popover, PreviewCard, Tooltip, Toast, Menu, ContextMenu, Select (handles, detached triggers, payloads, viewports, safe polygon, filtering via `filter-dropdown`), Listbox (`ListboxPreview`), Combobox, Autocomplete |

Every component in upstream's `packages/react/src` is ported. Not ported anywhere: SSR/hydration (and React-only helpers such as `PrehydrationScript`). Tests follow upstream's files case for case, including its `skipIf(isJSDOM)` browser-only and `skipIf(!isJSDOM)` jsdom-only gates, and run in both jsdom and Chromium. Each test file's header lists the upstream cases it dropped and why (React-only behaviour: StrictMode, render counts, SSR/hydration, `React.Activity`, React 17 branches); upstream's shared suites (`describeConformance`, popup, dismiss, focus, list, portal, positioner, viewport, detached-trigger, filterable-popup, hidden-input and dialog-key suites) are ported to `test/` and run from every upstream call site.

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

## Public API differences

- `className` → `class`; `render` is a tag name or a function `(props, state) => JSX` (Solid can't clone elements).
- Refs passed as props (`actionsRef`, `inputRef`, `initialFocus`...) are functions or `{ current }` objects.
- Attributes use Solid's names: `tabindex`, `for`, `autofocus`; style objects use CSS property names with units.
- Text inputs fire `onInput` per keystroke (Solid's `onChange` is the native `change` event).

## Browsers

Upstream's CI runs the unit suite in jsdom and Chromium; both are green here. `pnpm test:firefox` and `pnpm test:webkit` fail on the same cases upstream itself fails in those browsers (here 173 in Firefox and 376 in WebKit, against upstream's 180 and 384), mostly because desktop Firefox has no touch events and desktop WebKit can't construct `Touch`. Timing races that are flaky upstream in Firefox can fail more often here, e.g. Popover.Trigger 'should toggle closed with Enter or Space when rendering a `<div>`' (whether the popup's initial focus lands before Shift+Tab; fails in about half of upstream's Firefox runs).

## Known issues

Each is commented where it shows, and skipped tests say why in the test file:

- Which detached trigger claims an already-open popup follows effect order, not tree order.
- A Combobox Input/Trigger is still disabled when a parent's effect runs in the same flush (1 test).
- Listbox: reordering items around the focused one blurs it, since Solid's keyed `For` moves both nodes of a swap (1 test).
- Text controls that mirror a value (NumberField.Input, OTPField.Input, Combobox and filter inputs) write the DOM value themselves, since Solid has no controlled inputs.
- Solid's delegated events don't reach a portal element that a portal part's `render` returns inside its own `<Portal>` (1 portal-suite case per exhaustive run), and a portal container that an exit animation removes resolves before it is removed, since Solid refs attach during creation (1 case).
- Upstream cases that pass a React element as `render` and read its `id` or `aria-*` props (e.g. `render={<div id="custom" />}`) are dropped: `render` here is a tag name or an opaque function, as in Kobalte, Ark UI and Corvu, so there is no element to read. The Solid equivalent is the `id` prop on the part (listed in each file's header).
- Firefox: 2 NavigationMenu popup-size cases ('does not let … reapply popup sizes after a later switch') still fail in about 1 run in 8, more often on a loaded machine, where `main` fails them in Chromium too (they failed in most runs before `useTransitionStatus` deferred its frame-driven writes to a later task, as React renders them). Both wait for a 700px size that lasts one frame after that write. Solid renders the open synchronously inside userEvent's nested timer chain, so the test's `waitFor` drain timer is clamped to 4ms. When Firefox ticks frames 3ms apart, the size is gone before `waitFor` looks. Under React the render task lands a few ms later, so the same race is rarer there.
- Native focus/blur events aren't cancelable, so a handler's `preventDefault()` leaves `defaultPrevented` false where React's synthetic events set it (2 NumberField and 2 OTPField cases).
- Solid delegates events through `composedPath()`, so a touch whose path is only `window` never reaches the handler (1 Drawer case); a component body runs once, so cases that swap refs or parents on re-render don't apply (3 cases).

The playground shows no Solid dev diagnostics (warnings or errors). Combobox derives `selectedIndex` and its highlight corrections with `useSyncedValuesOnChange`, where upstream writes them from layout effects; a write from a part (Input, Chip, Clear, Item) holds until upstream's effect would have overwritten it.

Field.Root's `dirty` and validity are written when a control's value changes (`useValueChanged`), as upstream does from a layout effect. Validation reads the control's DOM validity, so Solid reports the re-run at `info`; `dirty` could be derived, but that means changing how each of the 12 controls reports it.

Other relays only show as `info`-level findings (not printed to the console), e.g. effects that emit popup-tree events or reconcile triggers when a popup opens.
