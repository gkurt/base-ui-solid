<!-- Solid-only: no upstream counterpart. -->

# Server rendering and hydration check

`pnpm test:ssr` renders every playground demo (`playground/demos/*.tsx`) with Solid's server build, hydrates that markup in Chromium, and fails when a demo:

- throws while rendering on the server or while hydrating;
- writes a signal during the server render (Solid's `SERVER_WRITE` diagnostic; every write is listed, not only the first);
- logs any error or warning while hydrating, such as a hydration-key miss (the client created an element the server didn't render) or unclaimed server nodes;
- once settled, has a DOM different from a client-only render of the same demo.

The last check matters because Solid doesn't write attributes while hydrating: it assumes the server's markup is right. A value the hydrating client computes differently from the server stays stale in the DOM until it changes again.

The comparison ignores what differs by design: hydration keys, how generated ids are spelled (`base-ui-1` on the server, `base-ui-cl-0` in a client render), how the server spells styles (`border:0` against `border:0px`), and the `value`/`checked` attributes the server writes for controls, whose live values are compared instead.

```sh
pnpm test:ssr                              # all demos
node test/ssr/run.mjs --filter Combobox    # demos whose file or title contains "Combobox"
node test/ssr/run.mjs --verbose            # also list the demos that pass
```

## How the port renders on the server

See `src/utils/ssr.ts` and `PORTING.md` ("Server rendering and hydration"):

- The direct-binding fast paths (`useRenderElement`'s default element, `utils/directProps.ts`) build elements with `document.createElement`, which neither runs on the server nor claims server markup. On the server and while hydrating, components take the generic path through Solid's `dynamic()`; elements mounted after hydration take the fast path again.
- Parts that register with their parent (Field messages and filled sources, Tabs panels, the Avatar image, NavigationMenu triggers, Drawers in a `Drawer.Provider`) do it with `registerAfterHydration`: not on the server, after hydration on a hydrating client, as upstream's layout effects do.
- A server-only branch keeps the owner tree the same as the client's: hydration keys are counted from owners, so skipping an `onSettled` or a memo on the server shifts every key after it.
