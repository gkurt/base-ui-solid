# base-ui-solid: porting rules

This is a Solid 2.0 port of Base UI (`@base-ui/react`). The upstream clone is the source of truth.

## Stay close to Base UI's own code

The goal is to keep upstream updates easy to port, so the port should be a translation, not a redesign.

- **Mirror upstream structure.** Use the same module boundaries, file names, function and type names, state shapes and code order as Base UI, adapted to the paths below. An upstream diff should map onto one obvious file here.
- **Translate the mechanism, keep the design.** Replace React machinery with its Solid 2.0 equivalent: hooks become `create*`/accessors, refs and `useStableCallback` become plain values, and `ReactStore`/selectors become signals, stores and derived accessors. Keep Base UI's state, responsibilities and control flow. Solid-only code (for example `utils/signal.ts`) gets a comment saying why upstream has no counterpart.
- **No inventions where upstream has an answer.** Before writing a helper or a component part, find the upstream code that does that job and port it. A deliberate deviation is allowed only when Solid forces it, and then it must be commented with the upstream path and the reason.
- **Cite the source.** Every ported file starts with a comment naming its upstream path(s), e.g. `// Port of packages/react/src/utils/popups/store.ts`.
- **Record the upstream commit.** Note it in the README "Upstream" line (currently `37df60d`, 2026-12-18) whenever you sync.

## Order of work: shared layer first

When porting a component, or a group of them:

1. List the upstream shared modules the component imports:
   - `packages/utils/src`
   - `packages/react/src/internals`
   - `packages/react/src/utils`, including `utils/popups`
   - shared stores such as `utils/popups/store.ts` and `value-popup`
2. Port, or bring up to date, those shared modules first, each with its tests.
3. Only then port the component's parts, on top of the shared layer.

Never grow a component-local copy of shared behaviour. Today's `popover/shared.tsx` and `menu/shared.tsx` are exactly that mistake.

## Target layout (mirrors upstream)

| Upstream | Here |
| --- | --- |
| `packages/utils/src/*` | `src/base-utils/*` |
| `packages/react/src/internals/*` | `src/internals/*` |
| `packages/react/src/utils/*` (incl. `popups/`) | `src/utils/*` (incl. `popups/`) |
| `packages/react/src/<component>/<part>/<Part>.tsx` | `src/<component>/<part>/<Part>.tsx` |
| `packages/react/src/<component>/store/*` | `src/<component>/store/*` |
| `packages/react/src/merge-props`, `use-render` | `src/merge-props`, `src/use-render` |

Where today's prototype modules should move:

| Ours now | Upstream counterpart |
| --- | --- |
| `utils/renderElement.tsx` | `internals/useRenderElement.tsx` |
| `utils/mergeProps.ts` | `merge-props/` |
| `utils/createControllableSignal.ts` | `base-utils/useControlled.ts` |
| `utils/transition.ts` | `internals/useTransitionStatus.ts`, `internals/useAnimationsFinished.ts` |
| `utils/floating.ts` | `internals/useAnchorPositioning.ts`, `utils/popups/positioning/` |
| `utils/focus.ts` | `utils/popups/focus/` |
| `utils/layers.ts` | `utils/popups/floating-root/`, `utils/popups/tree/` |
| `utils/composite.ts` | `internals/composite/` |
| `utils/eventDetails.ts` | `internals/createBaseUIEventDetails.ts`, `internals/reasons.ts` |
| `utils/stateAttributes.ts` | `internals/getStateAttributesProps.ts` |
| `utils/button.ts` | `internals/use-button/` |
| `popover/shared.tsx`, `menu/shared.tsx` | `utils/popups/store.ts`, `popupRoot.tsx`, `popupStoreUtils.ts`, per-component `store/` |

## Checks

- `pnpm exec vitest run` and `pnpm exec tsc --noEmit` stay green.
- Port upstream's tests alongside the module where practical.
- The playground (`pnpm dev`, port 5199) must show no Solid dev diagnostics.
