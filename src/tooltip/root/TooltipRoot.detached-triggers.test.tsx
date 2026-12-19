// Port of packages/react/src/tooltip/root/TooltipRoot.detached-triggers.test.tsx
// Port of packages/react/test/detachedTriggersConformanceTests.tsx (the Tooltip config:
// `openInteractions: ['hover', 'focus']`, `ariaExpanded: false`, `throwOnMissingTrigger: true`,
// no Close part), inlined under `detached triggers conformance`.
//
// Solid: rewritten against `test-utils`; `act(fn)` becomes `fn(); flush()`, `setProps` becomes
// signals, handles are created outside the JSX (a JSX prop expression is a getter, so an inline
// `createHandle()` would create a new handle on every read), `{cond && <X />}` becomes `<Show>`, and payload render functions read `arg.payload`
// where it renders. The `describe.skipIf(isJSDOM)` cases that only need events (no layout, no CSS
// animations) are ported, driven with `fireEvent` instead of the real pointer.
// Dropped:
// - `beforeEach(resetBrowserPointer)` and the `pointer-events: none` trigger style: browser-only.
// - 'keeps a default-open root open until its detached trigger hydrates' and 'keeps an open root
//   open when ownership moves to a trigger that has not hydrated': SSR hydration / Suspense.
// - 'handle-backed root ownership': renders a React root outside `act` to reproduce React's
//   passive-subscription ordering.
// - `does not re-render inactive triggers` keeps its four cases, but in Solid a render function
//   runs once, so the counter only shows that the bystander trigger was not re-created.
// - conformance: the `expectPositionerAlignedWith` layout checks (browser-only), 'keeps focus in
//   the popup when a controlled `triggerId` moves it' (skipped upstream without a Close part),
//   'does not leave an inline scale style on the popup after switching triggers' (CSS animations),
//   'resolves a trigger still registered to the previous root during a transient overlap' (relies
//   on React committing two keyed Roots and a layout effect in one commit) and 'reparenting'
//   (`skipIf(isJSDOM)`).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Tooltip } from '..';
import type { TooltipHandle } from '../store/TooltipHandle';
import { REASONS } from '../../internals/reasons';
import { detachedTriggersConformanceTests } from '../../../test/detachedTriggersConformanceTests';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

