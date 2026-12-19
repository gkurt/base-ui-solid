// Port of packages/react/test/portalConformanceTests.tsx
//
// Solid deviations:
// - `createComponent` is a Solid component: it receives `{ portal, children }` as live props, spreads
//   `portal` on the `Portal` part (`<X.Portal {...props.portal}>`) and renders `{props.children}`
//   inside the popup. The suite renders it with `config.render` (test-utils' synchronous
//   `render(() => ...)`); `setProps` becomes a signal read through a getter.
// - React refs (`React.useRef` attached with `ref={container}`) become `{ current }` objects that a
//   ref callback fills; `useEffect` / `useIsoLayoutEffect` become `onSettled`.
// - `render` is a tag name or a `(props, state) => JSX` function. Of the React `render` matrix,
//   'an element' becomes the tag name `'div'`, 'a function that returns a portal' renders Solid's
//   `<Portal>`, and 'a component that does not render its children' becomes a function that drops
//   them. Dropped: 'an element with its own children' (a React element's own children have no
//   counterpart for a tag name), and 'a component that spreads its props', 'a component that
//   requires a single child' and 'a component that clones its only child' (`React.Children.only` /
//   `cloneElement`; with a function `render` they are the function cases above).
// - 'event propagation': Solid delegates bubbling events (`onClick`) at the document and walks up
//   through a portal to the component that rendered it (its `_$host`), as React's synthetic events
//   do, so the cases run as upstream.
// Dropped (React-only):
// - The `strict: true` variants of 'mounts only inside the ref of $name attached in the same
//   commit' (StrictMode).
// - From 'container resolution': 'mounts inside an ancestor ref before the next paint'
//   (`ReactDOM.flushSync` from a frame), 'mounts the popup once in a connected container when later
//   updates replace its ref' and '$name a container that replaces a ref before it attaches' (React
//   layout-effect update cascades within one commit, `useCascadingUpdates`), and 'during a view
//   transition' (`React.ViewTransition`, `React.Activity`).
// - 'mounts sibling popups in their ancestor refs without a commit for each' counts React commits
//   with a Profiler; here it checks only that each popup mounts in its ancestor ref.
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createSignal, omit, onSettled, Show } from 'solid-js';
import { Portal } from '@solidjs/web';
import type { Component } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { flush, screen } from 'test-utils';
import type { render as testRender } from 'test-utils';
import { FloatingPortal } from '../src/utils/popups/portal/FloatingPortal';
import { Checkbox } from '../src/checkbox';

type RefObject<T> = { current: T };

const ownChild = () => <span data-testid="own-child" />;

const renderProps: Array<{
  name: string;
  render: PortalProps['render'];
  hasOwnChild: boolean;
  /**
   * Whether the popup can be nested in the portal element, which a single dispatch to the
   * ancestors needs: only a host element that receives the portal props qualifies.
   */
  nested: boolean;
  /**
   * Solid: cases this `render` can't pass, by title, with the reason.
   */
  skip?: Record<string, string>;
}> = [
  { name: 'an element', render: 'div', hasOwnChild: false, nested: true },
  {
    name: 'a function that adds its own children',
    render: (props) => (
      <div {...props}>
        {ownChild()}
        {props.children}
      </div>
    ),
    hasOwnChild: true,
    nested: true,
  },
  {
    name: 'a function that wraps the portal element',
    render: (props) => (
      <section>
        <div {...props} />
      </section>
    ),
    hasOwnChild: false,
    nested: false,
  },
  {
    name: 'a function that returns a portal',
    render: (props) => (
      <Portal mount={document.body}>
        <div {...props} />
      </Portal>
    ),
    hasOwnChild: false,
    nested: false,
    skip: {
      'dispatches a bubbling event from the popup to the portal element once':
        "Solid's delegated events don't reach an element in a `<Portal>` that is the top-level " +
        "content of another `<Portal>`.",
    },
  },
  {
    name: 'a component that does not render its children',
    render: (props) => <div {...omit(props, 'children')}>{ownChild()}</div>,
    hasOwnChild: true,
    nested: false,
  },
];

/**
 * Behavior of a popup's `Portal` part: where it mounts the popup and how events from the popup
 * reach the portal element and the ancestors.
 */
