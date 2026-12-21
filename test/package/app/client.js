// Solid-only: no upstream counterpart (see ../README.md).
//
// Hydrates the server-rendered app in the page's `#root`.
import { createComponent, hydrate } from '@solidjs/web';
import { App } from './App.js';

hydrate(() => createComponent(App, {}), document.getElementById('root'));
