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

| Group | Ported | Not yet |
| --- | --- | --- |
| Basics | Button, Separator, Toggle, Collapsible, DirectionProvider, `useRender`, `mergeProps` | CSPProvider |
| Forms | Field, Input, Fieldset, Form, Checkbox, CheckboxGroup, Radio, RadioGroup, Switch, ToggleGroup, Slider, NumberField | OTPField, PasswordField |
| Layout | Accordion, Tabs, Progress, Meter, Avatar, Toolbar, ScrollArea | NavigationMenu, Menubar |
| Overlays | Dialog, AlertDialog, Popover, PreviewCard, Tooltip, Menu, Select (handles, detached triggers, payloads, viewports, safe polygon) | Drawer, ContextMenu, Toast, Combobox, Autocomplete, Listbox, the filter parts of Menu and Select (need `filter-dropdown`) |

Not ported anywhere: SSR/hydration (and React-only helpers such as `PrehydrationScript`). Each test file's header lists the upstream cases it dropped and why.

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
