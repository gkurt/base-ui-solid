# Translating Base UI (React) to Solid 2.0

These are the conventions every ported file follows. The aim: put an upstream file and its port side by side and read them line for line. Keep upstream's names, order, comments, JSDoc and dev warnings. Only change what Solid forces.

Upstream: a local clone of `mui/base-ui` checked out at the commit in README (`git clone https://github.com/mui/base-ui && git checkout <commit>`).
Solid 2.0 reference: `node_modules/solid-js/CHEATSHEET.md` and `node_modules/solid-js/skills/`.

## Files

- One port per upstream file, at the mirrored path (see `AGENTS.md`). Keep the file name, including the `use` prefix.
- First line: `// Port of packages/<pkg>/src/<path>` (several lines if the file merges more than one).
- Drop `'use client'`, `React.useDebugValue` and `/* eslint-disable */` comments that only concern React rules.
- Imports: `@base-ui/utils/x` becomes the relative path to `src/base-utils/x`. React imports become `solid-js` / `@solidjs/web`.
- Upstream tests: port pure (non-React) `*.test.ts` / `*.spec.ts` next to the module as `*.test.ts`. Hook and component tests are rewritten against our `test-utils` when the behaviour is not already covered.
- Upstream modules that only exist for React's sake are not ported (list in "Not ported" below). Where upstream code calls them, drop the call and leave `// React-only: <name>`.

## Components run once

A React component body runs on every render. A Solid component body runs once. So:

| Upstream | Port |
| --- | --- |
| `props.x` read during render | read `props.x` inside a getter, accessor or JSX, never destructured at setup |
| `const { a = 1, ...other } = props` | `const a = () => props.a ?? 1`; `const other = omit(props, 'a', ...)` |
| `React.useState(init)` | `const [x, setX] = signal(init)` (`base-utils/signal`, owned writes allowed); reads become `x()` |
| `React.useRef(v)` | `const ref = { current: v }` (keep `.current`) |
| `useRefWithInit(fn)` | `{ current: fn() }` |
| `useStableCallback(fn)`, `React.useCallback(fn, deps)` | `fn` (functions are already stable) |
| `useValueAsRef(value)` | an accessor: `() => value` |
| `React.useMemo(() => f(a, b), [a, b])` | `createMemo(() => f(a(), b()))`, or a plain function when cheap |
| `useIsoLayoutEffect(fn, deps)`, `React.useEffect(fn, deps)` | `createEffect(() => [deps...], ([...]) => { body; return cleanup; })` (two-phase; the compute reads every dependency) |
| effect with `[]` deps | `onSettled(() => { body; return cleanup; })` |
| `useOnMount(fn)` | `onSettled(fn)` |
| `React.createContext<T \| undefined>(undefined)` | `createContext<T \| null>(null)`, read with `useContext(Ctx) ?? undefined`. Verified: in Solid 2, reading a context whose default is `undefined` (or missing) throws outside a provider. Contexts with a real upstream default keep it (`createContext<T>(DEFAULT)`) |
| `<Ctx.Provider value={v}>` | `<Ctx value={v}>` |
| `React.forwardRef` | plain function component; `ref` is a prop |
| `onFocus` / `onBlur` on a container, relying on React's bubbling | `onFocusIn` / `onFocusOut` (Solid binds the native, non-bubbling events) |
| `useForcedRerendering` + layout-effect flush | a version signal tracked by a two-phase `createEffect` |
| a ref callback re-created when its deps change | register in the ref, re-register from a deferred effect on the deps, unregister with `onCleanup` in the body (not allowed inside refs; Solid never calls refs with `null`) |
| a component that provides a context and renders its own element | call `useRenderElement` inside the provider's children, so the element resolves the context |
| `React.Dispatch<SetStateAction<T>>`, `React.RefObject<T>` | `(value: T \| ((prev: T) => T)) => void`, `{ current: T }` |
| `htmlFor` | `for` |
| an effect that runs after every commit (no deps) | an effect on the inputs it reads; comment what is lost |
| `useMergedRefs(a, b)` | `useMergedRefs(a, b)` port: returns one ref function that calls each |
| `React.ReactNode` / `React.ReactElement` | `JSX.Element` from `@solidjs/web` |
| `React.cloneElement`, `React.Children` | not available. Use the `render` prop function form instead |
| `ReactDOM.flushSync(fn)` | `fn(); flush()` |
| `useTimeout()` / `Timeout` | the ported `Timeout` class, cleared in `onCleanup` (same for `useAnimationFrame`, `useInterval`) |
| `React.CSSProperties` objects | `JSX.CSSProperties`: kebab-case property names, explicit units (`'1px'`, not `1`) |
| `useId(idProp)` | `useId(() => props.id)` returns an accessor |
| `useControlled({ controlled, default })` | `controlled` is an accessor; returns `[Accessor<T>, setter]` |

