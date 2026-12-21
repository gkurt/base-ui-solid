# base-ui-solid

Unstyled, accessible UI components for **SolidJS 2.0**: a port of [Base UI](https://base-ui.com) (`@base-ui/react`).

Every component keeps Base UI's parts, props, state, `data-*` attributes, CSS variables, ARIA wiring and keyboard and focus behaviour, and upstream's tests are ported and pass. Inside, it is written as Solid: components set up once and update through fine-grained reactivity.

> **Unofficial.** This is a community port. It is not affiliated with or endorsed by MUI or the Base UI team. Report issues with this port [here](https://github.com/gkurt/base-ui-solid/issues), not upstream.

## Install

```sh
pnpm add @gkurt/base-ui-solid solid-js @solidjs/web
```

Peer dependencies: `solid-js` and `@solidjs/web` 2. With Vite, use `@solidjs/vite-plugin`: it compiles the package's JSX source with your app. Bundlers without the Solid compiler get a precompiled build.

## Usage

Import a component from its subpath (or everything from `@gkurt/base-ui-solid`). Each component is a namespace of parts:

```tsx
import { Dialog } from '@gkurt/base-ui-solid/dialog';

export function DeleteDialog() {
  return (
    <Dialog.Root>
      <Dialog.Trigger class="button">Delete</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop class="backdrop" />
        <Dialog.Popup class="popup">
          <Dialog.Title>Delete file?</Dialog.Title>
          <Dialog.Description>This can't be undone.</Dialog.Description>
          <Dialog.Close class="button">Cancel</Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
```

Components render no styles. Style them with `class` and the state attributes they set, such as `[data-open]`, `[data-disabled]` or `[data-highlighted]`, as in Base UI.

## Documentation

Use the [Base UI docs](https://base-ui.com/react/overview/quick-start) as the reference for every component: parts, props, data attributes and examples apply here, with these differences.

- `className` → `class`. `render` is a tag name or a function `(props, state) => JSX`: Solid can't clone elements, so `render={<a />}` becomes `render="a"` or `render={(props) => <a {...props} />}`.
- Refs passed as props (`actionsRef`, `inputRef`, `initialFocus`...) are functions or `{ current }` objects.
- Attributes use Solid's names (`tabindex`, `for`, `autofocus`); style objects use CSS property names with units.
- Text inputs fire `onInput` per keystroke (Solid's `onChange` is the native `change` event).
- Client-only: there is no SSR or hydration support yet.

## Components

| Group | Components |
| --- | --- |
| Basics | Button, Separator, Toggle, Collapsible, DirectionProvider, CSPProvider, `useRender`, `mergeProps`, `unstable-use-media-query` (subpath only, as upstream) |
| Forms | Field, Input, Fieldset, Form, Checkbox, CheckboxGroup, Radio, RadioGroup, Switch, ToggleGroup, Slider, NumberField, OTPField, PasswordField (`PasswordFieldPreview`) |
| Layout | Accordion, Tabs, Progress, Meter, Avatar, Toolbar, ScrollArea, NavigationMenu, Menubar |
| Overlays | Dialog, AlertDialog, Drawer, Popover, PreviewCard, Tooltip, Toast, Menu, ContextMenu, Select, Listbox (`ListboxPreview`), Combobox, Autocomplete |

Every component in upstream's `packages/react/src` is ported. `PasswordFieldPreview` and `ListboxPreview` are previews upstream too.

## Package

One subpath per component (`@gkurt/base-ui-solid/dialog`, `/merge-props`, `/use-render`, `/types`, `/unstable-use-media-query`) next to the root entry, as `@base-ui/react`, with `sideEffects: false`. Upstream's `internals/*` subpaths, there for MUI's other packages, are not exported. Each entry resolves to:

- `solid`: `dist/source`, JSX preserved, so the app's Solid compiler compiles it (what `@solidjs/vite-plugin` resolves).
- `default`: `dist/esm`, compiled with `@solidjs/vite-plugin`, for tooling without the Solid compiler.
- `types`: `dist/types`.

Both keep one file per module. Development-only warnings are behind `process.env.NODE_ENV` checks for the app's bundler to strip, as upstream ships them.

## Browsers

The test suite runs in Chromium and jsdom in CI. In Firefox and WebKit it fails only where upstream's own suite fails in those test browsers (mostly touch-event emulation).

## Known issues

Differences from `@base-ui/react` that remain, each commented in the source:

- Which detached trigger claims an already-open popup follows effect order, not tree order.
- A Combobox Input or Trigger is still disabled when a parent's effect runs in the same flush.
- Listbox: reordering items around the focused one blurs it, since Solid's keyed `For` moves both nodes of a swap.
- Text controls that mirror a value (NumberField.Input, OTPField.Input, Combobox and filter inputs) write the DOM value themselves, since Solid has no controlled inputs.
- Solid's delegated events don't reach a portal element that a portal part's `render` returns inside its own `<Portal>`, and a portal container that an exit animation removes resolves before it is removed.
- Native focus and blur events aren't cancelable, so a handler's `preventDefault()` leaves `defaultPrevented` false where React's synthetic events set it (NumberField, OTPField).
- Solid delegates events through `composedPath()`, so a touch whose path is only `window` never reaches the handler (Drawer).

## Upstream

Ported from Base UI at `37df60d` (2026-12-18); checked against `ba82e89` (2026-12-19), whose later commits only bump tooling and CI dependencies. Each source file starts with `// Port of packages/...` naming its upstream file.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests and the porting rules.

## License

MIT, see [LICENSE](LICENSE). Base UI is © Material-UI SAS, MIT.
