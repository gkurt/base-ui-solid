# Changelog

Versions follow semver. While the version is 0.x, a minor bump (0.1 → 0.2) may break the API; patches don't.

## 0.1.1 (2026-12-22)

Fixes for composing parts through `render` (a tooltip's trigger rendered as a Button, a Toggle or another popup's trigger):

- Types: the props a part hands to `render` spread on another part. Parts now accept `false` for `style` and for the `id` of parts that generate one, as Solid's JSX types them (`false` removes the attribute). A `false` id means no id, like upstream's empty id.
- Development warnings: spreading those props on a part no longer logs `STRICT_READ_UNTRACKED` on mount. The values were always live; the warning came from presence checks made without `untrack`, which development builds now wrap (production keeps the unwrapped check, where Solid has no such warning).
- Development warnings: opening a popup from an element whose `id` isn't the one its trigger registered (a `render` element with its own id, or a part that replaces the handed `id`) no longer logs `EFFECT_WRITES_OWN_SOURCE` / `EFFECT_RELAY_TEAR` about `store.activeTriggerId`. The store records the registered id when it opens instead of correcting it from an effect.

## 0.1.0 (2026-12-21)

First release: a SolidJS 2.0 port of Base UI (`@base-ui/react`) at upstream commit `61293e9` (2026-12-21).

- Every component in upstream's `packages/react/src`, with the same parts, props, state, data attributes, ARIA and keyboard behaviour. See the README for the components and the API differences from `@base-ui/react`.
- One subpath per component plus the root entry. Ships JSX source for the Solid compiler (`solid` condition), precompiled server and browser builds and type declarations.
- Server rendering and hydration, with upstream's hydration behaviour (pre-hydration scripts for `Tabs.Indicator` and `Slider.Thumb`, `en-US` formatting until hydrated).
