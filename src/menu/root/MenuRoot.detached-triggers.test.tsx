// Port of packages/react/src/menu/root/MenuRoot.detached-triggers.test.tsx
// Port of packages/react/test/detachedTriggersConformanceTests.tsx (the cases that apply to Menu:
// `openInteractions: ['click']`, `ariaExpanded: true`, `throwOnMissingTrigger: true`, with a
// Positioner and a Viewport, and without a Close part), inlined under
// `detached triggers conformance`.
//
// Solid: `setProps` becomes signals, `act(fn)` becomes `fn(); flush()`, `{cond && <X />}` becomes
// `<Show>`. Payload render functions read `state.payload` where it renders. The conformance
// suite's `multiple triggers` and the `nested menus` cases are `skipIf(isJSDOM)` upstream only for
// the Positioner alignment checks and real focus timing; they run here without the alignment
// checks.
//
// Dropped:
// - The `multiple detached triggers` hover cases with real CSS transitions (`trigger-change`
//   instant while ending): browser-only (`skipIf(isJSDOM)`, need `getAnimations()` and layout).
// - conformance `keeps focus in the popup when a controlled triggerId moves it` (skipped upstream
//   for Menu, which has no Close part), `drops a hover open pending when the root mounts` (skipped
//   upstream: Menu's conformance config has no hover), `does not leave an inline scale style on the
//   popup after switching triggers` (needs real animations), and the `reparenting` cases
//   (browser-only upstream).
// - conformance `resolves a trigger still registered to the previous root during a transient
//   overlap`: React-only, relies on a `useLayoutEffect` running in the same React commit before the
//   trigger migrated between root stores.
// - The `StoreInspector` part of `controlled open and triggerId fed from the change details`:
//   `StoreInspector` is a React dev tool that is not ported. The open/close flow is kept.
// - `selects nested items with click, drag, release`: relies on real pointer timing between the
//   press and the release over a submenu item (`ignoreActWarnings` + `wait(200)` in a browser).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { flush, render, screen, waitFor } from 'test-utils';
import { REASONS } from '../../internals/reasons';
import { Menu } from '..';
import { Popover } from '../../popover';
import { usePopoverRootContext } from '../../popover/root/PopoverRootContext';
import { useMenuRootContext } from './MenuRootContext';
import type { MenuStore } from '../store/MenuStore';
import { detachedTriggersConformanceTests } from '../../../test/detachedTriggersConformanceTests';

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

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

  describe('detached triggers conformance', () => {
    interface FixtureProps {
      mode: 'contained' | 'detached';
      handle?: MenuHandle | undefined;
      triggerCount?: number;
      rootProps?: Record<string, any>;
      rootMounted?: boolean;
      rootFirst?: boolean;
      positionerProps?: Record<string, any>;
    }

    function Triggers(props: { handle: MenuHandle | undefined; triggerCount: number }) {
      return (
        <For each={Array.from({ length: props.triggerCount }, (_, index) => index + 1)}>
          {(number) => (
            <Menu.Trigger
              handle={props.handle}
              id={`trigger-${number}`}
              data-testid={`trigger-${number}`}
              payload={number}
            >
              {`Trigger ${number}`}
            </Menu.Trigger>
          )}
        </For>
      );
    }

    function Fixture(props: FixtureProps) {
      // The mode never changes for a rendered fixture.
      const detached = untrack(() => props.mode) === 'detached';
      const handle = () => (detached ? props.handle : undefined);

      const triggers = () => <Triggers handle={handle()} triggerCount={props.triggerCount ?? 2} />;

      const root = () => (
        <Show when={props.rootMounted ?? true}>
          <Menu.Root handle={handle()} {...props.rootProps}>
            {(state: { payload: unknown }) => (
              <>
                <Show when={!detached}>{triggers()}</Show>
                <span data-testid="root-payload">
                  {state.payload === undefined ? 'No payload' : String(state.payload)}
                </span>
                <Menu.Portal>
                  <Menu.Positioner data-testid="positioner" {...props.positionerProps}>
                    <Menu.Popup data-testid="popup">
                      <span data-testid="content">{String(state.payload)}</span>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </>
            )}
          </Menu.Root>
        </Show>
      );

      if (!detached) {
        return root();
      }

      return untrack(() => props.rootFirst) ? (
        <>
          {root()}
          {triggers()}
        </>
      ) : (
        <>
          {triggers()}
          {root()}
        </>
      );
    }

    const FIXTURE_KEYS: (keyof FixtureProps)[] = [
      'mode',
      'handle',
      'triggerCount',
      'rootProps',
      'rootMounted',
      'rootFirst',
      'positionerProps',
    ];

    function liveFixtureProps(props: () => FixtureProps) {
      const liveProps = {} as FixtureProps;
      for (const key of FIXTURE_KEYS) {
        Object.defineProperty(liveProps, key, { enumerable: true, get: () => props()[key] });
      }
      return liveProps;
    }

    function renderFixture(initialProps: FixtureProps) {
      const [props, setPropsSignal] = createSignal<FixtureProps>(initialProps);
      const result = render(() => <Fixture {...liveFixtureProps(props)} />);
      return {
        ...result,
        setProps(partial: Partial<FixtureProps>) {
          setPropsSignal((previous) => ({ ...previous, ...partial }));
          flush();
        },
      };
    }

    function getTrigger(number: number) {
      return screen.getByTestId(`trigger-${number}`);
    }

    async function openWith(trigger: HTMLElement) {
      await click(trigger);
    }

    // Menu has no Close part: the conformance suite closes it with Escape.
    async function closeWith() {
      await keyboard('{Escape}');
    }

    async function waitForPopupOpen() {
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toBeVisible();
      });
    }

    async function waitForPopupClosed() {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
    }

    async function waitForContent(text: string) {
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe(text);
      });
    }

    /**
     * Asserts that only the trigger with the given number is marked as the popup's active trigger
     * (or that none is, when `activeNumber` is `null`).
     */
    function expectActiveTrigger(activeNumber: number | null, triggerCount = 2) {
      const popupId = activeNumber === null ? null : screen.getByTestId('popup').id;

      for (let number = 1; number <= triggerCount; number += 1) {
        const trigger = getTrigger(number);
        const active = number === activeNumber;

        if (active) {
          expect(trigger).toHaveAttribute('data-popup-open');
        } else {
          expect(trigger).not.toHaveAttribute('data-popup-open');
        }

        expect(trigger).toHaveAttribute('aria-expanded', String(active));
        if (active) {
          expect(popupId).not.toBe('');
          expect(trigger).toHaveAttribute('aria-controls', popupId);
        } else if (popupId !== null) {
          expect(trigger).not.toHaveAttribute('aria-controls');
        }
      }
    }

    function countWarnings(consoleWarn: { mock: { calls: unknown[][] } }, text: string) {
      return consoleWarn.mock.calls.filter(
        ([message]) => typeof message === 'string' && message.includes(text),
      ).length;
    }

    describe.each([{ mode: 'contained' as const }, { mode: 'detached' as const }])(
      '$mode triggers',
      ({ mode }) => {
        // In `contained` mode the handle is never passed to the parts.
        const getHandle = () => (mode === 'detached' ? Menu.createHandle() : undefined);

        describe('multiple triggers', () => {
          it('opens with any trigger on click and marks only that trigger as active', async () => {
            renderFixture({ mode, handle: getHandle(), triggerCount: 3 });

            expect(screen.queryByTestId('popup')).toBe(null);
            expectActiveTrigger(null, 3);

            for (const number of [1, 2, 3]) {
              const trigger = getTrigger(number);

              // eslint-disable-next-line no-await-in-loop
              await openWith(trigger);
              // eslint-disable-next-line no-await-in-loop
              await waitForPopupOpen();
              expectActiveTrigger(number, 3);

              // eslint-disable-next-line no-await-in-loop
              await closeWith();
              // eslint-disable-next-line no-await-in-loop
              await waitForPopupClosed();
              expectActiveTrigger(null, 3);
            }
          });

          it('sets the payload of the active trigger and renders content based on it', async () => {
            renderFixture({ mode, handle: getHandle() });

            await openWith(getTrigger(1));
            await waitForContent('1');
            expect(screen.getByTestId('root-payload').textContent).toBe('1');

            await openWith(getTrigger(2));
            await waitForContent('2');
            expect(screen.getByTestId('root-payload').textContent).toBe('2');
            expectActiveTrigger(2);
          });

          it('reports the trigger the popup was opened from for an Escape close', async () => {
            const onOpenChange = vi.fn();
            renderFixture({ mode, handle: getHandle(), rootProps: { onOpenChange } });

            await openWith(getTrigger(2));
            await waitForPopupOpen();
            expectActiveTrigger(2);
            await keyboard('[Escape]');
            await waitForPopupClosed();

            expect(onOpenChange).toHaveBeenLastCalledWith(
              false,
              expect.objectContaining({ reason: REASONS.escapeKey, trigger: getTrigger(2) }),
            );
          });

          it('reports no trigger for a close once the trigger the popup was opened from has unmounted', async () => {
            const onOpenChange = vi.fn();
            const { setProps } = renderFixture({
              mode,
              handle: getHandle(),
              rootProps: { onOpenChange },
            });

            await openWith(getTrigger(2));
            await waitForPopupOpen();
            setProps({ triggerCount: 1 });
            // Some popups close as their active trigger unmounts; the others close on Escape.
            await keyboard('[Escape]');
            await waitForPopupClosed();

            expect(onOpenChange).toHaveBeenLastCalledWith(
              false,
              expect.objectContaining({ trigger: undefined }),
            );
          });

          it('reuses the popup DOM nodes when switching triggers', async () => {
            renderFixture({ mode, handle: getHandle() });

            await openWith(getTrigger(1));
            await waitForContent('1');
            const popupElement = screen.getByTestId('popup');
            const positionerElement = screen.queryByTestId('positioner');

            await openWith(getTrigger(2));
            await waitForContent('2');
            expect(screen.getByTestId('popup')).toBe(popupElement);
            expect(screen.queryByTestId('positioner')).toBe(positionerElement);
          });

          it('marks the trigger matching a controlled `triggerId` as active', async () => {
            renderFixture({
              mode,
              handle: getHandle(),
              rootProps: { open: true, triggerId: 'trigger-2' },
            });

            await waitForPopupOpen();
            expect(screen.getByTestId('content').textContent).toBe('2');
            expectActiveTrigger(2);
          });

          it('opens initially with the payload of a non-first `defaultTriggerId`', async () => {
            renderFixture({
              mode,
              handle: getHandle(),
              triggerCount: 3,
              rootProps: { defaultOpen: true, defaultTriggerId: 'trigger-2' },
            });

            await waitForContent('2');
            expectActiveTrigger(2, 3);
          });

          it('allows controlling the open state and active trigger programmatically', async () => {
            const handle = getHandle();

            function Controlled() {
              const [open, setOpen] = createSignal(false);
              const [triggerId, setTriggerId] = createSignal<string | null>(null);

              return (
                <div style={{ margin: '50px' }}>
                  <Fixture
                    {...liveFixtureProps(() => ({
                      mode,
                      handle,
                      rootProps: {
                        get open() {
                          return open();
                        },
                        get triggerId() {
                          return triggerId();
                        },
                        onOpenChange: (
                          nextOpen: boolean,
                          details: { trigger: Element | undefined },
                        ) => {
                          setTriggerId(details.trigger?.id ?? null);
                          setOpen(nextOpen);
                        },
                      },
                      positionerProps: { side: 'bottom', align: 'start' },
                    }))}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(true);
                      setTriggerId('trigger-1');
                    }}
                  >
                    Open Trigger 1
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(true);
                      setTriggerId('trigger-2');
                    }}
                  >
                    Open Trigger 2
                  </button>
                  <button type="button" onClick={() => setOpen(false)}>
                    Close externally
                  </button>
                </div>
              );
            }

            render(() => <Controlled />);

            // Queried up front: a modal popup hides the rest of the page from the accessibility tree.
            const openTrigger1 = screen.getByRole('button', { name: 'Open Trigger 1' });
            const openTrigger2 = screen.getByRole('button', { name: 'Open Trigger 2' });
            const closeExternally = screen.getByRole('button', { name: 'Close externally' });

            await click(openTrigger1);
            await waitForContent('1');
            expectActiveTrigger(1);

            await click(openTrigger2);
            await waitForContent('2');
            expectActiveTrigger(2);

            await click(closeExternally);
            await waitForPopupClosed();
            expectActiveTrigger(null);
          });

          it('keeps the trigger a controlled `triggerId` moved the popup to while it closes', async () => {
            const handle = getHandle();
            let moveToTrigger2 = () => {};

            function Controlled() {
              const [open, setOpen] = createSignal(false);
              const [triggerId, setTriggerId] = createSignal<string | null>(null);
              moveToTrigger2 = () => setTriggerId('trigger-2');

              return (
                <div style={{ margin: '50px' }}>
                  <Fixture
                    {...liveFixtureProps(() => ({
                      mode,
                      handle,
                      rootProps: {
                        get open() {
                          return open();
                        },
                        get triggerId() {
                          return triggerId();
                        },
                        onOpenChange: (
                          nextOpen: boolean,
                          details: { preventUnmountOnClose: () => void },
                        ) => {
                          if (!nextOpen) {
                            // Keeps the closed popup mounted, so its content can be checked.
                            details.preventUnmountOnClose();
                            setTriggerId(null);
                          }
                          setOpen(nextOpen);
                        },
                      },
                      positionerProps: { side: 'bottom', align: 'start' },
                    }))}
                  />
                </div>
              );
            }

            render(() => <Controlled />);

            await openWith(getTrigger(1));
            await waitForContent('1');
            act(() => moveToTrigger2());
            await waitForContent('2');
            expectActiveTrigger(2);

            await keyboard('[Escape]');
            await waitFor(() => {
              expect(getTrigger(2)).not.toHaveAttribute('data-popup-open');
            });
            await flushMicrotasks();

            expect(screen.getByTestId('content').textContent).toBe('2');
          });
        });
      },
    );

    describe('detached triggers', () => {
      describe('imperative actions on the handle', () => {
        it('opens by trigger id with its payload and closes', async () => {
          const handle = Menu.createHandle();
          renderFixture({ mode: 'detached', handle });

          expect(screen.queryByTestId('popup')).toBe(null);
          expect(handle.isOpen).toBe(false);

          act(() => handle.open('trigger-2'));
          await waitForContent('2');
          expect(handle.isOpen).toBe(true);
          expectActiveTrigger(2);

          act(() => handle.close());
          await waitForPopupClosed();
          expect(handle.isOpen).toBe(false);
          expectActiveTrigger(null);
        });

        it('throws when opened with an unregistered trigger id', () => {
          const handle = Menu.createHandle();
          renderFixture({ mode: 'detached', handle });

          expect(() => handle.open('missing')).toThrow(
            'was called with the trigger id "missing", but no matching trigger is registered',
          );
          expect(handle.isOpen).toBe(false);
        });
      });

      describe('root ownership', () => {
        it('ignores imperative calls while no root is attached and follows the root across remounts', async () => {
          const handle = Menu.createHandle();
          const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

          try {
            handle.open('trigger-1');
            handle.close();
            expect(handle.isOpen).toBe(false);
            expect(countWarnings(consoleWarn, 'no root using this handle is mounted')).toBe(2);

            const { setProps } = renderFixture({ mode: 'detached', handle, rootMounted: true });
            expect(screen.queryByTestId('popup')).toBe(null);
            expect(screen.getByTestId('root-payload').textContent).toBe('No payload');

            act(() => handle.open('trigger-1'));
            await waitForContent('1');
            expect(handle.isOpen).toBe(true);

            // Unmounting the root while open detaches it from the handle.
            setProps({ rootMounted: false });
            expect(handle.isOpen).toBe(false);
            expect(screen.queryByTestId('popup')).toBe(null);

            consoleWarn.mockClear();
            handle.open('trigger-1');
            handle.close();
            expect(handle.isOpen).toBe(false);
            expect(countWarnings(consoleWarn, 'no root using this handle is mounted')).toBe(2);

            // A remounted root starts closed, without the previous payload, and is controllable.
            setProps({ rootMounted: true });
            expect(screen.queryByTestId('popup')).toBe(null);
            expect(screen.getByTestId('root-payload').textContent).toBe('No payload');

            act(() => handle.open('trigger-2'));
            await waitForContent('2');
            expect(handle.isOpen).toBe(true);
          } finally {
            consoleWarn.mockRestore();
          }
        });

        it('registers a detached trigger declared after the root', async () => {
          renderFixture({ mode: 'detached', handle: Menu.createHandle(), rootFirst: true });

          await openWith(getTrigger(2));
          await waitForContent('2');
          expectActiveTrigger(2);
        });
      });
    });
  });

  describe('nested menus', () => {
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
      },
    );
  });

  describe('controlled open and triggerId fed from the change details', () => {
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
});
