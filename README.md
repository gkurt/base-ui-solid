# base-ui-solid

Port of [Base UI](https://base-ui.com) (`@base-ui/react`) headless components to **SolidJS 2.0** (`solid-js` + `@solidjs/web` 2.0.5, `@solidjs/vite-plugin` 3).
The code mirrors upstream file by file: the same modules, part names, props, `data-*` attributes, ARIA wiring, CSS variables, stores and `onXChange(value, eventDetails)` callbacks, translated to Solid primitives.

```sh
pnpm install
pnpm dev        # playground at http://localhost:5199
pnpm test       # vitest + jsdom
pnpm typecheck
```

## Upstream

Ported from Base UI at `37df60d` (2026-12-18). Each file starts with `// Port of packages/...` naming its upstream source (`(verbatim)` when copied unchanged by `scripts/port-verbatim.py`).

- `AGENTS.md`: the porting rules (mirror upstream structure, shared modules before components, no inventions).
- `PORTING.md`: how each React pattern is translated, the Solid 2.0 pitfalls met so far, and testing conventions.

## Status

| Group | Ported |
| --- | --- |
| Basics | Button, Separator, Toggle, Collapsible, DirectionProvider, CSPProvider, `useRender`, `mergeProps`, `unstable-use-media-query` (subpath only, as upstream) |
| Forms | Field, Input, Fieldset, Form, Checkbox, CheckboxGroup, Radio, RadioGroup, Switch, ToggleGroup, Slider, NumberField, OTPField, PasswordField (`PasswordFieldPreview`) |
| Layout | Accordion, Tabs, Progress, Meter, Avatar, Toolbar, ScrollArea, NavigationMenu, Menubar |
| Overlays | Dialog, AlertDialog, Drawer, Popover, PreviewCard, Tooltip, Toast, Menu, ContextMenu, Select (handles, detached triggers, payloads, viewports, safe polygon, filtering via `filter-dropdown`), Listbox (`ListboxPreview`), Combobox, Autocomplete |

Every component in upstream's `packages/react/src` is ported. Not ported anywhere: SSR/hydration (and React-only helpers such as `PrehydrationScript`). Each test file's header lists the upstream cases it dropped and why; upstream's shared suites (`describeConformance`, popup, dismiss, focus, list, portal, positioner, viewport, detached-trigger, filterable-popup, hidden-input and dialog-key suites) are ported to `test/` and run from every upstream call site.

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

## Known issues

Each is commented where it shows, and skipped tests say why in the test file:

- `useDismiss` and `useHoverPopupInteraction` take a fixed store; `NavigationMenu.List` re-creates them per store in a memo (`useClick`, `useFocus`, `useTriggerFocusGuards` and `useHoverTriggerInteraction` accept a store accessor).
- `useDismiss` treats presses in popup-tree descendants as inside (standing in for React's portal event propagation), but not other portaled content: a press on a nested Dialog's backdrop closes an enclosing Popover (1 Popover test).
- Which detached trigger claims an already-open popup follows effect order, not tree order.
- Select: a close that lands in the same settle as the mount leaves no hidden listbox (upstream keeps it through return focus), and one SelectItem close case without `Select.Popup` is not traced yet (2 tests).
- Listbox: reordering items around the focused one blurs it, since Solid's keyed `For` moves both nodes of a swap (1 test).
- Text controls that mirror a value (NumberField.Input, OTPField.Input, Combobox and filter inputs) write the DOM value themselves, since Solid has no controlled inputs.
- Toast `title`/`description` should be strings or other primitives: a DOM node moves into the hidden alert region the viewport renders for high-priority toasts.
- Solid's delegated events don't reach an element inside a `<Portal>` that is the top-level content of another `<Portal>` (1 portal-suite case per exhaustive run), and a portal `render` that drops `children` drops the popup (FloatingPortal renders the popup as the portal element's child).
- A popup part's `render` is read once at setup, so replacing the portal element's `render` doesn't remount the content (portal suite).
- `autoFocus` inside a Dialog popup isn't focused by default: React focuses it during commit, before the focus manager runs; Solid has no commit-phase autofocus (2 focus-suite cases).
- A menu item whose text changes while it is filtered out keeps the text it last rendered until it shows again (3 filter cases).

Solid dev diagnostics the playground can still show, from upstream's two-pass layout-effect patterns that React tolerates:

- Menu keyboard navigation occasionally logs `EFFECT_WRITES_OWN_SOURCE` for `store.activeIndex` from `useListNavigation`'s sync effect. Seen once in a real browser after mixed pointer and keyboard use; not reproduced since, nor in jsdom.
- `MenuRoot` re-enables `hoverEnabled` from an effect that reads it (`EFFECT_WRITES_OWN_SOURCE`, seen with Menubar submenus).
- Relay tears (`EFFECT_RELAY_TEAR`) where a store element key is synced from an effect: `useFloatingRootStore`'s `positionerElement` (NavigationMenu), `FloatingFocusManager`'s `anchorElement` (filterable Select), and NavigationMenu.Content's transition status.
- Callbacks upstream fires after commit (e.g. `onValueComplete`) run in an effect, so a signal the app writes in them is relayed one flush late.