describe('<Tooltip.Root />', () => {
  beforeEach(async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;

    fireEvent.click(document.body);

    // Wait for all tooltips to unmount (`expect` is not allowed outside test blocks)
    await waitFor(() => {
      const tooltips = document.querySelectorAll('[data-open]');
      if (tooltips.length > 0) {
        throw new Error(`${tooltips.length} tooltips still mounted`);
      }
    });
  });

  describe('detached triggers conformance', () => {
    const triggerProps = { delay: 0 };

    type Mode = 'contained' | 'detached';

    interface FixtureProps {
      mode: Mode;
      handle?: TooltipHandle<unknown> | undefined;
      triggerCount?: number;
      rootProps?: Record<string, any>;
      rootMounted?: boolean;
      rootFirst?: boolean;
      triggerProps?: Record<string, any>;
    }

    function Fixture(props: FixtureProps) {
      const detached = props.mode === 'detached';

      const triggers = () => (
        <For each={Array.from({ length: props.triggerCount ?? 2 }, (_, index) => index + 1)}>
          {(number) => (
            <Tooltip.Trigger
              {...triggerProps}
              {...props.triggerProps}
              handle={detached ? props.handle : undefined}
              id={`trigger-${number}`}
              data-testid={`trigger-${number}`}
              payload={number}
            >
              {`Trigger ${number}`}
            </Tooltip.Trigger>
          )}
        </For>
      );

      function renderPopup(arg: { payload: unknown }) {
        return (
          <Tooltip.Portal>
            <Tooltip.Positioner data-testid="positioner">
              <Tooltip.Popup data-testid="popup">
                <span data-testid="content">{String(arg.payload)}</span>
              </Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        );
      }

      const root = () => (
        <Show when={props.rootMounted ?? true}>
          <Tooltip.Root handle={detached ? props.handle : undefined} {...props.rootProps}>
            {(arg: { payload: unknown }) => (
              <>
                {!detached && triggers()}
                <span data-testid="root-payload">
                  {arg.payload === undefined ? 'No payload' : String(arg.payload)}
                </span>
                {renderPopup(arg)}
              </>
            )}
          </Tooltip.Root>
        </Show>
      );

      if (!detached) {
        return root();
      }

      return props.rootFirst ? (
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

    function getTrigger(number: number) {
      return screen.getByTestId(`trigger-${number}`);
    }

    type OpenInteraction = 'hover' | 'focus';
    const openInteractions: OpenInteraction[] = ['hover', 'focus'];
    const primaryInteraction = openInteractions[0];
    // Switching the active trigger must keep the popup mounted. Hover-opened popups close on
    // `mouseleave` before the next trigger is entered, so they switch with focus instead.
    const switchInteraction: OpenInteraction = 'focus';

    function openWith(interaction: OpenInteraction, trigger: HTMLElement) {
      if (interaction === 'hover') {
        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);
      } else {
        trigger.focus();
        flush();
      }
    }

    function closeWith(interaction: OpenInteraction, trigger: HTMLElement) {
      if (interaction === 'hover') {
        fireEvent.mouseLeave(trigger);
      } else {
        trigger.blur();
        flush();
      }
    }

    function switchTrigger(interaction: OpenInteraction, from: HTMLElement, to: HTMLElement) {
      if (interaction === 'hover') {
        fireEvent.mouseLeave(from);
        fireEvent.mouseEnter(to);
        fireEvent.mouseMove(to);
      } else {
        openWith(interaction, to);
      }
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
      for (let number = 1; number <= triggerCount; number += 1) {
        const trigger = getTrigger(number);
        if (number === activeNumber) {
          expect(trigger).toHaveAttribute('data-popup-open');
        } else {
          expect(trigger).not.toHaveAttribute('data-popup-open');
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
        const getHandle = () => (mode === 'detached' ? Tooltip.createHandle() : undefined);

        describe('multiple triggers', () => {
          it.each(openInteractions.map((interaction) => ({ interaction })))(
            'opens with any trigger on $interaction and marks only that trigger as active',
            async ({ interaction }) => {
              const handle = getHandle();
              render(() => <Fixture mode={mode} handle={handle} triggerCount={3} />);

              expect(screen.queryByTestId('popup')).toBe(null);
              expectActiveTrigger(null, 3);

              for (const number of [1, 2, 3]) {
                const trigger = getTrigger(number);

                openWith(interaction, trigger);
                // eslint-disable-next-line no-await-in-loop
                await waitForPopupOpen();
                expectActiveTrigger(number, 3);

                closeWith(interaction, trigger);
                // eslint-disable-next-line no-await-in-loop
                await waitForPopupClosed();
                expectActiveTrigger(null, 3);
              }
            },
          );

          it('sets the payload of the active trigger and renders content based on it', async () => {
            const handle = getHandle();
            render(() => <Fixture mode={mode} handle={handle} />);

            openWith(primaryInteraction, getTrigger(1));
            await waitForContent('1');
            expect(screen.getByTestId('root-payload').textContent).toBe('1');

            switchTrigger(primaryInteraction, getTrigger(1), getTrigger(2));
            await waitForContent('2');
            expect(screen.getByTestId('root-payload').textContent).toBe('2');
            expectActiveTrigger(2);
          });

          it('reports the trigger the popup was opened from for an Escape close', async () => {
            const user = userEvent.setup();
            const onOpenChange = vi.fn();
            const handle = getHandle();
            render(() => (
              <Fixture mode={mode} handle={handle} rootProps={{ onOpenChange }} />
            ));

            openWith(primaryInteraction, getTrigger(2));
            await waitForPopupOpen();
            expectActiveTrigger(2);
            await user.keyboard('[Escape]');
            await waitForPopupClosed();

            expect(onOpenChange).toHaveBeenLastCalledWith(
              false,
              expect.objectContaining({ reason: REASONS.escapeKey, trigger: getTrigger(2) }),
            );
          });

          it('reports no trigger for a close once the trigger the popup was opened from has unmounted', async () => {
            const user = userEvent.setup();
            const onOpenChange = vi.fn();
            const handle = getHandle();
            const [triggerCount, setTriggerCount] = createSignal(2);
            render(() => (
              <Fixture
                mode={mode}
                handle={handle}
                triggerCount={triggerCount()}
                rootProps={{ onOpenChange }}
              />
            ));

            openWith(primaryInteraction, getTrigger(2));
            await waitForPopupOpen();
            setTriggerCount(1);
            flush();
            // Some popups close as their active trigger unmounts; the others close on Escape.
            await user.keyboard('[Escape]');
            await waitForPopupClosed();

            expect(onOpenChange).toHaveBeenLastCalledWith(
              false,
              expect.objectContaining({ trigger: undefined }),
            );
          });

          it('reuses the popup DOM nodes when switching triggers', async () => {
            const handle = getHandle();
            render(() => <Fixture mode={mode} handle={handle} />);

            openWith(switchInteraction, getTrigger(1));
            await waitForContent('1');
            const popupElement = screen.getByTestId('popup');
            const positionerElement = screen.queryByTestId('positioner');

            switchTrigger(switchInteraction, getTrigger(1), getTrigger(2));
            await waitForContent('2');
            expect(screen.getByTestId('popup')).toBe(popupElement);
            expect(screen.queryByTestId('positioner')).toBe(positionerElement);
          });

          it('marks the trigger matching a controlled `triggerId` as active', async () => {
            const handle = getHandle();
            render(() => (
              <Fixture
                mode={mode}
                handle={handle}
                rootProps={{ open: true, triggerId: 'trigger-2' }}
              />
            ));

            await waitForPopupOpen();
            expect(screen.getByTestId('content').textContent).toBe('2');
            expectActiveTrigger(2);
          });

          it('opens initially with the payload of a non-first `defaultTriggerId`', async () => {
            const handle = getHandle();
            render(() => (
              <Fixture
                mode={mode}
                handle={handle}
                triggerCount={3}
                rootProps={{ defaultOpen: true, defaultTriggerId: 'trigger-2' }}
              />
            ));

            await waitForContent('2');
            expectActiveTrigger(2, 3);
          });

          it('allows controlling the open state and active trigger programmatically', async () => {
            const user = userEvent.setup();
            const handle = getHandle();

            function Controlled() {
              const [open, setOpen] = createSignal(false);
              const [triggerId, setTriggerId] = createSignal<string | null>(null);

              return (
                <div style={{ margin: '50px' }}>
                  <Fixture
                    mode={mode}
                    handle={handle}
                    rootProps={{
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
                    }}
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

            const openTrigger1 = screen.getByRole('button', { name: 'Open Trigger 1' });
            const openTrigger2 = screen.getByRole('button', { name: 'Open Trigger 2' });
            const closeExternally = screen.getByRole('button', { name: 'Close externally' });

            await user.click(openTrigger1);
            await waitForContent('1');
            expectActiveTrigger(1);

            await user.click(openTrigger2);
            await waitForContent('2');
            expectActiveTrigger(2);

            await user.click(closeExternally);
            await waitForPopupClosed();
            expectActiveTrigger(null);
          });

          it('keeps the trigger a controlled `triggerId` moved the popup to while it closes', async () => {
            const user = userEvent.setup();
            const handle = getHandle();
            const [open, setOpen] = createSignal(false);
            const [triggerId, setTriggerId] = createSignal<string | null>(null);

            function Controlled() {
              return (
                <div style={{ margin: '50px' }}>
                  <Fixture
                    mode={mode}
                    handle={handle}
                    rootProps={{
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
                    }}
                  />
                </div>
              );
            }

            render(() => <Controlled />);

            openWith(primaryInteraction, getTrigger(1));
            await waitForContent('1');
            setTriggerId('trigger-2');
            flush();
            await waitForContent('2');
            expectActiveTrigger(2);

            await user.keyboard('[Escape]');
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
          const handle = Tooltip.createHandle();
          render(() => <Fixture mode="detached" handle={handle} />);

          expect(screen.queryByTestId('popup')).toBe(null);
          expect(handle.isOpen).toBe(false);

          handle.open('trigger-2');
          flush();
          await waitForContent('2');
          expect(handle.isOpen).toBe(true);
          expectActiveTrigger(2);

          handle.close();
          flush();
          await waitForPopupClosed();
          expect(handle.isOpen).toBe(false);
          expectActiveTrigger(null);
        });

        it('throws when opened with an unregistered trigger id', async () => {
          const handle = Tooltip.createHandle();
          render(() => <Fixture mode="detached" handle={handle} />);

          expect(() => handle.open('missing')).toThrow(
            'was called with the trigger id "missing", but no matching trigger is registered',
          );
          expect(handle.isOpen).toBe(false);
        });
      });

      describe('root ownership', () => {
        it('ignores imperative calls while no root is attached and follows the root across remounts', async () => {
          const handle = Tooltip.createHandle();
          const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
          const [rootMounted, setRootMounted] = createSignal(true);

          try {
            handle.open('trigger-1');
            handle.close();
            expect(handle.isOpen).toBe(false);
            expect(countWarnings(consoleWarn, 'no root using this handle is mounted')).toBe(2);

            render(() => <Fixture mode="detached" handle={handle} rootMounted={rootMounted()} />);
            expect(screen.queryByTestId('popup')).toBe(null);
            expect(screen.getByTestId('root-payload').textContent).toBe('No payload');

            handle.open('trigger-1');
            flush();
            await waitForContent('1');
            expect(handle.isOpen).toBe(true);

            // Unmounting the root while open detaches it from the handle.
            setRootMounted(false);
            flush();
            expect(handle.isOpen).toBe(false);
            expect(screen.queryByTestId('popup')).toBe(null);

            consoleWarn.mockClear();
            handle.open('trigger-1');
            handle.close();
            expect(handle.isOpen).toBe(false);
            expect(countWarnings(consoleWarn, 'no root using this handle is mounted')).toBe(2);

            // A remounted root starts closed, without the previous payload, and is controllable.
            setRootMounted(true);
            flush();
            expect(screen.queryByTestId('popup')).toBe(null);
            expect(screen.getByTestId('root-payload').textContent).toBe('No payload');

            handle.open('trigger-2');
            flush();
            await waitForContent('2');
            expect(handle.isOpen).toBe(true);
          } finally {
            consoleWarn.mockRestore();
          }
        });

        it('drops a hover open pending when the root mounts and opens on the next hover', async () => {
          const delay = 50;
          const [rootMounted, setRootMounted] = createSignal(false);
          const handle = Tooltip.createHandle();
          render(() => (
            <Fixture
              mode="detached"
              handle={handle}
              rootMounted={rootMounted()}
              triggerProps={{ delay }}
            />
          ));
          const trigger = getTrigger(1);

          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger);
          setRootMounted(true);
          flush();

          await new Promise((resolve) => {
            setTimeout(resolve, delay * 2);
          });
          flush();
          expect(screen.queryByTestId('popup')).toBe(null);

          fireEvent.mouseLeave(trigger);
          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger);
          await waitForContent('1');
          expectActiveTrigger(1);
        });

        it('registers a detached trigger declared after the root', async () => {
          const handle = Tooltip.createHandle();
          render(() => <Fixture mode="detached" handle={handle} rootFirst />);

          openWith(primaryInteraction, getTrigger(2));
          await waitForContent('2');
          expectActiveTrigger(2);
        });
      });
    });
  });

  describe('does not re-render inactive triggers', () => {
    function renderTooltip() {
      const handle = Tooltip.createHandle();
      const bystander = { renders: 0 };

      render(() => (
        <div>
          <Tooltip.Trigger handle={handle} id="trigger-1" delay={0} closeDelay={0}>
            Trigger 1
          </Tooltip.Trigger>
          <Tooltip.Trigger handle={handle} id="trigger-2" delay={0} closeDelay={0}>
            Trigger 2
          </Tooltip.Trigger>
          <Tooltip.Trigger
            handle={handle}
            id="trigger-3"
            render={(props) => {
              bystander.renders += 1;
              return <button {...props} />;
            }}
          >
            Trigger 3
          </Tooltip.Trigger>
          <Tooltip.Root handle={handle}>
            <Tooltip.Portal>
              <Tooltip.Positioner>
                <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
        </div>
      ));

      bystander.renders = 0;
      return {
        handle,
        bystander,
        trigger1: screen.getByRole('button', { name: 'Trigger 1' }),
        trigger2: screen.getByRole('button', { name: 'Trigger 2' }),
      };
    }

    async function expectOpenedBy(trigger: HTMLElement) {
      expect(await screen.findByTestId('popup')).not.toBe(null);
      await waitFor(() => {
        expect(trigger).toHaveAttribute('data-popup-open');
      });
    }

    async function expectClosed(trigger: HTMLElement) {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
      expect(trigger).not.toHaveAttribute('data-popup-open');
    }

    it('when opened and closed imperatively', async () => {
      const { handle, bystander, trigger1 } = renderTooltip();

      async function openAndClose() {
        handle.open('trigger-1');
        flush();
        await expectOpenedBy(trigger1);
        handle.close();
        flush();
        await expectClosed(trigger1);
      }

      await openAndClose();
      await openAndClose();
      expect(bystander.renders).toBe(0);
    });

    it('when the popup moves to another trigger', async () => {
      const { handle, bystander, trigger1, trigger2 } = renderTooltip();

      handle.open('trigger-1');
      flush();
      await expectOpenedBy(trigger1);
      handle.open('trigger-2');
      flush();
      await expectOpenedBy(trigger2);
      expect(trigger1).not.toHaveAttribute('data-popup-open');
      handle.close();
      flush();
      await expectClosed(trigger2);

      expect(bystander.renders).toBe(0);
    });

    it('when focus opens and closes the popup', async () => {
      const { bystander, trigger1 } = renderTooltip();

      async function openAndClose() {
        trigger1.focus();
        flush();
        await expectOpenedBy(trigger1);
        trigger1.blur();
        flush();
        await expectClosed(trigger1);
      }

      await openAndClose();
      await openAndClose();
      expect(bystander.renders).toBe(0);
    });

    it('when hover opens and closes the popup', async () => {
      const { bystander, trigger1, trigger2 } = renderTooltip();

      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      await expectOpenedBy(trigger1);
      fireEvent.mouseLeave(trigger1);
      fireEvent.mouseEnter(trigger2);
      fireEvent.mouseMove(trigger2);
      await expectOpenedBy(trigger2);
      fireEvent.mouseLeave(trigger2);
      await expectClosed(trigger2);

      expect(bystander.renders).toBe(0);
    });
  });

  it('closes a cursor-tracking tooltip when an inactive trigger is pressed', async () => {
    const handle = Tooltip.createHandle();

    render(() => (
      <div>
        <Tooltip.Trigger handle={handle} id="trigger-1">
          Trigger 1
        </Tooltip.Trigger>
        <Tooltip.Trigger handle={handle} id="trigger-2">
          Trigger 2
        </Tooltip.Trigger>
        <Tooltip.Root handle={handle} trackCursorAxis="both">
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      </div>
    ));

    handle.open('trigger-1');
    flush();
    expect(await screen.findByTestId('popup')).not.toBe(null);

    const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });
    fireEvent.pointerDown(trigger2, { pointerType: 'touch' });
    fireEvent.click(trigger2);

    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });

  describe('multiple triggers within Root', () => {
    type NumberPayload = { payload: number | undefined };

    it('hands off open state and payload to a trigger with its own DOM id while open', async () => {
      render(() => (
        <Tooltip.Root>
          {(arg: NumberPayload) => (
            <>
              <Tooltip.Trigger payload={1} delay={0} closeDelay={0}>
                Trigger 1
              </Tooltip.Trigger>
              <Tooltip.Trigger
                payload={2}
                delay={0}
                closeDelay={0}
                render={(props) => <button {...props} id="custom-button" type="button" />}
              >
                Trigger 2
              </Tooltip.Trigger>

              <Tooltip.Portal>
                <Tooltip.Positioner>
                  <Tooltip.Popup>
                    <span data-testid="content">{arg.payload}</span>
                  </Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </>
          )}
        </Tooltip.Root>
      ));

      const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      // Focus handoff keeps the popup open across the switch, so `open`/`triggerCount` do not change.
      trigger1.focus();
      flush();
      await flushMicrotasks();
      expect(screen.getByTestId('content').textContent).toBe('1');

      trigger2.focus();
      flush();
      await flushMicrotasks();
      expect(trigger2).toHaveAttribute('data-popup-open');
      expect(screen.getByTestId('content').textContent).toBe('2');
    });

    function UnmountingTriggers(props: {
      showFirstTrigger: boolean;
      rootProps?: Partial<Tooltip.Root.Props<number>>;
    }) {
      return (
        <div style={{ padding: '50px' }}>
          <Tooltip.Root defaultOpen defaultTriggerId="trigger-1" {...props.rootProps}>
            {(arg: NumberPayload) => (
              <>
                <div style={{ display: 'flex', gap: '120px' }}>
                  <Show when={props.showFirstTrigger}>
                    <Tooltip.Trigger id="trigger-1" payload={1} delay={0}>
                      Trigger 1
                    </Tooltip.Trigger>
                  </Show>
                  <Tooltip.Trigger id="trigger-2" payload={2} delay={0}>
                    Trigger 2
                  </Tooltip.Trigger>
                </div>

                <Tooltip.Portal>
                  <Tooltip.Positioner side="bottom" align="start">
                    <Tooltip.Popup>
                      <span data-testid="content">{arg.payload}</span>
                    </Tooltip.Popup>
                  </Tooltip.Positioner>
                </Tooltip.Portal>
              </>
            )}
          </Tooltip.Root>
        </div>
      );
    }

    it('should close when the active trigger unmounts', async () => {
      const [showFirstTrigger, setShowFirstTrigger] = createSignal(true);

      render(() => <UnmountingTriggers showFirstTrigger={showFirstTrigger()} />);

      expect(await screen.findByTestId('content')).toHaveTextContent('1');

      setShowFirstTrigger(false);
      flush();

      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      await waitFor(() => {
        expect(screen.queryByTestId('content')).toBe(null);
      });
      expect(screen.queryByRole('button', { name: 'Trigger 1' })).toBe(null);
      expect(trigger2).not.toHaveAttribute('data-popup-open');
    });

    it('should remain open when the active trigger unmount close is canceled', async () => {
      const [showFirstTrigger, setShowFirstTrigger] = createSignal(true);
      const onOpenChange = vi.fn((nextOpen, details: Tooltip.Root.ChangeEventDetails) => {
        if (!nextOpen) {
          details.cancel();
        }
      });

      render(() => (
        <UnmountingTriggers showFirstTrigger={showFirstTrigger()} rootProps={{ onOpenChange }} />
      ));

      expect(await screen.findByTestId('content')).toHaveTextContent('1');

      setShowFirstTrigger(false);
      flush();

      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      await waitFor(() => {
        expect(onOpenChange).toHaveBeenCalledWith(
          false,
          expect.objectContaining({ reason: 'none' }),
        );
      });
      expect(screen.queryByRole('button', { name: 'Trigger 1' })).toBe(null);
      expect(trigger2).not.toHaveAttribute('data-popup-open');
      expect(screen.getByTestId('content')).toHaveTextContent('1');
    });
  });

  describe('multiple detached triggers', () => {
    type NumberPayload = { payload: number | undefined };

    function renderPopup(arg: NumberPayload): JSX.Element {
      return (
        <Tooltip.Portal>
          <Tooltip.Positioner>
            <Tooltip.Popup>
              <span data-testid="content">{arg.payload}</span>
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      );
    }

    it('should close when focusing a disabled trigger while another trigger is open', async () => {
      const testTooltip = Tooltip.createHandle<number>();
      render(() => (
        <div>
          <Tooltip.Trigger handle={testTooltip} payload={1}>
            Trigger 1
          </Tooltip.Trigger>
          <Tooltip.Trigger handle={testTooltip} payload={2} disabled>
            Trigger 2
          </Tooltip.Trigger>

          <Tooltip.Root handle={testTooltip}>{(arg: NumberPayload) => renderPopup(arg)}</Tooltip.Root>
        </div>
      ));

      const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      trigger1.focus();
      flush();
      await flushMicrotasks();
      expect(screen.getByTestId('content').textContent).toBe('1');

      trigger2.focus();
      flush();
      await flushMicrotasks();
      await waitFor(() => {
        expect(screen.queryByTestId('content')).toBe(null);
      });
      expect(trigger2).not.toHaveAttribute('data-popup-open');
    });

    it('should close when the active detached trigger unmounts', async () => {
      const testTooltip = Tooltip.createHandle<number>();
      const [showFirstTrigger, setShowFirstTrigger] = createSignal(true);

      render(() => (
        <div style={{ padding: '50px' }}>
          <div style={{ display: 'flex', gap: '120px' }}>
            <Show when={showFirstTrigger()}>
              <Tooltip.Trigger handle={testTooltip} id="trigger-1" payload={1} delay={0}>
                Trigger 1
              </Tooltip.Trigger>
            </Show>
            <Tooltip.Trigger handle={testTooltip} id="trigger-2" payload={2} delay={0}>
              Trigger 2
            </Tooltip.Trigger>
          </div>

          <Tooltip.Root handle={testTooltip} defaultOpen defaultTriggerId="trigger-1">
            {(arg: NumberPayload) => renderPopup(arg)}
          </Tooltip.Root>
        </div>
      ));

      expect(await screen.findByTestId('content')).toHaveTextContent('1');

      setShowFirstTrigger(false);
      flush();

      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      await waitFor(() => {
        expect(screen.queryByTestId('content')).toBe(null);
      });
      expect(screen.queryByRole('button', { name: 'Trigger 1' })).toBe(null);
      expect(trigger2).not.toHaveAttribute('data-popup-open');
    });

    it('should close when hovering a disabled trigger while another trigger is open', async () => {
      const testTooltip = Tooltip.createHandle<number>();
      render(() => (
        <div>
          <Tooltip.Trigger handle={testTooltip} payload={1} delay={0}>
            Trigger 1
          </Tooltip.Trigger>
          <Tooltip.Trigger handle={testTooltip} payload={2} disabled>
            Trigger 2
          </Tooltip.Trigger>

          <Tooltip.Root handle={testTooltip}>{(arg: NumberPayload) => renderPopup(arg)}</Tooltip.Root>
        </div>
      ));

      const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('1');
      });

      fireEvent.mouseLeave(trigger1);
      fireEvent.mouseEnter(trigger2);
      fireEvent.mouseMove(trigger2);
      await waitFor(() => {
        expect(screen.queryByTestId('content')).toBe(null);
      });
      expect(trigger2).not.toHaveAttribute('data-popup-open');
    });

    it('should switch to a rendered disabled button trigger when trigger hover is enabled', async () => {
      const testTooltip = Tooltip.createHandle<number>();
      render(() => (
        <div>
          <Tooltip.Trigger handle={testTooltip} payload={1} delay={0}>
            Trigger 1
          </Tooltip.Trigger>
          <Tooltip.Trigger
            handle={testTooltip}
            payload={2}
            delay={0}
            render={(props) => (
              <button {...props} type="button" disabled>
                Trigger 2
              </button>
            )}
          />

          <Tooltip.Root handle={testTooltip}>{(arg: NumberPayload) => renderPopup(arg)}</Tooltip.Root>
        </div>
      ));

      const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('1');
      });

      fireEvent.mouseLeave(trigger1);
      fireEvent.mouseEnter(trigger2);
      fireEvent.mouseMove(trigger2);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('2');
      });
      await waitFor(() => {
        expect(trigger2).toHaveAttribute('data-popup-open');
      });
    });
  });

  detachedTriggersConformanceTests({
    createHandle: Tooltip.createHandle,
    Root: Tooltip.Root,
    Trigger: Tooltip.Trigger,
    Portal: Tooltip.Portal,
    Positioner: Tooltip.Positioner,
    Popup: Tooltip.Popup,
    Viewport: Tooltip.Viewport,
    // Keeps the real browser pointer from hovering the triggers; the suite dispatches the events.
    triggerProps: { delay: 0, style: { 'pointer-events': 'none' } },
    openInteractions: ['hover', 'focus'],
    ariaExpanded: false,
    throwOnMissingTrigger: true,
  });
});
