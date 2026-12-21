# base-ui-solid

Unstyled, accessible UI components for **SolidJS 2.0**: a port of [Base UI](https://base-ui.com) (`@base-ui/react`).

Every component keeps Base UI's parts, props, state, `data-*` attributes, CSS variables, ARIA wiring and keyboard and focus behaviour, and upstream's tests are ported and pass. Inside, it is written as Solid: components set up once and update through fine-grained reactivity.

> **Unofficial.** This is a community port. It is not affiliated with or endorsed by MUI or the Base UI team. Report issues with this port [here](https://github.com/gkurt/base-ui-solid/issues), not upstream.

## Install

```sh
pnpm add @gkurt/solid-base-ui solid-js @solidjs/web
```

Peer dependencies: `solid-js` and `@solidjs/web` 2. With Vite, use `@solidjs/vite-plugin`: it compiles the package's JSX source with your app. Bundlers without the Solid compiler get a precompiled build.

## Usage

Import a component from its subpath (or everything from `@gkurt/solid-base-ui`). Each component is a namespace of parts:

```tsx
import { Dialog } from '@gkurt/solid-base-ui/dialog';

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
- Server rendering: components render on the server and hydrate. Apps with the Solid plugin (SolidStart, Vite) compile the package's `solid` export condition themselves; other tooling gets precompiled builds, a server build for the `node`, `worker` and `deno` conditions and a hydratable DOM build for `browser`, resolved as `solid-js` and `@solidjs/web` resolve theirs (`pnpm test:package` checks both ways). Upstream's hydration behaviour is ported (the pre-hydration scripts of `Tabs.Indicator` and `Slider.Thumb`, formatting with `en-US` until hydrated, label links and form names before hydration), with its server-rendering tests (`renderToString` in `test/utils.ts`).

## Components

| Group | Components |
| --- | --- |
| Basics | Button, Separator, Toggle, Collapsible, DirectionProvider, CSPProvider, `useRender`, `mergeProps`, `unstable-use-media-query` (subpath only, as upstream) |
| Forms | Field, Input, Fieldset, Form, Checkbox, CheckboxGroup, Radio, RadioGroup, Switch, ToggleGroup, Slider, NumberField, OTPField, PasswordField (`PasswordFieldPreview`) |
| Layout | Accordion, Tabs, Progress, Meter, Avatar, Toolbar, ScrollArea, NavigationMenu, Menubar |
| Overlays | Dialog, AlertDialog, Drawer, Popover, PreviewCard, Tooltip, Toast, Menu, ContextMenu, Select, Listbox (`ListboxPreview`), Combobox, Autocomplete |

Every component in upstream's `packages/react/src` is ported. `PasswordFieldPreview` and `ListboxPreview` are previews upstream too.

## Package

One subpath per component (`@gkurt/solid-base-ui/dialog`, `/merge-props`, `/use-render`, `/types`, `/unstable-use-media-query`) next to the root entry, as `@base-ui/react`, with `sideEffects: false`. Upstream's `internals/*` subpaths, there for MUI's other packages, are not exported. Each entry resolves to:

- `solid`: `dist/source`, JSX preserved, so the app's Solid compiler compiles it (what `@solidjs/vite-plugin` resolves).
- `default`: `dist/esm`, compiled with `@solidjs/vite-plugin`, for tooling without the Solid compiler.
- `types`: `dist/types`.

Both keep one file per module. Development-only warnings are behind `process.env.NODE_ENV` checks for the app's bundler to strip, as upstream ships them.

## Performance

[`bench/`](bench/README.md) renders the same UIs with `@base-ui/react` 1.10.0 and with this port, and drives them in Chromium. Medians at 4x CPU throttling (a mid-range phone), run on 2026-12-21; full tables in [`bench/results/summary.md`](bench/results/summary.md).

- **Updates are faster.** In a 300-row table, select all / deselect all take 3.4–3.6× less CPU (69 vs 324 ms to paint), updating every 10th row 2× less, toggling one row 1.4× less. Selecting a Combobox item and closing takes 2.3× less CPU; type-to-filter 1.3×. Menu, Accordion and Dialog interactions take 1.0–1.6× less CPU.
- **Mounting is about even, and slower for popup triggers.** Mounting 300 Checkboxes, Switches, NumberFields or Selects is 1.0–1.2× faster, 300 Buttons or Progress bars 1.1× slower, and 300 Tooltip, Popover or Menu triggers 1.3–1.5× slower. The 300-row table mounts 1.1× slower (and unmounts 1.2× slower), the settings form 1.2× slower; opening a Combobox with 1,000 unvirtualized items takes 1.3× longer.
- **Boot:** evaluating the app's script takes 5 ms against 47 ms.
- **Memory:** the mounted table takes 13% more heap (73 vs 65 MB) with 42% fewer DOM nodes; neither retains anything after unmount.
- **Size:** the library's own code is larger than `@base-ui/react`'s (gzip, framework excluded: Dialog 25.8 vs 21.9 kB, Select 58.2 vs 49.9 kB, everything 222 vs 174 kB), but Solid's runtime is 11 kB against React DOM's 67 kB. An app using Dialog ships about 37 kB against 89 kB; with every component, 234 vs 241 kB.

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

Ported from Base UI at `892b0a5` (2026-12-21), the tip of upstream `master` when last synced. Each source file starts with `// Port of packages/...` naming its upstream file.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests and the porting rules.

## License

MIT, see [LICENSE](LICENSE). Base UI is © Material-UI SAS, MIT.