## Values that change: accessors and getters

- A hook parameter that upstream recomputes each render is passed as a **getter** on the params object. Inside the hook, read it lazily: `params.disabled`, or `const disabled = () => params.disabled ?? false`. Never destructure reactive params.
- A hook result that upstream recomputes each render is returned as an **accessor** (`() => T`) or as a getter on the returned object. Keep upstream's field names.
- A changing positional hook argument becomes `Accessor<T>` (default `() => value` where upstream has a default value).
- A props getter keeps upstream's key set: decide conditional keys when the getter is called, not with getters returning `undefined` (a present key overrides props merged to its left).
- A props object whose key set changes (upstream rebuilds it each render) is `createLiveProps(() => ({...}))` from `base-utils/createLiveProps`.
- React's derived-state pattern (`setState` during render) becomes a writable derived signal, `createSignal((prev) => adjust(source(), prev))`, with the same `adjust` applied after each setter write. Reference: `internals/useTransitionStatus.ts`.
- Callbacks that can run inside an effect's apply phase read reactive values with `untrack` (or receive them from the compute), to avoid `STRICT_READ_UNTRACKED`.
- React "once per commit" latches reset when the snapshot is taken (in the memo), not in a later effect: effects of the same flush can run after a memo recomputes.
- Resolvers that read `render.props` (React element render props) reduce to the component's own props; their React-element test cases are dropped.
- In JSX use `tabindex` (lowercase) and string ARIA values (`aria-hidden="true"`).
- `ReactDOM.createPortal` becomes `<Portal mount>` (no wrapper element; it moves its content when `mount` changes). A provider made by the portal component goes in as the portal node's children, so the component's own hooks still read the parent context.
- Element refs kept in `{ current }` objects are cleared by an `onCleanup` in the owner of the conditional block (e.g. a `Show` child), never inside the ref.
- Context values that upstream rebuilds when an element changes are static objects with getters; effects that depended on the context identity read those getters in their compute.
- `createElementRef` publishes in its creator's `onSettled`: only use it for elements rendered in the same settle (not content that waits for a portal node).
- Capture-phase props (`onClickCapture`, ...) have no Solid equivalent: attach native capture listeners to the element from an effect, and comment that React-tree portal propagation is lost.
- Interaction hooks return one live props object, `createLiveProps(() => enabled() ? { reference, floating } : {})`, with the bags built once; handlers read options and store state when they fire.
- Tests that mock `requestAnimationFrame` synchronously call `resetAnimationFrameScheduler()` in `beforeEach`.
- ARIA booleans are strings (`aria-selected={'true'}`): Solid 2 renders `true` as `""`.
- A hook whose store can change upstream (a detached trigger moving from its handle's store to the Root's) accepts `S | Accessor<S>`; hooks whose store is fixed take it plain.
- Upstream's `enabled ? {...} : {}` / `undefined`-while-disabled prop returns become `createLiveProps`.
- `@floating-ui/react-dom` imports become `@floating-ui/dom` (same middleware and types; `port-verbatim.py` rewrites them). Its `useFloating` hook is ported in `utils/popups/positioning/floatingUIReactDOM.ts`. Middleware `deps` arguments are dropped; the middleware array is a memo.
- Remounting with `key={k}` becomes `<Show when={k()} keyed>{(_k) => ...}</Show>`, reading children through a getter inside. `Show` function children must declare a parameter.
- Hook results that upstream callers destructure return accessors for their reactive fields; otherwise use getters.
- A component's `ref` stays in its element props; an upstream `forwardedRef` option becomes optional.
- Refs whose `null` call matters (e.g. `arrowRef`) take `null` explicitly, and the component calls them from `onCleanup`.
- jsdom positioning tests stub `documentElement.clientWidth/clientHeight`, element `offsetWidth/offsetHeight` and the anchor's `getBoundingClientRect` (Floating UI measures the floating element from CSS).
- `mergeProps` reads `children` tracked, like Solid's own prop getters (the insert owns the scope), so a lone reactive child (`{label()}`, `{cond() ? <X /> : null}`) updates. Presence checks (`in`) are untracked: a live layer must never subscribe whoever asks whether a key exists.
- React `onChange` on text inputs becomes `onInput`; `autoFocus` becomes `autofocus` plus `focus()` in `onSettled`.
- `useState(prop)` + `useValueChanged(prop, set)` becomes a writable derived signal over the prop.
- A passive effect that upstream relies on running after children's layout effects defers its work with `queueMicrotask`.
- A part that mounts and unmounts renders `<Show>` with `useRenderElement` inside it.
- A part state built as `{ ...ctx.state, x }` becomes `merge(ctx.state, { get x() { ... } })`.
- Solid refs are never called with `null`: hooks holding element refs check `isConnected`.
- Composite roots move focus in a microtask: keyboard tests `await Promise.resolve(); flush()`.
- A container element that descendants rendering later must be found inside (e.g. a positioner holding the popup) is published in `onSettled`, not from its ref.
- React restores a controlled input after its change event; Solid doesn't. Hidden inputs that mirror a value write the rendered value back after native `change` events.
- React's checkbox/radio `onChange` comes from `click` (with modifier keys): handle the change from `click`, or build the change details from the click event.
- Solid runs refs before it sets attributes: work that reads `disabled`/`checked` belongs in an effect, not a ref.
- Inserting siblings around an element from a `<Show>` in the same fragment re-inserts the element and drops its focus: insert such siblings imperatively.
- Props that a cleanup reads when the popup unmounts are frozen while unmounting (React reads the last render's props).
- Effects re-run on every notification; when upstream's effect depends on a set of values and must not re-run for unrelated notifications, compute them in a memo with a field-by-field `equals`.
- Solid 2 `<For>` passes the item as a plain value, not an accessor.
- `getXProps(externalProps)` helpers return a props object built with `mergeProps` (getters stay live). Call them once, not per render.
- State objects passed to `render` / `className` / `style` are objects with getters (`get open() { return open(); }`).

## Writes in Solid 2.0

- Writes become visible after a flush. Code that writes and then reads in the same handler reads the **plain** value it just wrote (or `store.state`, which updates synchronously), never the signal.
- Signals written from refs, effects or bodies need `ownedWrite` (`signal()` sets it).
- A ref must not write a signal that its own element's spread reads (`EFFECT_WRITES_OWN_SOURCE`). Element refs that upstream keeps in state use `createElementRef()` or `store.useStateSetter(key)`, which publish after mount.
- Don't relay values with effects when the value is derived. Compute it (`EFFECT_RELAY_TEAR`). `ReactStore.useSyncedValue` / `useControlledProp` follow this by deriving the key from the accessor.
- A layout effect that writes values into a store whenever they change becomes `store.useSyncedValuesOnChange(keys, () => values)`: the keys read the values in the same flush, and a `set`/`update` of a key (e.g. `clearPositioning`) holds until the values change again (`useFloatingRootStore`).
- A reset that upstream writes from a layout effect when a value changes (`if (!open) setX(null)`) is a writable derived signal over that value, `createSignal((prev) => (open() ? prev : null))` (`useOpenInteractionType`, `floatingUIReactDOM`'s `isPositioned`, Menu's `stickIfOpen`). When the value is store state, apply the reset where the store writes it (`MenuStore.setState` for `hoverEnabled`/`activeIndex`, `BasePopupStore.resetOnUnmount` for a kept-mounted positioner's `clearPositioning`); keep the effect only for writes that don't pass there (an `open` prop).
- A caller's render-phase reset of a hook's state folds into the hook's derived state rather than an effect (`useTransitionStatus`'s Solid-only `forceUnmounted`, used by NavigationMenu.Content).
- Children that report their state to a parent from an effect (`setFloatingRootStore(store)`, `setDrawerOpen(store, open)`) register an accessor instead, and the parent derives from the registrations (NavigationMenu's `registerTriggerStore`, DrawerProvider's `registerDrawer`).
- An imperative registration from a layout effect whose input is already reactive (the Positioner's `refs.setPositionReference(anchor)`) is derived and passed down as an accessor (`useBaseUIFloating`'s `positionReference`); the effect stays for inputs that resolve after mount (refs, getters).
- An effect whose apply ignores a dependency in some state (closed, disabled) can read it only in the other state, so a relay elsewhere doesn't re-run it (`useListNavigation`'s focus sync reads `activeIndex` only while open).
- Find the effects behind an `EFFECT_RELAY_TEAR`/`EFFECT_WRITES_OWN_SOURCE` by naming them: `createEffect(compute, apply, { name })` shows the name in the report (a throwaway Vite plugin that names every `createEffect` after its `file:line` does it for the whole playground). `OBSERVE.diagnostics.subscribe` from `solid-js` also reports the `info`-level findings the console leaves out.

