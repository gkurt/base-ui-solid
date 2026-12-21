// Solid-only: no upstream counterpart (see ../README.md).
//
// Renders the app on the server and returns its HTML and Solid's hydration script.
import { createComponent, generateHydrationScript, renderToString } from '@solidjs/web';
import { App } from './App.js';

export function render() {
  const warnings = [];
  const warn = console.warn;
  const error = console.error;
  console.warn = (...parts) => warnings.push(parts.map(String).join(' '));
  console.error = (...parts) => warnings.push(parts.map(String).join(' '));
  try {
    const html = renderToString(() => createComponent(App, {}));
    return { html, hydrationScript: generateHydrationScript(), warnings };
  } finally {
    console.warn = warn;
    console.error = error;
  }
}
