// Port of packages/react/src/menu/root/MenuRoot.detached-triggers.test.tsx
// `detachedTriggersConformanceTests` runs from test/detachedTriggersConformanceTests.tsx (see its
// header for the Solid deviations).
//
// Solid: `setProps` becomes signals, `act(fn)` becomes `fn(); flush()`, `{cond && <X />}` becomes
// `<Show>`. Payload render functions read `state.payload` where it renders. The popup `render`
// functions that upstream re-runs on every render record `state.instant` from a render effect
// instead (a Solid render function runs once).
//
// Title deviation: `controlled open and triggerId fed from the change details, while
// StoreInspector serializes the store` keeps upstream's title, but does not render
// `<StoreInspector handle={handle} />`: `StoreInspector` is a React dev tool that is not ported.
// The open/close flow it wraps is kept unchanged.
//
// Dropped: none.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createRenderEffect, createSignal, For, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { Popover } from '../../popover';
import { usePopoverRootContext } from '../../popover/root/PopoverRootContext';
import { useMenuRootContext } from './MenuRootContext';
import type { MenuStore } from '../store/MenuStore';
import { detachedTriggersConformanceTests } from '../../../test/detachedTriggersConformanceTests';
import { wait } from '../../../test/wait';
import { isJSDOM } from '../../base-utils/testUtils';

type MenuHandle = ReturnType<typeof Menu.createHandle>;

