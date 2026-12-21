<!-- Solid-only: no upstream counterpart. -->

# Package check

`pnpm test:package` checks the published package the way an app consumes it. It packs the package (`pnpm pack`, which builds it), installs the tarball into a scratch app with `./app`, and for each way of resolving the package renders the app on the server, hydrates that markup in Chromium and checks:

- the server render logs nothing, and the browser logs no error or warning (hydration-key misses, unclaimed server nodes);
- before hydration, the server markup alone: the `Tabs.Indicator` and `Slider.Thumb` pre-hydration scripts have run, one control carries a field's `name`, the Combobox input shows its value, `Progress` formats with `en-US`;
- after hydration: the runtime locale (`de-DE`) is used, the pre-hydration scripts are gone, and clicks reach the Tabs, Checkbox and Accordion; the form submits what it should.

| Mode | Server | Client | Package build |
| --- | --- | --- | --- |
| `compiled` | plain Node (`node` condition) | Vite without the Solid plugin (`browser` condition) | `dist/server`, `dist/esm` |
| `solid` | `vite build --ssr` with `@solidjs/vite-plugin` | `vite build` with the plugin | `dist/source` (`solid` condition) |
| `solid-dev` | Vite's dev server with the plugin | the same dev server | `dist/source` (`solid` condition) |

Each mode also checks which of the package's builds it took. The app (`app/App.js`) is written with `createComponent`, so the `compiled` mode needs no Solid compiler at all.

```sh
pnpm test:package                           # all modes
node test/package/run.mjs --mode compiled   # one mode
node test/package/run.mjs --keep            # keep the scratch app and print where it is
```

Each mode compiles the server and the client the same way, as an app does. Mixed, they don't hydrate: a server compiled by the dev server with a client from `vite build` misses hydration keys (they are counted from owners, and the two compiles differ, at least by the plugin's HMR refresh pass).