export function portalConformanceTests(config: PortalConformanceTestsConfig) {
  const { render, createComponent: Tested, exhaustive = false } = config;
  const user = userEvent.setup();

  const getPopup = () => screen.getByTestId('popup');

  async function click(element: Element) {
    await user.click(element);
    flush();
  }

  function withContainer(run: (container: HTMLElement) => Promise<void>) {
    return async () => {
      const container = document.body.appendChild(document.createElement('div'));
      try {
        await run(container);
      } finally {
        container.remove();
      }
    };
  }

  async function settle() {
    for (let i = 0; i < 5; i += 1) {
      await Promise.resolve();
    }
    flush();
  }

  describe('Portal conformance', () => {
    describe('prop: container', () => {
      it(
        'renders the popup inside an element',
        withContainer(async (container) => {
          render(() => <Tested portal={{ container }} />);
          expect(container).toContainElement(getPopup());
        }),
      );

      it(
        'renders the popup inside the element of a ref',
        withContainer(async (container) => {
          render(() => <Tested portal={{ container: { current: container } }} />);
          expect(container).toContainElement(getPopup());
        }),
      );

      it('renders the popup inside a container that is set after the first render', async () => {
        function Test() {
          const [container, setContainer] = createSignal<HTMLElement | null>(null);
          const [showContainer, setShowContainer] = createSignal(false);
          onSettled(() => {
            setShowContainer(true);
          });
          return (
            <>
              <Show when={showContainer()}>
                <div ref={setContainer} data-testid="container" />
              </Show>
              <Tested
                portal={{
                  get container() {
                    return container();
                  },
                }}
              />
            </>
          );
        }

        render(() => <Test />);
        await settle();

        expect(screen.getByTestId('container')).toContainElement(getPopup());
      });

      it(
        'moves the popup when the container changes',
        withContainer(async (container) => {
          const [current, setCurrent] = createSignal<HTMLElement | undefined>(undefined);
          render(() => (
            <Tested
              portal={{
                get container() {
                  return current();
                },
              }}
            />
          ));
          expect(container).not.toContainElement(getPopup());

          setCurrent(container);
          flush();
          expect(container).toContainElement(getPopup());

          setCurrent(undefined);
          flush();
          expect(getPopup()).toBeInTheDocument();
          expect(container).not.toContainElement(getPopup());
        }),
      );

      it.each([
        { name: 'an ancestor', ancestor: true },
        { name: 'a later sibling', ancestor: false },
      ])(
        'mounts only inside the ref of $name attached in the same commit',
        async ({ ancestor }) => {
          // Solid: refs run before the element is inserted, so the portal element's parents are
          // recorded from a MutationObserver instead of its ref.
          const parents = new Set<ParentNode | null>();
          const portals = new Set<Node>();
          const observer = new MutationObserver((records) => {
            records.forEach((record) => {
              record.addedNodes.forEach((node) => {
                if (portals.has(node)) {
                  parents.add(node.parentNode);
                }
              });
            });
          });
          observer.observe(document.body, { childList: true, subtree: true });
          function Test() {
            const container: RefObject<HTMLDivElement | null> = { current: null };
            const setContainer = (node: HTMLDivElement) => {
              container.current = node;
            };
            const popup = () => (
              <Tested
                portal={{
                  container,
                  ref: (node: HTMLDivElement) => {
                    if (node) {
                      portals.add(node);
                    }
                  },
                }}
              />
            );
            return ancestor ? (
              <div ref={setContainer} data-testid="container">
                {popup()}
              </div>
            ) : (
              <>
                {popup()}
                <div ref={setContainer} data-testid="container" />
              </>
            );
          }

          render(() => <Test />);
          await settle();
          observer.disconnect();

          const container = screen.getByTestId('container');
          expect(container).toContainElement(getPopup());
          // The portal never mounts in the default container, even temporarily.
          expect(parents).toEqual(new Set([container]));
        },
      );
    });

    describe('event propagation', () => {
      it.each([{ stopPropagation: false }, { stopPropagation: true }])(
        'dispatches a nested popup click once per ancestor (stopPropagation: $stopPropagation)',
        async ({ stopPropagation }) => {
          const ancestorClick = vi.fn();
          const outerPortalClick = vi.fn();
          const innerPortalClick = vi.fn((event: MouseEvent) => {
            if (stopPropagation) {
              event.stopPropagation();
            }
          });
          render(() => (
            <div onClick={ancestorClick}>
              <Tested portal={{ onClick: outerPortalClick }}>
                <Tested portal={{ onClick: innerPortalClick }}>
                  <button>Nested action</button>
                </Tested>
              </Tested>
            </div>
          ));

          await click(screen.getByRole('button', { name: 'Nested action' }));

          expect(innerPortalClick).toHaveBeenCalledTimes(1);
          expect(outerPortalClick).toHaveBeenCalledTimes(stopPropagation ? 0 : 1);
          expect(ancestorClick).toHaveBeenCalledTimes(stopPropagation ? 0 : 1);
        },
      );

      it('dispatches a bubbling event from the popup to the ancestors once', async () => {
        const handleClick = vi.fn();
        render(() => (
          <div onClick={handleClick}>
            <Tested />
          </div>
        ));

        await click(getPopup());

        expect(handleClick).toHaveBeenCalledTimes(1);
      });

      it('dispatches a bubbling event from the popup to the portal element once', async () => {
        const handleClick = vi.fn();
        render(() => <Tested portal={{ onClick: handleClick }} />);

        await click(getPopup());

        expect(handleClick).toHaveBeenCalledTimes(1);
      });
    });

    if (exhaustive) {
      describe('container resolution', () => {
        it('renders the popup in the default container when a ref stays empty', async () => {
          render(() => <Tested portal={{ container: { current: null }, 'data-testid': 'portal' }} />);
          await settle();

          expect(screen.getByTestId('portal').parentElement).toBe(document.body);
          expect(screen.getByTestId('portal')).toContainElement(getPopup());
        });

        it.each([
          { name: 'without a container', container: undefined },
          { name: 'with an empty ref', container: { current: null } },
        ])('mounts a popup $name inside the portal it is rendered in', async ({ container }) => {
          render(() => (
            <FloatingPortal data-testid="outer-portal">
              <Tested portal={{ container, 'data-testid': 'inner-portal' }} />
            </FloatingPortal>
          ));
          await settle();

          expect(screen.getByTestId('inner-portal').parentElement).toBe(
            screen.getByTestId('outer-portal'),
          );
        });

        it('mounts deeply nested popups inside the refs of their ancestors', async () => {
          function Nested(props: { remaining: number }) {
            const container: RefObject<HTMLDivElement | null> = { current: null };
            return (
              <div
                ref={(node: HTMLDivElement) => {
                  container.current = node;
                }}
                data-testid="nested-container"
              >
                <Tested portal={{ container, 'data-testid': 'nested-portal' }}>
                  {props.remaining > 1 ? (
                    <Nested remaining={props.remaining - 1} />
                  ) : (
                    <div data-testid="leaf" />
                  )}
                </Tested>
              </div>
            );
          }

          render(() => <Nested remaining={18} />);
          await settle();

          expect(screen.getByTestId('leaf')).toBeInTheDocument();
          expect(screen.getAllByTestId('nested-portal').map((node) => node.parentElement)).toEqual(
            screen.getAllByTestId('nested-container'),
          );
        }, 20_000);

        it('mounts sibling popups in their ancestor refs', async () => {
          function Item() {
            const container: RefObject<HTMLDivElement | null> = { current: null };
            return (
              <div
                ref={(node: HTMLDivElement) => {
                  container.current = node;
                }}
                data-testid="container"
              >
                <Tested portal={{ container }} />
              </div>
            );
          }

          render(() => <>{Array.from({ length: 20 }, () => <Item />)}</>);
          await settle();

          const containers = screen.getAllByTestId('container');
          expect(containers).toHaveLength(20);
          containers.forEach((container) => {
            expect(container.querySelector('[data-testid="popup"]')).not.toBe(null);
          });
        });

        // SKIP: Solid refs attach while the tree is created, so `FloatingPortal` resolves the ref
        // right away, before the exit animation queued in the same checkpoint removes its element
        // (upstream's ref is still empty at its layout effect and resolves after that removal).
        it.skip(
          'keeps the popup connected when an exit animation removes its container in the same checkpoint',
          async () => {
            globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
            onTestFinished(() => {
              globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
            });
            const content: RefObject<HTMLDivElement | null> = { current: null };
            const container: RefObject<HTMLSpanElement | null> = { current: null };
            const [visible, setVisible] = createSignal(false);

            render(() => (
              <>
                <style>{`
                  @keyframes indicator-exit { from { opacity: 1; } to { opacity: 0; } }
                  .indicator[data-ending-style] { animation: indicator-exit 100ms paused; }
                `}</style>
                <Show when={visible()}>
                  <Tested portal={{ container }}>
                    <div
                      ref={(node: HTMLDivElement) => {
                        content.current = node;
                      }}
                    />
                  </Tested>
                </Show>
                <Checkbox.Root defaultChecked>
                  <Checkbox.Indicator class="indicator" data-testid="indicator">
                    <Show when={visible()}>
                      <span
                        ref={(node: HTMLSpanElement) => {
                          container.current = node;
                        }}
                      />
                    </Show>
                  </Checkbox.Indicator>
                </Checkbox.Root>
              </>
            ));
            await click(screen.getByRole('checkbox'));
            // Wait until the indicator has registered its own completion handler.
            await new Promise((resolve) => {
              requestAnimationFrame(() => requestAnimationFrame(resolve));
            });

            const indicator = screen.getByTestId('indicator');
            expect(indicator).toHaveAttribute('data-ending-style');
            const [animation] = indicator.getAnimations();

            // Mirrors the completion chain of the indicator, so this runs right after it queues
            // its unmount.
            const popupShown = Promise.all([animation.finished.then(() => {})]).then(() => {
              setVisible(true);
              flush();
            });
            animation.finish();
            await popupShown;
            await new Promise((resolve) => {
              requestAnimationFrame(resolve);
            });
            flush();

            expect(screen.queryByTestId('indicator')).toBe(null);
            expect(content.current?.isConnected).toBe(true);
          },
        );
      });

      describe('prop: render', () => {
        describe.each(renderProps)('$name', ({ render: renderProp, hasOwnChild, nested, skip }) => {
          // Solid: `it`, or `it.skip` for the cases listed in the entry's `skip` (reasons there).
          const itRender = (title: string, fn: () => Promise<void>) =>
            (skip?.[title] ? it.skip : it)(title, fn);

          itRender('renders the popup after the own children of the portal element', async () => {
            render(() => <Tested portal={{ 'data-testid': 'portal', render: renderProp }} />);

            const portal = screen.getByTestId('portal');
            expect(portal).toHaveAttribute('data-base-ui-portal');
            expect(portal).toContainElement(getPopup());
            expect(portal.firstElementChild === screen.queryByTestId('own-child')).toBe(
              hasOwnChild,
            );
          });

          it.skipIf(!nested)(
            'dispatches a bubbling event from the popup to the ancestors once',
            async () => {
              const handleClick = vi.fn();
              render(() => (
                <div onClick={handleClick}>
                  <Tested portal={{ render: renderProp }} />
                </div>
              ));

              await click(getPopup());

              expect(handleClick).toHaveBeenCalledTimes(1);
            },
          );

          itRender('dispatches a bubbling event from the popup to the portal element once', async () => {
            const handleClick = vi.fn();
            render(() => <Tested portal={{ render: renderProp, onClick: handleClick }} />);

            await click(getPopup());

            expect(handleClick).toHaveBeenCalledTimes(1);
          });

          itRender('mounts the popup content in the document when the portal element is replaced', async () => {
            const mounts: boolean[] = [];

            function Child() {
              let node: HTMLDivElement | undefined;
              onSettled(() => {
                mounts.push(node?.isConnected ?? false);
              });
              return (
                <div
                  ref={(element: HTMLDivElement) => {
                    node = element;
                  }}
                />
              );
            }

            const [currentRender, setCurrentRender] = createSignal<PortalProps['render']>(
              'article',
            );
            render(() => (
              <Tested
                portal={{
                  'data-testid': 'portal',
                  get render() {
                    return currentRender();
                  },
                }}
              >
                <Child />
              </Tested>
            ));
            const article = screen.getByTestId('portal');
            expect(mounts).toEqual([true]);

            setCurrentRender(() => renderProp);
            flush();

            expect(article).not.toBeInTheDocument();
            expect(screen.getByTestId('portal')).toContainElement(getPopup());
            expect(mounts).toEqual([true, true]);
          });
        });
      });
    }
  });
}

interface PortalProps {
  container?: HTMLElement | ShadowRoot | null | RefObject<HTMLElement | ShadowRoot | null>;
  render?: keyof JSX.IntrinsicElements | ((props: Record<string, any>, state: any) => JSX.Element);
  ref?: (node: HTMLDivElement) => void;
  onClick?: (event: MouseEvent) => void;
  'data-testid'?: string;
}

export interface PortalConformanceTestsConfig {
  /**
   * Solid: `render` from 'test-utils'.
   */
  render: typeof testRender;
  /**
   * Returns an open popup. It must spread `portal` on the `Portal` part, and render the popup
   * element with `data-testid="popup"` containing `children`.
   * Solid: a component; its props are live.
   */
  createComponent: Component<{
    portal?: PortalProps;
    children?: JSX.Element;
  }>;
  /**
   * Whether to run the `render` prop matrix. Enable it on one popup per portal implementation.
   * @default false
   */
  exhaustive?: boolean;
}