## Store (`base-utils/store`)

`Store`, `ReactStore`, `createSelector` and `createSelectorMemoized` keep upstream's API. Differences:

- `store.state` updates synchronously and `subscribe` listeners fire synchronously, as upstream.
- `store.useState(key, ...args)` and `useStore(store, selector, ...args)` return an **accessor**. Reads are tracked per state key.
- `useSyncedValue(key, accessor)`, `useSyncedValues({ get a() {...} })` and `useControlledProp(key, accessor)` take accessors or getter objects. The key reads straight from the source in the same flush instead of being copied by an effect.
- `useContextCallback(key, fn)` assigns `fn` (no stable wrapper needed). `useStateSetter(key)` returns a ref-safe setter.

Synced keys bypass `setState`. Popup stores therefore commit through `BasePopupStore`'s pattern: a store that overrides `setState` calls `this.resolveSyncedKeys(newState)` and reads the previous state from `this.committedState` (see `value-popup/ValuePopupStore.ts`). Hooks that take a store accept a `Pick` of the `ReactStore` members they use (a class with private members makes TypeScript reject subclass stores with more state). Seeding a store from props at setup uses `untrack`. Context values from providers are static: put changing values behind getters.

- A Solid effect re-runs on every notification, even when its compute returns an equal value. A port of a "when X changes" render-time update compares against the previous value itself.
- React ignores DOM events fired during its commit (e.g. focus moved by an unmount cleanup); Solid delivers them. Handlers that would react to such focus need a guard.
- Upstream code that relies on a child's layout effect running before the parent's may need `queueMicrotask` (e.g. CompositeList refreshing `elementsRef` before the owner reads it).
- An owner disposes its children newest first, after its own effects were created: a cleanup that must run before the content's cleanups (React's layout cleanup) goes on a child owner created after the content (`runWithOwner(owner, () => createRoot(...))`, see `FloatingFocusManager`).
- A control whose state FieldRoot shows (`filled`) registers it as a source (`registerFilledSource`) instead of pushing it from an effect.
- A hook that writes signals must not be called inside a provider's JSX children (it re-runs on its own writes): render it in a child component.
- Reading a conditional JSX prop getter from a ref callback, or from a store commit a ref triggers, throws `PRIMITIVE_IN_EFFECT_CALLBACK`: memoize root values a store syncs.
- Solid's spread assigns `value` on every change, which moves the caret: controlled text inputs write it only when it differs.
- A JSX `ref` after a spread loses to the spread's own `ref`; merge it with `mergeProps(props, { ref })`. `useMergedRefs` calls a replaced ref with `null`.
- A hook whose interaction store changes while it stays mounted (NavigationMenu's positioner) receives it as a getter; `useAnchorPositioning` / `useBaseUIFloating` read it lazily.
- `useSwipeDismiss` returns `swiping`/`dragDismissed` as getters and `pointerProps`/`touchProps` as live props; `style={swipe.getDragStyles()}` tracks the swiping state, not the drag offset, which the hook writes imperatively.
- Upstream decides whether to render Toast's Title/Description/Action by inspecting React children; here a part renders when its resolved children are renderable or `render` is a function.
- A fragment holding one element plus `<Show>` siblings can re-insert the element when they mount and drop its focus: put an empty text node next to it (PopoverTrigger, Toast viewport).
- The compiler drops a component `ref` written as an expression (`<Part ref={x ?? undefined} />`); bind it to a `const` first. On plain elements the expression works.

## Testing

- Shared test helpers live in `test/` (upstream: `packages/react/test`).
- `vitest run` hides console output: run with `--silent=false` to see Solid dev diagnostics.
- Solid runs effects in creation order, while React runs a child's layout effects before its parent's: a test that relies on that order renders the parent's hook after its children.

- With fake timers, `await vi.runOnlyPendingTimersAsync()` before `vi.useRealTimers()`, or animation frames stop for the rest of the file.
- user-event's touch `click` has an empty `pointerType`; dispatch touch sequences by hand where the pointer type matters.
- Use `<For keyed>` in tests where upstream relies on React `key` for stable identity.

- React's synthetic `preventDefault` on focus/blur has no native equivalent (native focus events can't be cancelled); tests that rely on it are dropped.
- In test components strip `ref` with `omit`, not destructuring (STRICT_READ_UNTRACKED). Pass `which` explicitly in key events that rely on it.
- `test/setup.ts` mirrors upstream's `setupVitest`: animations disabled, log-once and animation-frame state reset after each test, and rAF replaced by `setTimeout` (with real ids, so `cancelAnimationFrame` works).
- A component that throws when its root context is missing is tested inside an `<Errored>` boundary; without one the error also escapes the inner component's computation as an uncaught exception.
- Native `mouseenter`/`mouseleave` don't bubble, and React's `onPointerLeave` comes from `pointerout`: fire them on the element that has the handler.
- jsdom rejects `new PointerEvent(type, { view: window })` under vitest; tests whose code dispatches one replace `window.PointerEvent` with a subclass that drops `view`.
- Moving a focused node in a keyed `<For>` blurs it, and Solid's swap moves both nodes, so upstream tests that reorder around the focused item can differ.
- Tests run with `TZ=UTC` (`vite.config.ts`), as upstream's do.
- `describeConformance(Part, () => options)` (`test/describeConformance.tsx`): pass a component that spreads its props onto the part and render `{node()}` in the `render` option; use `skip: [...]` with a comment for cases a part can't pass.

