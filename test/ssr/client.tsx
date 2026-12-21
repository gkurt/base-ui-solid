// Solid-only: no upstream counterpart (see ./README.md).
//
// Mounts one playground demo, chosen by the query string: `mode=hydrate` hydrates the markup the
// server rendered into `#root`, `mode=client` renders the demo into an empty `#root`.
import { createComponent } from 'solid-js';
import { hydrate, render, type JSX } from '@solidjs/web';
import '../../playground/styles.css';

type Demo = { title: string; render: () => JSX.Element };

const modules = import.meta.glob<{ default: Demo[] }>('../../playground/demos/*.tsx', {
  eager: true,
});

const query = new URLSearchParams(window.location.search);
const demos = modules[`../../playground/demos/${query.get('demo')}`]?.default;
const demo = demos?.[Number(query.get('index'))];
const root = document.getElementById('root')!;

declare global {
  interface Window {
    ssrCheck: { mounted: boolean; error?: string };
  }
}

window.ssrCheck = { mounted: false };
try {
  if (!demo) {
    throw new Error(`No demo ${query.get('demo')}#${query.get('index')}`);
  }
  const app = () => createComponent(demo.render, {});
  if (query.get('mode') === 'hydrate') {
    hydrate(app, root);
  } else {
    render(app, root);
  }
  window.ssrCheck.mounted = true;
} catch (error) {
  window.ssrCheck.error = String((error as Error)?.stack ?? error);
}