describe('<MenuRoot />', () => {
  const user = userEvent.setup();
  async function click(element: Element) {
    await user.click(element);
    flush();
  }
  async function keyboard(keys: string) {
    await user.keyboard(keys);
    flush();
  }
  function act(fn: () => void) {
    fn();
    flush();
  }

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  detachedTriggersConformanceTests({
    createHandle: Menu.createHandle,
    Root: Menu.Root,
    Trigger: Menu.Trigger,
    Portal: Menu.Portal,
    Positioner: Menu.Positioner,
    Popup: Menu.Popup,
    Viewport: Menu.Viewport,
    openInteractions: ['click'],
    ariaExpanded: true,
    throwOnMissingTrigger: true,
  });

  describe.skipIf(isJSDOM)('multiple detached triggers', () => {
    type NumberPayload = { payload: number | undefined };

    /**
     * Mirrors the Popover detached-trigger hover fixture: two detached hover
     * triggers with a real position transition on the positioner and a real exit
     * transition on the popup, handed off from trigger 1 to trigger 2 so
     * `instantType` is `trigger-change`.
     */
    async function renderHoverDetachedTriggers({
      settleTriggerChange = true,
    }: {
      /**
       * Set to `false` to return while the positioner is still animating to the
       * new trigger, so the delayed `trigger-change` restoration is still pending.
       */
      settleTriggerChange?: boolean;
    } = {}) {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const testMenu = Menu.createHandle<number>();
      const instantsWhileEnding: (string | undefined)[] = [];

      const utils = render(() => (
        <div style={{ position: 'relative', width: '400px', height: '200px' }}>
          <style>
            {`
              .positioner {
                transition:
                  top 120ms linear,
                  left 120ms linear,
                  transform 120ms linear;
              }

              .popup {
                opacity: 1;
                transition: opacity 250ms linear;
              }

              .popup[data-ending-style] {
                opacity: 0;
              }

              .positioner[data-instant],
              .popup[data-instant] {
                transition: none;
              }
            `}
          </style>

          <Menu.Trigger
            handle={testMenu}
            payload={1}
            openOnHover
            delay={0}
            style={{ position: 'absolute', top: '20px', left: '20px' }}
          >
            Trigger 1
          </Menu.Trigger>
          <Menu.Trigger
            handle={testMenu}
            payload={2}
            openOnHover
            delay={0}
            style={{ position: 'absolute', top: '20px', left: '220px' }}
          >
            Trigger 2
          </Menu.Trigger>

          <Menu.Root handle={testMenu}>
            {(state: NumberPayload) => (
              <Menu.Portal>
                <Menu.Positioner data-testid="positioner" class="positioner">
                  <Menu.Popup
                    data-testid="popup"
                    class="popup"
                    render={(props: any, popupState: Menu.Popup.State) => {
                      // Upstream records on every render; a Solid render function runs once.
                      createRenderEffect(
                        () => [popupState.transitionStatus, popupState.instant] as const,
                        ([transitionStatus, instant]) => {
                          if (transitionStatus === 'ending') {
                            instantsWhileEnding.push(instant);
                          }
                        },
                      );
                      return <div {...props} />;
                    }}
                  >
                    <Menu.Item data-testid="content">{state.payload}</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            )}
          </Menu.Root>
        </div>
      ));

      const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      await user.hover(trigger1);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('1');
      });

      await user.hover(trigger2);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('2');
      });

      if (settleTriggerChange) {
        await waitFor(() => {
          expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'trigger-change');
        });
      }

      // The handoff itself legitimately renders `trigger-change` while closing
      // the previous trigger's popup. Only the close that follows matters.
      instantsWhileEnding.length = 0;

      return {
        ...utils,
        user,
        trigger1,
        trigger2,
        instantsWhileEnding,
        popup: screen.getByTestId('popup'),
      };
    }

    it('does not apply the trigger-change instant to a hover close after switching triggers', async () => {
      const { trigger2, popup, instantsWhileEnding } = await renderHoverDetachedTriggers();

      await user.unhover(trigger2);
      await waitFor(() => {
        expect(popup).toHaveAttribute('data-ending-style');
      });

      expect(instantsWhileEnding).not.toContain('trigger-change');
    });

    it('does not restore the trigger-change instant when a controlled close commits late', async () => {
      // A controlled consumer can accept the close but commit `open={false}`
      // later. That commit goes straight through the prop without passing back
      // through `setOpen`, so a `trigger-change` restored in the meantime would
      // never be cleared and would collapse the exit transition.
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const instantsWhileEnding: (string | undefined)[] = [];
      // Renders between the close request and its late commit. The restoration
      // has to land in this window, or the test isn't exercising the race.
      const instantsWhileClosePending: (string | undefined)[] = [];
      const openedTriggerIds: (string | undefined)[] = [];
      let closeRequested = false;
      const switchDuration = 200;
      const commitDelay = 400;

      function Test() {
        const [open, setOpen] = createSignal(false);
        const [activeTrigger, setActiveTrigger] = createSignal<string | null>(null);

        return (
          <div style={{ position: 'relative', width: '400px', height: '200px' }}>
            <style>
              {`
                .positioner {
                  transition:
                    top ${switchDuration}ms linear,
                    left ${switchDuration}ms linear,
                    transform ${switchDuration}ms linear;
                }

                .popup {
                  opacity: 1;
                  transition: opacity 250ms linear;
                }

                .popup[data-ending-style] {
                  opacity: 0;
                }

                .positioner[data-instant],
                .popup[data-instant] {
                  transition: none;
                }
              `}
            </style>

            <Menu.Root
              open={open()}
              triggerId={activeTrigger()}
              onOpenChange={(nextOpen, details) => {
                if (nextOpen) {
                  openedTriggerIds.push(details.trigger?.id);
                  setActiveTrigger(details.trigger?.id ?? null);
                  setOpen(true);
                  return;
                }

                closeRequested = true;
                setTimeout(() => {
                  setOpen(false);
                  flush();
                }, commitDelay);
              }}
            >
              <Menu.Trigger
                id="trigger-1"
                openOnHover
                delay={0}
                style={{ position: 'absolute', top: '20px', left: '20px' }}
              >
                Trigger 1
              </Menu.Trigger>
              <Menu.Trigger
                id="trigger-2"
                openOnHover
                delay={0}
                style={{ position: 'absolute', top: '20px', left: '220px' }}
              >
                Trigger 2
              </Menu.Trigger>

              <Menu.Portal>
                <Menu.Positioner data-testid="positioner" class="positioner">
                  <Menu.Popup
                    data-testid="popup"
                    class="popup"
                    render={(props: any, state: Menu.Popup.State) => {
                      // Upstream records on every render; a Solid render function runs once.
                      createRenderEffect(
                        () => [state.transitionStatus, state.instant] as const,
                        ([transitionStatus, instant]) => {
                          if (transitionStatus === 'ending') {
                            instantsWhileEnding.push(instant);
                          } else if (closeRequested) {
                            instantsWhileClosePending.push(instant);
                          }
                        },
                      );
                      return <div {...props} />;
                    }}
                  >
                    <Menu.Item>Item</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </div>
        );
      }

      render(() => <Test />);

      const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      await user.hover(trigger1);
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });

      // Let the first open settle so moving to trigger 2 is a real switch.
      await wait(100);

      await user.hover(trigger2);
      // Request the close while the switch is still animating.
      await user.unhover(trigger2);

      await waitFor(
        () => {
          expect(instantsWhileEnding.length).toBeGreaterThan(0);
        },
        { timeout: 2000 },
      );

      expect(openedTriggerIds).toEqual(['trigger-1', 'trigger-2']);
      expect(instantsWhileClosePending).toContain('trigger-change');
      expect(instantsWhileEnding).not.toContain('trigger-change');
    });

    it('does not restore the trigger-change instant after a hover close has started', async () => {
      const { trigger2, popup } = await renderHoverDetachedTriggers({
        settleTriggerChange: false,
      });

      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner.getAnimations().length).toBeGreaterThan(0);
      });
      const switchAnimations = positioner.getAnimations();

      await user.unhover(trigger2);
      await waitFor(() => {
        expect(popup).toHaveAttribute('data-ending-style');
      });

      await Promise.all(switchAnimations.map((animation) => animation.finished));
      flush();

      // Still mid-exit: the stale callback must not have marked it instant and
      // collapsed the transition.
      expect(screen.getByTestId('popup')).toBe(popup);
      expect(popup).toHaveAttribute('data-ending-style');
      expect(popup).not.toHaveAttribute('data-instant');
    });
  });

  describe.skipIf(isJSDOM)('nested menus', () => {
    describe.each([{ mode: 'contained' as const }, { mode: 'detached' as const }])(
      'with $mode triggers',
      ({ mode }) => {
        /**
         * Renders two triggers for one menu: as Root children (`contained`) or outside the Root,
         * connected with a handle (`detached`).
         */
        function TwoTriggerMenu(props: { children: JSX.Element }) {
          const handle = Menu.createHandle();

          if (mode === 'contained') {
            return (
              <Menu.Root>
                <Menu.Trigger>Trigger 1</Menu.Trigger>
                <Menu.Trigger>Trigger 2</Menu.Trigger>
                {props.children}
              </Menu.Root>
            );
          }

          return (
            <>
              <Menu.Trigger handle={handle}>Trigger 1</Menu.Trigger>
              <Menu.Trigger handle={handle}>Trigger 2</Menu.Trigger>
              <Menu.Root handle={handle}>{props.children}</Menu.Root>
            </>
          );
        }

        it('supports keyboard navigation regardless of which trigger opened the menu', async () => {
          render(() => (
            <TwoTriggerMenu>
              <Menu.Portal>
                <Menu.Positioner data-testid="menu">
                  <Menu.Popup>
                    <Menu.Item>Standalone</Menu.Item>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger data-testid="submenu-trigger">More</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner data-testid="submenu">
                          <Menu.Popup>
                            <Menu.Item data-testid="submenu-item">Nested</Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </TwoTriggerMenu>
          ));

          const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
          const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

          await click(trigger1);
          await screen.findByTestId('menu');
          // The menu focuses itself a frame after opening; keys sent earlier go to the trigger.
          await waitFor(() => {
            expect(screen.getByRole('menu')).toHaveFocus();
          });

          await keyboard('[ArrowDown]');
          await keyboard('[ArrowDown]');

          const submenuTrigger = await screen.findByTestId('submenu-trigger');
          await waitFor(() => {
            expect(submenuTrigger).toHaveFocus();
          });

          await keyboard('[ArrowRight]');

          const submenuItem = await screen.findByTestId('submenu-item');
          await waitFor(() => {
            expect(submenuItem).toHaveFocus();
          });

          await keyboard('[ArrowLeft]');
          await waitFor(() => {
            expect(screen.queryByTestId('submenu')).toBe(null);
          });
          expect(submenuTrigger).toHaveFocus();

          await keyboard('[Escape]');
          await waitFor(() => {
            expect(screen.queryByTestId('menu')).toBe(null);
          });

          await click(trigger2);
          await screen.findByTestId('menu');
        });

        it('opens a submenu on click when hover is disabled', async () => {
          render(() => (
            <TwoTriggerMenu>
              <Menu.Portal>
                <Menu.Positioner data-testid="menu">
                  <Menu.Popup>
                    <Menu.Item>Standalone</Menu.Item>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger data-testid="submenu-trigger" openOnHover={false}>
                        More
                      </Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner data-testid="submenu">
                          <Menu.Popup>
                            <Menu.Item data-testid="submenu-item">Nested</Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </TwoTriggerMenu>
          ));

          const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
          const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

          await click(trigger1);
          await screen.findByTestId('menu');
          expect(screen.queryByTestId('submenu')).toBe(null);

          const submenuTrigger = screen.getByTestId('submenu-trigger');
          await click(submenuTrigger);

          const submenuItem = await screen.findByTestId('submenu-item');
          expect(submenuItem.textContent).toBe('Nested');

          await click(submenuItem);
          await waitFor(() => {
            expect(screen.queryByTestId('menu')).toBe(null);
          });

          await click(trigger2);
          await screen.findByTestId('menu');
          expect(screen.queryByTestId('submenu')).toBe(null);
        });

        it('closes every level when clicking outside the deepest submenu', async () => {
          render(() => (
            <div>
              <TwoTriggerMenu>
                <Menu.Portal>
                  <Menu.Positioner data-testid="level-1">
                    <Menu.Popup>
                      <Menu.Item>Item 1</Menu.Item>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger data-testid="submenu-trigger-1">
                          Level 2
                        </Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner data-testid="level-2">
                            <Menu.Popup>
                              <Menu.Item>Item 2</Menu.Item>
                              <Menu.SubmenuRoot>
                                <Menu.SubmenuTrigger data-testid="submenu-trigger-2">
                                  Level 3
                                </Menu.SubmenuTrigger>
                                <Menu.Portal>
                                  <Menu.Positioner data-testid="level-3">
                                    <Menu.Popup>
                                      <Menu.Item>Deep Item</Menu.Item>
                                    </Menu.Popup>
                                  </Menu.Positioner>
                                </Menu.Portal>
                              </Menu.SubmenuRoot>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.SubmenuRoot>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </TwoTriggerMenu>
              <button data-testid="outside">Outside</button>
            </div>
          ));

          const trigger = screen.getByRole('button', { name: 'Trigger 1' });
          await click(trigger);
          await screen.findByTestId('level-1');
          // The menu focuses itself a frame after opening; keys sent earlier go to the trigger.
          await waitFor(() => {
            expect(screen.getByRole('menu')).toHaveFocus();
          });

          await keyboard('[ArrowDown]');
          await keyboard('[ArrowDown]');

          const submenuTrigger1 = await screen.findByTestId('submenu-trigger-1');
          await waitFor(() => {
            expect(submenuTrigger1).toHaveFocus();
          });

          await keyboard('[ArrowRight]');
          await screen.findByTestId('level-2');
          await waitFor(() => {
            expect(screen.getByRole('menuitem', { name: 'Item 2' })).toHaveFocus();
          });

          await keyboard('[ArrowDown]');
          const submenuTrigger2 = await screen.findByTestId('submenu-trigger-2');
          await waitFor(() => {
            expect(submenuTrigger2).toHaveFocus();
          });

          await keyboard('[ArrowRight]');
          await screen.findByTestId('level-3');

          await click(screen.getByTestId('outside'));
          await waitFor(() => {
            expect(screen.queryByTestId('level-1')).toBe(null);
          });
          expect(screen.queryByTestId('level-2')).toBe(null);
          expect(screen.queryByTestId('level-3')).toBe(null);
        });

        it('selects nested items with click, drag, release', async () => {
          const clickSpy = vi.fn();
          render(() => (
            <TwoTriggerMenu>
              <Menu.Portal>
                <Menu.Positioner data-testid="menu">
                  <Menu.Popup>
                    <Menu.Item>Item 1</Menu.Item>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger data-testid="submenu-trigger">More</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner data-testid="submenu">
                          <Menu.Popup>
                            <Menu.Item data-testid="submenu-item" onClick={clickSpy}>
                              Nested Action
                            </Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </TwoTriggerMenu>
          ));

          const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
          fireEvent.mouseDown(trigger1);

          await screen.findByTestId('menu');

          const submenuTrigger = await screen.findByTestId('submenu-trigger');
          await user.hover(submenuTrigger);
          await screen.findByTestId('submenu');

          // Wait 200ms to enable mouseup on menu items
          await wait(200);

          const submenuItem = await screen.findByTestId('submenu-item');
          fireEvent.mouseUp(submenuItem);

          await waitFor(() => {
            expect(screen.queryByTestId('menu')).toBe(null);
          });
          expect(clickSpy.mock.calls.length).toBe(1);

          const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });
          await click(trigger2);
          await screen.findByTestId('menu');
        });
      },
    );
  });

  describe('controlled open and triggerId fed from the change details, while StoreInspector serializes the store', () => {
    function App(props: { handle: ReturnType<typeof Menu.createHandle<string>> }) {
      const [open, setOpen] = createSignal(false);
      const [triggerId, setTriggerId] = createSignal<string | null>(null);
      const handle = untrack(() => props.handle);

      return (
        <>
          <Menu.Root
            handle={handle}
            open={open()}
            triggerId={triggerId()}
            onOpenChange={(nextOpen, eventDetails) => {
              setOpen(nextOpen);
              setTriggerId(eventDetails.trigger?.id ?? null);
            }}
          >
            {(state: { payload: string | undefined }) => (
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup data-testid="popup">
                    <Menu.Item>{state.payload}</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            )}
          </Menu.Root>
          <Menu.Trigger handle={handle} payload="Library">
            Library
          </Menu.Trigger>
          <Menu.Trigger handle={handle} payload="Playback" id="second-trigger">
            Playback
          </Menu.Trigger>
          <Menu.Trigger handle={handle} payload="Sharing">
            Sharing
          </Menu.Trigger>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setTriggerId('second-trigger');
            }}
          >
            Open externally
          </button>
          <button type="button" onClick={() => handle.open('second-trigger')}>
            Open via handle
          </button>
        </>
      );
    }

    async function expectOpenWith(item: string) {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByRole('menuitem')).toHaveTextContent(item);
      });
    }

    async function expectClosed() {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
    }

    it('opens from each trigger, an item, and both external buttons', async () => {
      const handle = Menu.createHandle<string>();
      render(() => <App handle={handle} />);

      for (const name of ['Library', 'Playback', 'Sharing']) {
        const trigger = screen.getByRole('button', { name });
        // eslint-disable-next-line no-await-in-loop
        await click(trigger);
        // eslint-disable-next-line no-await-in-loop
        await expectOpenWith(name);
        expect(trigger).toHaveAttribute('aria-expanded', 'true');

        // eslint-disable-next-line no-await-in-loop
        await click(screen.getByRole('menuitem'));
        // eslint-disable-next-line no-await-in-loop
        await expectClosed();
      }

      await click(screen.getByRole('button', { name: 'Library' }));
      await expectOpenWith('Library');
      await click(screen.getByRole('button', { name: 'Sharing' }));
      await expectOpenWith('Sharing');
      await click(screen.getByRole('button', { name: 'Sharing' }));
      await expectClosed();

      await click(screen.getByRole('button', { name: 'Open externally' }));
      await expectOpenWith('Playback');
      await keyboard('[Escape]');
      await expectClosed();

      await click(screen.getByRole('button', { name: 'Open via handle' }));
      await expectOpenWith('Playback');
      await click(screen.getByRole('menuitem'));
      await expectClosed();
    });
  });

  describe('prop: disabled', () => {
    it('reads its own root, not an enclosing Menu.Root', () => {
      const handle = Menu.createHandle();
      const [outerDisabled, setOuterDisabled] = createSignal(true);

      render(() => (
        <>
          <Menu.Root disabled={outerDisabled()}>
            <Menu.Trigger>Outer</Menu.Trigger>
            <Menu.Trigger handle={handle}>Detached</Menu.Trigger>
          </Menu.Root>
          <Menu.Root handle={handle} disabled={!outerDisabled()} />
        </>
      ));
      expect(screen.getByRole('button', { name: 'Outer' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Detached' })).not.toBeDisabled();

      setOuterDisabled(false);
      flush();
      expect(screen.getByRole('button', { name: 'Outer' })).not.toBeDisabled();
      expect(screen.getByRole('button', { name: 'Detached' })).toBeDisabled();
    });
  });

  describe('triggers in different popovers', () => {
    function renderMenuAcrossPopovers() {
      const handle = Menu.createHandle();
      render(() => (
        <>
          <Popover.Root defaultOpen>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popover-1">
                  <Menu.Trigger handle={handle} id="menu-trigger-1">
                    Menu 1
                  </Menu.Trigger>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Popover.Root defaultOpen>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popover-2">
                  <Menu.Trigger handle={handle} id="menu-trigger-2">
                    Menu 2
                  </Menu.Trigger>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Menu.Root handle={handle}>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup data-testid="menu">
                  <Menu.Item>Item</Menu.Item>
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger delay={0}>More</Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner>
                        <Menu.Popup data-testid="submenu">
                          <Menu.Item>Nested item</Menu.Item>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.SubmenuRoot>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </>
      ));
      return { handle };
    }

    function switchToSecondTrigger(handle: MenuHandle) {
      act(() => handle.open('menu-trigger-1'));
      expect(screen.getByRole('button', { name: 'Menu 1' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      act(() => handle.open('menu-trigger-2'));
      expect(screen.getByRole('button', { name: 'Menu 2' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    }

    it('places the menu under the node of the popover that holds its active trigger', () => {
      const handle = Menu.createHandle();
      const popoverNodeIds: Record<string, string | undefined> = {};
      let menuStore: MenuStore<unknown> | undefined;
      function CapturePopoverNodeId(props: { name: string }) {
        popoverNodeIds[untrack(() => props.name)] = usePopoverRootContext().select(
          'popupNodeId',
        ) as string | undefined;
        return null;
      }
      function CaptureMenuStore() {
        menuStore = useMenuRootContext().store as MenuStore<unknown>;
        return null;
      }
      render(() => (
        <>
          <For each={['first', 'second']}>
            {(name) => (
              <Popover.Root defaultOpen>
                <CapturePopoverNodeId name={name} />
                <Popover.Portal>
                  <Popover.Positioner>
                    <Popover.Popup>
                      <Menu.Trigger handle={handle} id={`menu-trigger-${name}`}>
                        {name}
                      </Menu.Trigger>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            )}
          </For>
          <Menu.Root handle={handle}>
            <CaptureMenuStore />
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Item>Item</Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </>
      ));
      expect(menuStore!.select('popupParentNodeId')).toBe(null);

      act(() => handle.open('menu-trigger-first'));
      expect(menuStore!.select('popupParentNodeId')).toBe(popoverNodeIds.first);

      act(() => handle.open('menu-trigger-second'));
      expect(menuStore!.select('popupParentNodeId')).toBe(popoverNodeIds.second);
      const tree = menuStore!.select('popupTree');
      expect(tree.getNode(menuStore!.select('popupNodeId'))?.parentId).toBe(
        popoverNodeIds.second,
      );
    });

    it('closes the whole menu from a submenu item after the menu moved to another popover', async () => {
      const { handle } = renderMenuAcrossPopovers();
      switchToSecondTrigger(handle);

      act(() => screen.getByRole('menuitem', { name: 'More' }).focus());
      await keyboard('{ArrowRight}');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Nested item' })).toHaveFocus();
      });

      await keyboard('{Enter}');

      await waitFor(() => {
        expect(screen.queryByTestId('menu')).toBe(null);
      });
    });
  });

});