## useRenderElement

`useRenderElement(element, componentProps, params)` keeps upstream's signature and returns `JSX.Element`.

- `componentProps` is the Solid props object: `render`, `className`/`class`, `style`.
- `params.state` is a getter object; `params.ref` is a ref or an array of refs; `params.props` is a props object or an array of them, merged with upstream's `mergeProps` semantics.
- `params.stateAttributesMapping` and `params.enabled` work as upstream.
- `render` takes a tag name or `(props, state) => JSX`. A React element in `render` has no Solid counterpart.

## Server rendering and hydration

Components render on the server and hydrate (`pnpm test:ssr`, see `test/ssr/README.md`). Helpers are in `src/utils/ssr.ts`.

- Code that builds DOM nodes itself (`document.createElement`, `spread` on a made element, an anchor text node) runs only on the client: `canRenderDirectly()` gates the direct-binding fast paths, which hand over to the generic `dynamic()` path on the server and while hydrating, and `createAnchorNode()` returns nothing on the server.
- Upstream's layout effects don't run on the server and run after hydration. Where a Solid port does that work at setup instead (a part registering with its parent), wrap it in `registerAfterHydration`, or skip it with `isServer` inside an `onSettled`. Solid doesn't write attributes while hydrating, so a value the hydrating client computes differently from the server stays stale in the DOM.
- Import nothing client-only from `@solidjs/web` by name (`installHostTagging`): the server build lacks it, and a named import fails to load there even if only client code calls it. Use a namespace import. `pnpm test:package` loads the server build in plain Node and catches this; Vite's dev SSR (`pnpm test:ssr`) doesn't.
- A value the client writes imperatively (an effect, a ref) never reaches the server HTML. Render it as an attribute when `isServer` (`ComboboxInput`'s `value`).
- Hydration keys are counted from owners. A server-only branch must create the same owners as the client (`onSettled`, memos, components): skip the work inside the callback, not the call.
- `useIsHydrating()` (`base-utils/hydration.ts`) is true on the server and while hydrating, and turns false in `onSettled`: render what the server rendered until then (`useFormatLocale`, `Tabs.Indicator`'s measurement). `PrehydrationScript` takes `isServer ? script : ''`, so client bundles drop the script body.
- Unit tests server-render with `renderToString(Fixture, props)` from `test-utils`: the component must be exported from a `*.fixtures.tsx` module (Solid compiles JSX differently for the server), and `hydrate()` hydrates the result. Test code is compiled hydratable.
- A server render writes no signal (Solid warns, and will throw). Store version bumps (`Store.touchKey`, `bumpChangedKeys`) are skipped on the server, where no reader re-runs.

## Not ported (React-only)

`reactVersion`, `safeReact`, `fastHooks`, `getReactElementRef`, `useForcedRerendering`, `useOnMount` (use `onSettled`), `useIsoLayoutEffect` (use `createEffect`), `useStableCallback`, `useValueAsRef`, `useRefWithInit`, `useOnFirstRender`, `StoreInspector` (dev tool).
- Tests keep upstream's gates: `skipIf(isJSDOM)` cases run in Chromium (`pnpm test`), `skipIf(!isJSDOM)` cases in jsdom (`pnpm test:jsdom`). Don't rewrite a browser-only case against jsdom stubs; stub only what upstream stubs. Never let a case navigate the Chromium test page (links and form submits are jsdom-only upstream or `preventDefault`ed).
- Touch tests build real `Touch` objects (`new Touch({ identifier, target, clientX, clientY })`); Chromium rejects plain objects in `TouchEventInit`. `test/setup.ts` polyfills `Touch` in jsdom, as upstream's `setupVitest` does.
- Upstream's `await render(...)` resolves after mount effects; ours returns synchronously. When a case acts right after mounting an open popup, `await waitSingleFrame()` first so its initial-focus frame has run.
- A signal write in an animation-frame callback lands before the browser styles that frame; see `requestAfterFrame` in `useTransitionStatus.ts`.
- Importing `vitest/browser` loads its matcher types, whose `toHaveTextContent` lacks `RegExp`; `test/vitest-matchers.d.ts` restores jest-dom's signature.
- Upstream's `toBeVisible` comes from `@mui/internal-test-utils`' chai plugin, not jest-dom: it checks only the element's computed `visibility`, and `not.toBeVisible()` loses the `not` (it asserts `visibility` is not `hidden`). Here jest-dom's stricter matcher is used, so where an upstream visibility assertion fails, translate it to what upstream actually checks (e.g. a positioner with no anchor stays at `opacity: 0`, which jest-dom treats as hidden).
