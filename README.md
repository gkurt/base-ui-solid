# base-ui-solid

Prototype port of [Base UI](https://base-ui.com) (`@base-ui/react` 1.10) headless components to **SolidJS 1.9**.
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
| `mergeProps` | Reactive proxy merge: handlers are chained with the user's running first, `event.preventBaseUIHandler()` is supported, `class` is concatenated, `style` is merged, and refs are combined. `children` and `ref` are resolved untracked so state changes never recreate children. |
| `useControlled` | `createControllableSignal({ value, defaultValue })` |
| `eventDetails.cancel()` | `createChangeEventDetails(reason, event)`, with the same `reason` strings |
| `useTransitionStatus` + `useOpenChangeComplete` | `createTransitionStatus(open, el)`: `data-starting-style` / `data-ending-style`, and unmount after `el.getAnimations()` settle |
| floating-ui React hooks | `@floating-ui/dom` behind `createAnchorPositioning`, plus `createDismissableLayer` (a stacked outside-press/Escape layer), `createFocusManager` and `createScrollLock` |
| CompositeRoot / CompositeItem | `createComposite` (roving tabindex, items sorted by DOM order) |
| `onChange` (React synthetic = input) | Solid's `onChange` is the native `change` event; use `onInput` for per-keystroke. |

## Layout

- `src/utils/`: the shared core described above.
- `src/<component>/index.tsx`: each exports a namespace object, e.g. `Dialog.Root`, `Dialog.Popup`.
- Shared overlay building blocks:
  - `src/popover/shared.tsx`, used by Dialog, Popover and PreviewCard.
  - `src/menu/shared.tsx`, used by Menu, Select and Tooltip. Its list navigation and typeahead live here too.
- `playground/`: Vite app. Each `demos/*.tsx` file default-exports `{ title, render }[]`.

## Known follow-ups

- The two overlay stacks (`popover/shared` and `menu/shared`) grew independently and should be merged into one popup store in `utils`.
- `stableChildren` / `withResolvedChildren` were workarounds for the children-recreation bug, which is now fixed in `mergeProps`. They can be removed.
- Solid 2.0 is out, but `vite-plugin-solid` stable still targets 1.x; revisit once plugin 3.0 ships.
