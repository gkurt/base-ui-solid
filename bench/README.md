# Benchmark: `@base-ui/react` vs this Solid port

Two production-built apps render the same UIs, with the same markup and CSS, on top of
`@base-ui/react@1.10.0` (released 2026-12-18, the same day as the upstream commit this port tracks)
and on top of the port in `../src`. A Playwright runner drives them in Chromium with real (CDP) input.

```sh
cd bench
pnpm install --ignore-workspace
node scripts/build.mjs                     # dist/react, dist/solid
node scripts/sizes.mjs                     # results/sizes.json: per-component bundle sizes, framework excluded
node scripts/run.mjs                       # results/latest.json (~25 min; see flags in the file)
node scripts/summarize.mjs results/latest.json --json results/summary.json
```

## Scenarios

| Scenario | What it is | Interactions measured |
| --- | --- | --- |
| `micro` | 300 instances of one component at a time (plain `<button>`, Button, Checkbox, Switch, Progress, NumberField, Tooltip, Popover, Menu, Select) | mount, unmount, heap per component |
| `table` | Admin table, 300 rows; each row has Checkbox, Tooltip, Switch, Select, NumberField, Progress, Menu | mount, select all / none, toggle a row, data update of every 10th row, open/close Select and Menu, hover a Tooltip, NumberField increment, unmount |
| `combobox` | Combobox with 1,000 unvirtualized items | open, type to filter, clear the filter, ArrowDown, select with Enter, Escape |
| `form` | Settings form: Tabs with 3 panels of 12 sections each (Field, Input, NumberField, RadioGroup, CheckboxGroup, Switch, Slider), a live summary of all values | keystrokes, slider keys, radio change, tab switch (remounts a panel), submit with validation errors |
| `overlays` | Dialog with 40 Switches, Menu with 3 submenus of 12 items, Popover, Accordion of 30 items | open/close of each, submenu open by keyboard, accordion expand/collapse |

React is written the optimized way (memoized rows and sections, stable callbacks); Solid uses a
store and `For`. Both lift state to the top, as an app that shows a summary would.

## Metrics

- **ms**: from the input event reaching `window` (capture phase, before any handler) to the first
  painted frame where the expected DOM state holds (rAF, then a posted message). This is what INP
  measures, without INP's 8ms rounding. It includes waiting for the next frame, so it is quantized
  near 16ms for cheap interactions.
- **cpu**: main-thread task time spent on the interaction until the page is idle again, including
  effects that run after paint (CDP `Performance.getMetrics` TaskDuration delta). Not quantized; the
  better metric for cheap interactions.
- **memory**: JS heap after forced GC, DOM nodes and JS event listeners (CDP), with the ballast
  below subtracted.
- **boot**: script time to evaluate each bundle, and when the harness was ready.

Each (scenario, CPU throttle) pair runs 2 sessions per framework in alternating order, each with 6
iterations of the whole flow; the first iteration of a session is a JIT warm-up, reported only as
"mount (cold, 1st)". Medians are reported. CPU 4x throttling stands in for a mid-range phone.

**Equal heap.** The runner forces GC before each step, so a step's cost depends on how large the
live heap is: on a near-empty heap V8 collects more often during a mount. Both apps therefore hold
the same 20 MB of app-like records (`--ballast 20`, `--ballast 0` to turn it off) while measured,
so a library that retains more (a leak, a larger cache) doesn't get a cheaper mount from it.

**Small interactions at 1x CPU.** Their cpu times can move by up to 4x between runs for both
libraries alike: on Apple Silicon the OS moves short bursts of browser work between performance and
efficiency cores (script and layout time scale together). Compare small interactions by ms and by
the 4x CPU runs; mounts and broad updates are long enough not to be affected.
