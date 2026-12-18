# base-ui-solid

Prototype port of [Base UI](https://base-ui.com) (`@base-ui/react` 1.10) headless components to **SolidJS 2.0** (`solid-js` + `@solidjs/web` 2.0.5, `@solidjs/vite-plugin` 3).
Same part names, props, `data-*` attributes, ARIA wiring, CSS variables and `onXChange(value, eventDetails)` callbacks as the React library, implemented with Solid primitives.

```sh
pnpm install
pnpm dev        # playground at http://localhost:5199
pnpm test       # vitest + jsdom
pnpm typecheck
```

## Status

| Group | Ported | Not yet |
| --- | --- | --- |
| Basics | Separator, Toggle, Switch, Collapsible, `useRender`, `mergeProps` | Button, DirectionProvider (context exists internally), CSPProvider |
| Forms | Field, Input, Fieldset, Form, Checkbox, CheckboxGroup, Radio, RadioGroup, ToggleGroup, Slider, NumberField | OTPField, PasswordField |
| Layout | Accordion, Tabs, Progress, Meter, Avatar, Toolbar, ScrollArea | NavigationMenu, Menubar |
| Overlays | Dialog, AlertDialog, Popover, PreviewCard, Tooltip, Menu (submenus, checkbox/radio items), Select | Drawer, ContextMenu, Toast, Combobox, Autocomplete, Listbox, FilterDropdown |

Each component directory lists its own skipped features in its tests or code comments. The main gaps everywhere are: no SSR/hydration, no handles/payloads/multiple triggers, no Viewport parts, and no hover safe-polygon (a short close grace period is used instead).

## How the React patterns map to Solid

| Base UI (React) | This port |
| --- | --- |
| `className={(state) => …}` | `class={(state) => …}` (and `style` can be a function too) |
| `render={<a />}` (element, cloned) | `render="a"` (tag name) or `render={(props, state) => <a {...props} />}`. Solid can't clone elements. `state` is a reactive getter object, so reading it in JSX stays live. |
| `useRenderElement` | `renderElement({ tag, props, state, stateAttributesMapping, internal, omit, ref })` in `src/utils/renderElement.tsx` |
| `mergeProps` | Reactive proxy merge: handlers are chained with the user's running first, `event.preventBaseUIHandler()` is supported, `class` values are combined (array form), `style` is merged, and refs are combined. `children` and `ref` are resolved untracked so state changes never recreate children. |
| `useControlled` | `createControllableSignal({ value, defaultValue })` |
| internal `useState` | `signal()` (`createSignal` with `ownedWrite`, since Solid 2.0 forbids writes from owned scopes otherwise) |
| `eventDetails.cancel()` | `createChangeEventDetails(reason, event)`, with the same `reason` strings |
| `useTransitionStatus` + `useOpenChangeComplete` | `createTransitionStatus(open, el)`: `data-starting-style` / `data-ending-style`, and unmount after `el.getAnimations()` settle |
| floating-ui React hooks | `@floating-ui/dom` behind `createAnchorPositioning`, plus `createDismissableLayer` (a stacked outside-press/Escape layer), `createFocusManager` and `createScrollLock` |
| CompositeRoot / CompositeItem | `createComposite` (roving tabindex, items sorted by DOM order) |
| `onChange` (React synthetic = input) | Solid's `onChange` is the native `change` event; use `onInput` for per-keystroke. |
| boolean `aria-*` props | Solid 2.0 treats booleans as attribute presence, so `mergeProps` stringifies boolean `aria-*` values. |

### Solid 2.0 notes

- Writes become visible after a flush, so components never re-read a signal they just set. Tests import `render`/`fireEvent` from `test-utils` (`test/utils.ts`), which flushes after rendering and after every event.
- Effects are the two-phase `createEffect(compute, apply)`: positioning, dismiss layers, focus management and scroll lock return their cleanups from `apply`.
- Contexts are their own providers (`<Ctx value>`). Optional contexts use a `null` default, because default-less contexts throw.
- Element refs don't write signals. A ref runs inside its element's spread effect, and a signal written there that the same spread reads (ids, `tabindex`, composite indexes) loops (`EFFECT_WRITES_OWN_SOURCE`). `createElementRef()` stores the node and publishes it in `onSettled`. Composite items (`composite.item()`) and Menu/Select items register through it.
- Anything that must change in the same flush as its source is derived, not relayed by an effect (`EFFECT_RELAY_TEAR`):
  - transition `mounted`/`status` derive from `open` plus a close counter;
  - the Tabs roving index is a writable derived signal (`createComposite({ highlight })`).
- The playground runs with no Solid dev diagnostics on load or across the scripted demo interactions.

## Layout

- `src/utils/`: the shared core described above.
- `src/<component>/index.tsx`: each exports a namespace object, e.g. `Dialog.Root`, `Dialog.Popup`.
- Shared overlay building blocks:
  - `src/popover/shared.tsx`, used by Dialog, Popover and PreviewCard.
  - `src/menu/shared.tsx`, used by Menu, Select and Tooltip. Its list navigation and typeahead live here too.
- `playground/`: Vite app. Each `demos/*.tsx` file default-exports `{ title, render }[]`.

## Upstream

Ported from Base UI at `37df60d` (2026-12-18). The porting rules are in `AGENTS.md`: mirror upstream structure, and port shared modules before components.

## Known follow-ups

- Restructure into upstream's layout: `src/base-utils`, `src/internals` and `src/utils/popups`, with per-part component folders (mapping in `AGENTS.md`).
- Replace `popover/shared.tsx` and `menu/shared.tsx` with a port of upstream's popup store (`utils/popups/store.ts`, `popupRoot.tsx`, `popupStoreUtils.ts`), plus per-component stores (`DialogStore`, `PopoverStore`, `MenuStore`, `TooltipStore`, `PreviewCardStore`, `ValuePopupStore`).
- `stableChildren` / `withResolvedChildren` were workarounds for the children-recreation bug, which is now fixed in `mergeProps`. They can be removed.
