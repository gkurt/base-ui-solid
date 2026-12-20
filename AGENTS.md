# base-ui-solid: porting rules

This is a Solid 2.0 port of Base UI (`@base-ui/react`). The upstream clone is the source of truth.

## Same behaviour as Base UI, idiomatic Solid inside

Base UI is the source of truth for **what** each component does: its parts, props, state, data attributes, ARIA, keyboard and focus behaviour, and its tests. **How** it does it should be idiomatic Solid, not a line-by-line translation of React. Performance matters: the port has to be worth switching to.

- **Keep the public contract.** Parts, prop names, state shapes, data attributes and behaviour match upstream, and upstream's tests are ported and pass.
- **Write the internals as Solid.** Setup runs once, so decide what can be decided at setup there: skip a context's wiring when the context is absent, skip a group's effects outside a group, bind element attributes directly in JSX instead of merging prop objects. Create as few memos, effects, `merge`/`omit` views and getters as the behaviour needs. React's "recompute everything each render" shape does not have to survive.
- **Keep the module layout recognisable.** Use upstream's file names and module boundaries where they still fit, so an upstream change can be found here. Internals may diverge; say so in the file's header comment, with the upstream path.
- **No inventions where upstream has an answer** for behaviour: find what upstream does and do the same thing, the Solid way.
- **Cite the source.** Every ported file starts with a comment naming its upstream path(s), e.g. `// Port of packages/react/src/utils/popups/store.ts`.
- **Record the upstream commit.** Note it in the README "Upstream" line (currently `37df60d`, 2026-12-18) whenever you sync.
- **Measure.** For a change made for speed, check it with the bench (`bench/`, see its README) against `@base-ui/react`.

## Order of work: shared layer first

When porting a component, or a group of them:

1. List the upstream shared modules the component imports:
   - `packages/utils/src`
   - `packages/react/src/internals`
   - `packages/react/src/utils`, including `utils/popups`
   - shared stores such as `utils/popups/store.ts` and `value-popup`
2. Port, or bring up to date, those shared modules first, each with its tests.
3. Only then port the component's parts, on top of the shared layer.

Never grow a component-local copy of shared behaviour (the prototype's `popover/shared.tsx` and `menu/shared.tsx` were that mistake, and are gone).

## Target layout (mirrors upstream)

| Upstream | Here |
| --- | --- |
| `packages/utils/src/*` | `src/base-utils/*` |
| `packages/react/src/internals/*` | `src/internals/*` |
| `packages/react/src/utils/*` (incl. `popups/`) | `src/utils/*` (incl. `popups/`) |
| `packages/react/src/<component>/<part>/<Part>.tsx` | `src/<component>/<part>/<Part>.tsx` |
| `packages/react/src/<component>/store/*` | `src/<component>/store/*` |
| `packages/react/src/merge-props`, `use-render` | `src/merge-props`, `src/use-render` |
| `packages/react/test/*` | `test/*` |

See `PORTING.md` for how each React pattern is translated.

## Checks

- `pnpm exec vitest run` and `pnpm exec tsc --noEmit` stay green.
- Port upstream's tests alongside the module where practical.
- The playground (`pnpm dev`, port 5199) must show no Solid dev diagnostics.
