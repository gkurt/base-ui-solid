// Port of test/regressions/main.tsx
//
// Solid: `react-router` becomes `@solidjs/router` as in test/e2e/main.tsx (`explicitLinks`, with the
// nav links opting in through the `link` attribute, as upstream's `<Link>`). `FixtureRenderer`
// renders the fixture into its own root on `#test-viewer`, as upstream's separate React root: Solid's
// `render` returns the dispose function that plays `root.unmount()`. The previous fixture is
// disposed right before the next one renders, so only one `testcase` element is ever present.
// `docs/src/css/index.css` is replaced by the playground's stylesheet, which the playground demos
// (the docs-demo counterpart, see fixtures.ts) are styled against.
import { For, createSignal, onSettled } from 'solid-js';
import type { Component } from 'solid-js';
import { render } from '@solidjs/web';
import { createRouter } from '@solidjs/router';
import TestViewer from './TestViewer';
import { fixtures } from './fixtures';
import type { Fixture } from './fixtures';
import '../../playground/styles.css';

const viewerRoot = document.getElementById('test-viewer');
let disposeViewerRoot: (() => void) | null = null;

function FixtureRenderer(props: { component: Component<any>; isTailwind: boolean }) {
  onSettled(() => {
    const FixtureComponent = props.component;
    const isTailwind = props.isTailwind;
    let dispose: (() => void) | null = null;
    const renderTimeout = setTimeout(() => {
      disposeViewerRoot?.();
      disposeViewerRoot = null;
      if (viewerRoot != null) {
        dispose = render(
          () => (
            <TestViewer isTailwind={isTailwind}>
              <FixtureComponent />
            </TestViewer>
          ),
          viewerRoot,
        );
        disposeViewerRoot = dispose;
      }
    });

    return () => {
      clearTimeout(renderTimeout);
      setTimeout(() => {
        // Only unmount this fixture's root: the next fixture may already have rendered.
        if (dispose != null && disposeViewerRoot === dispose) {
          dispose();
          disposeViewerRoot = null;
        }
      });
    };
  });

  return null;
}

function computePath(fixture: Fixture) {
  return `/${fixture.suite}/${fixture.name}`;
}

const Router = createRouter({
  explicitLinks: true,
  routes: fixtures.flatMap((fixture) => {
    const path = computePath(fixture);
    const FixtureComponent = fixture.Component;
    if (FixtureComponent === undefined) {
      console.warn('Missing `Component` for ', fixture);
      return [];
    }

    return [
      {
        path,
        component: () => (
          <FixtureRenderer component={FixtureComponent} isTailwind={fixture.isTailwind} />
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
                    {(fixture) => {
                      const path = computePath(fixture);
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
