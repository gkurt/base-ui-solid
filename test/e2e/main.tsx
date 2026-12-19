// Port of test/e2e/main.tsx
//
// Solid: `react-router`'s `BrowserRouter`/`Routes`/`Route` become `@solidjs/router`'s
// `createRouter` with one route per fixture, and the root layout (the router's render-prop child)
// holds the devtools nav. `explicitLinks` keeps plain anchors as full page navigations, as under
// `BrowserRouter`, where only `<Link>` navigates client-side; a router link is `<a link href>`.
// `docs/src/css/index.css` is replaced by `./index.css` (no docs site here).
import { For, createSignal, onSettled } from 'solid-js';
import type { Component } from 'solid-js';
import { render } from '@solidjs/web';
import { createRouter } from '@solidjs/router';
import * as DomTestingLibrary from '@testing-library/dom';
import TestViewer from './TestViewer';
import './index.css';

declare global {
  interface Window {
    DomTestingLibrary: typeof DomTestingLibrary;
    elementToString: (element: Node | null | undefined) => string | false;
  }
}

interface Fixture {
  Component: Component<any>;
  name: string;
  path: string;
  suite: string;
}

const globbedFixtures = import.meta.glob<{ default: Component<any> }>(
  './fixtures/**/*.{js,jsx,ts,tsx}',
  {
    eager: true,
  },
);

const fixtures: Fixture[] = [];

for (const path in globbedFixtures) {
  const [suite, name] = path
    .replace('./', '')
    .replace(/\.\w+$/, '')
    .split('/');

  fixtures.push({
    path,
    suite: `e2e-${suite}`,
    name,
    Component: globbedFixtures[path].default,
  });
}

function computePath(fixture: Fixture) {
  return `/${fixture.suite}/${fixture.path.slice(11, -4)}`;
}

const Router = createRouter({
  explicitLinks: true,
  routes: fixtures.flatMap((fixture) => {
    const path = computePath(fixture);
    const FixtureComponent = fixture.Component;
    if (FixtureComponent === undefined) {
      console.warn('Missing `Component` ', fixture);
      return [];
    }

    return [
      {
        path,
        component: () => (
          <TestViewer>
            <FixtureComponent />
          </TestViewer>
        ),
      },
    ];
  }),
});

function App() {
  function computeIsDev() {
    if (window.location.hash === '#dev') {
      return true;
    }
    if (window.location.hash === '#no-dev') {
      return false;
    }
    return process.env.NODE_ENV === 'development';
  }
  const [isDev, setDev] = createSignal(computeIsDev());
  onSettled(() => {
    function handleHashChange() {
      setDev(computeIsDev());
    }
    window.addEventListener('hashchange', handleHashChange);

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  });

  return (
    <Router>
      {(props) => (
        <>
          {props.children}
          <div hidden={!isDev()}>
            <p>
              Devtools can be enabled by appending <code>#dev</code> in the addressbar or disabled
              by appending <code>#no-dev</code>.
            </p>
            <a href="#no-dev">Hide devtools</a>
            <details>
              <summary id="my-test-summary">nav for all tests</summary>
              <nav id="tests">
                <ol>
                  <For each={fixtures}>
                    {(test) => {
                      const path = computePath(test);
                      return (
                        <li>
                          <a link href={path}>
                            {path}
                          </a>
                        </li>
                      );
                    }}
                  </For>
                </ol>
              </nav>
            </details>
          </div>
        </>
      )}
    </Router>
  );
}

const container = document.getElementById('react-root');

if (container != null) {
  render(() => <App />, container);
}

window.DomTestingLibrary = DomTestingLibrary;
window.elementToString = function elementToString(element) {
  if (
    element != null &&
    (element.nodeType === element.ELEMENT_NODE || element.nodeType === element.DOCUMENT_NODE)
  ) {
    return window.DomTestingLibrary.prettyDOM(element as Element, undefined, {
      highlight: true,
      maxDepth: 1,
    });
  }
  return String(element);
};
