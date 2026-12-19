// Port of packages/react/src/dialog/root/DialogRoot.detached-triggers.test.tsx
// Port of packages/react/test/detachedTriggersConformanceTests.tsx (the cases that apply to Dialog:
// `openInteractions: ['click']`, `ariaExpanded: true`, `throwOnMissingTrigger: false`, with a Close
// part and without a Positioner or Viewport), inlined under `detached triggers conformance`.
//
// Solid: `setProps` becomes signals, `act(fn)` becomes `fn(); flush()`, `{cond && <X />}` becomes
// `<Show>` and `key` remounts become `<Show keyed>`. Layout effects that open or close the handle on
// mount become `onSettled` in a descendant. Payload render functions read `state.payload` where it
// renders. The Positioner alignment checks of the conformance suite are no-ops for Dialog (no
// Positioner) and are left out.
//
// Dropped (React-only):
// - `does not re-render inactive triggers` (2 cases): counts React re-renders of a trigger's
//   `render` function; Solid components and render functions run once.
// - `hydrates a detached trigger from the stable fallback store` and `keeps the server snapshot
//   stable when the root closes before a delayed trigger hydrates`: SSR / hydration / Suspense.
// - `does not attach a replacement root store from an abandoned transition render`:
//   `useTransition` + Suspense render abandonment.
// - `keeps the root attached through Strict Mode effect replay`: Strict Mode.
// - conformance `resolves a trigger still registered to the previous root during a transient
//   overlap`: relies on a `useLayoutEffect` running in the same React commit before the trigger
//   migrated between root stores; Solid has no commit with that ordering.
// - conformance `drops a hover open pending when the root mounts...` and `does not leave an inline
//   scale style...`: skipped upstream for Dialog (no hover, no Viewport in its config).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor, within } from 'test-utils';
import { REASONS } from '../../internals/reasons';
import { Dialog } from '..';
import { Popover } from '../../popover';
import { detachedTriggersConformanceTests } from '../../../test/detachedTriggersConformanceTests';

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

type NumberPayload = { payload: number | undefined };
type DialogHandle = ReturnType<typeof Dialog.createHandle>;

describe('<Dialog.Root />', () => {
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
      handle?: DialogHandle | undefined;
      triggerCount?: number;
      rootProps?: Record<string, any>;
      rootMounted?: boolean;
      rootFirst?: boolean;
      nesting?: number;
    }

    function Triggers(props: { handle: DialogHandle | undefined; triggerCount: number }) {
      return (
        <For each={Array.from({ length: props.triggerCount }, (_, index) => index + 1)}>
          {(number) => (
            <Dialog.Trigger
              handle={props.handle}
              id={`trigger-${number}`}
              data-testid={`trigger-${number}`}
              payload={number}
            >
              {`Trigger ${number}`}
            </Dialog.Trigger>
          )}
        </For>
      );
    }

    function Fixture(props: FixtureProps) {
      // The mode never changes for a rendered fixture.
      const detached = untrack(() => props.mode) === 'detached';
      const handle = () => (detached ? props.handle : undefined);

      // Solid: changing `nesting` recreates the wrappers (and the triggers inside them).
      const triggers = () => {
        const nesting = props.nesting ?? 0;
        return untrack(() => {
          let node: JSX.Element = (
            <Triggers handle={handle()} triggerCount={props.triggerCount ?? 2} />
          );
          for (let level = 0; level < nesting; level += 1) {
            node = <div>{node}</div>;
          }
          return node;
        });
      };

      const root = () => (
        <Show when={props.rootMounted ?? true}>
          <Dialog.Root handle={handle()} {...props.rootProps}>
            {(state: { payload: unknown }) => (
              <>
                <Show when={!detached}>{triggers()}</Show>
                <span data-testid="root-payload">
                  {state.payload === undefined ? 'No payload' : String(state.payload)}
                </span>
                <Dialog.Portal>
                  <Dialog.Popup data-testid="popup">
                    <span data-testid="content">{String(state.payload)}</span>
                    <Dialog.Close>Close popup</Dialog.Close>
                  </Dialog.Popup>
                </Dialog.Portal>
              </>
            )}
          </Dialog.Root>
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
      'nesting',
    ];

    function renderFixture(initialProps: FixtureProps) {
      const [props, setPropsSignal] = createSignal<FixtureProps>(initialProps);
      const liveProps = {} as FixtureProps;
      for (const key of FIXTURE_KEYS) {
        Object.defineProperty(liveProps, key, { enumerable: true, get: () => props()[key] });
      }
      const result = render(() => <Fixture {...liveProps} />);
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

    async function closeWith() {
      await click(screen.getByText('Close popup'));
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
        const getHandle = () => (mode === 'detached' ? Dialog.createHandle() : undefined);

        describe('multiple triggers', () => {
          it.each([{ interaction: 'click' }])(
            'opens with any trigger on $interaction and marks only that trigger as active',
            async () => {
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
            },
          );

          it('sets the payload of the active trigger and renders content based on it', async () => {
            renderFixture({ mode, handle: getHandle() });

            await openWith(getTrigger(1));
            await waitForContent('1');
            expect(screen.getByTestId('root-payload').textContent).toBe('1');

            // Solid: a modal popup makes the rest of the page inert; the switch is dispatched
            // directly (upstream's `user.click` ignores `inert` the same way).
            fireEvent.click(getTrigger(2));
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
            const handle = getHandle();
            const { setProps } = renderFixture({ mode, handle, rootProps: { onOpenChange } });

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

            fireEvent.click(getTrigger(2));
            await waitForContent('2');
            expect(screen.getByTestId('popup')).toBe(popupElement);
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

          // The focus manager restarts for the new trigger without closing, so the return
          // focus queued for the previous trigger must not run.
          it('keeps focus in the popup when a controlled `triggerId` moves it to another trigger', async () => {
            const handle = getHandle();
            const [triggerId, setTriggerId] = createSignal('trigger-1');
            renderFixture({
              mode,
              handle,
              rootProps: {
                open: true,
                get triggerId() {
                  return triggerId();
                },
              },
            });
            await waitForContent('1');
            const close = screen.getByText('Close popup');
            // Solid: wait for the queued initial focus before moving focus.
            await waitFor(() => expect(close).toHaveFocus());
            act(() => close.focus());
            expect(close).toHaveFocus();

            setTriggerId('trigger-2');
            flush();
            await waitForContent('2');
            await flushMicrotasks();

            expect(close).toHaveFocus();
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

            // Queried up front: a modal popup hides the rest of the page from the accessibility tree.
            const openTrigger1 = screen.getByRole('button', { name: 'Open Trigger 1' });
            const openTrigger2 = screen.getByRole('button', { name: 'Open Trigger 2' });

            await click(openTrigger1);
            await waitForContent('1');
            expectActiveTrigger(1);

            // Solid: the modal popup makes the page inert; focus and click it directly, as a
            // pointer press would.
            act(() => openTrigger2.focus());
            fireEvent.click(openTrigger2);
            await waitForContent('2');
            expectActiveTrigger(2);

            await click(screen.getByText('Close popup'));
            await waitForPopupClosed();
            // Focus returns to the element that opened the popup.
            await waitFor(() => {
              expect(openTrigger2).toHaveFocus();
            });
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
                          // Keeps the closed popup mounted, so its content and position can be checked.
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
          const handle = Dialog.createHandle();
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

        it('opens unassociated with a warning when opened with an unregistered trigger id', async () => {
          const handle = Dialog.createHandle();
          renderFixture({ mode: 'detached', handle });

          const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
          try {
            act(() => handle.open('missing'));
            expect(countWarnings(consoleWarn, 'No trigger found with id "missing"')).toBe(1);
          } finally {
            consoleWarn.mockRestore();
          }

          await waitForPopupOpen();
          expect(handle.isOpen).toBe(true);
          expectActiveTrigger(null);
        });
      });

      describe('root ownership', () => {
        it('ignores imperative calls while no root is attached and follows the root across remounts', async () => {
          const handle = Dialog.createHandle();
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
          renderFixture({ mode: 'detached', handle: Dialog.createHandle(), rootFirst: true });

          await openWith(getTrigger(2));
          await waitForContent('2');
          expectActiveTrigger(2);
        });
      });

      describe('reparenting', () => {
        async function expectOpensAndCloses() {
          await openWith(getTrigger(1));
          await waitForPopupOpen();
          expectActiveTrigger(1, 1);
          await closeWith();
          await waitForPopupClosed();
        }

        it.each([
          { name: 'when wrappers are removed', nestings: [3, 2, 1, 0], recreateHandle: false },
          { name: 'when wrappers are added', nestings: [0, 1, 2, 3], recreateHandle: false },
          {
            name: 'during Fast Refresh-like handle recreation',
            nestings: [1, 1, 1],
            recreateHandle: true,
          },
          {
            name: 'when reparented during Fast Refresh-like handle recreation',
            nestings: [3, 2, 1, 0],
            recreateHandle: true,
          },
        ])('keeps a detached trigger working $name', async ({ nestings, recreateHandle }) => {
          const [initialNesting, ...nextNestings] = nestings;
          const { setProps } = renderFixture({
            mode: 'detached',
            handle: Dialog.createHandle(),
            triggerCount: 1,
            nesting: initialNesting,
          });

          await expectOpensAndCloses();

          for (const nesting of nextNestings) {
            setProps(recreateHandle ? { nesting, handle: Dialog.createHandle() } : { nesting });
            // eslint-disable-next-line no-await-in-loop
            await expectOpensAndCloses();
          }
        });
      });
    });
  });

  it('closes a nonmodal dialog on Escape from an inactive trigger inside a popover on every open', async () => {
    const dialog = Dialog.createHandle();
    render(() => (
      <Popover.Root defaultOpen>
        <Popover.Trigger>Popover trigger</Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup data-testid="popover">
              <Dialog.Root handle={dialog} modal={false}>
                <Dialog.Trigger handle={dialog}>Dialog trigger 1</Dialog.Trigger>
                <Dialog.Trigger handle={dialog}>Dialog trigger 2</Dialog.Trigger>
                <Dialog.Portal>
                  <Dialog.Popup data-testid="dialog">Dialog</Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    async function openThenEscapeFromInactiveTrigger() {
      await click(screen.getByRole('button', { name: 'Dialog trigger 1' }));
      expect(await screen.findByTestId('dialog')).not.toBe(null);

      act(() => screen.getByRole('button', { name: 'Dialog trigger 2' }).focus());
      await keyboard('[Escape]');

      await waitFor(() => {
        expect(screen.queryByTestId('dialog')).toBe(null);
      });
      expect(screen.queryByTestId('popover')).not.toBe(null);
    }

    await openThenEscapeFromInactiveTrigger();
    await openThenEscapeFromInactiveTrigger();
    await openThenEscapeFromInactiveTrigger();
  });

  it('opens a handle-backed dialog as topmost over a dialog that opened while it was closed', async () => {
    const help = Dialog.createHandle();

    render(() => (
      <Dialog.Root handle={help}>
        <Dialog.Portal>
          <Dialog.Backdrop data-testid="help-backdrop" />
          <Dialog.Popup data-testid="help">Help</Dialog.Popup>
        </Dialog.Portal>
        <Dialog.Root>
          <Dialog.Trigger>Open section</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup data-testid="section">
              <Dialog.Trigger handle={help}>Open help</Dialog.Trigger>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      </Dialog.Root>
    ));

    async function openHelp() {
      await click(screen.getByRole('button', { name: 'Open help' }));
      expect(await screen.findByTestId('help')).not.toBe(null);
      expect(screen.getByTestId('help')).not.toHaveAttribute('data-nested-dialog-open');
      expect(screen.getByTestId('help').style.getPropertyValue('--nested-dialogs')).toBe('0');
    }

    await click(screen.getByRole('button', { name: 'Open section' }));
    expect(await screen.findByTestId('section')).not.toBe(null);

    await openHelp();
    await keyboard('[Escape]');
    await waitFor(() => {
      expect(screen.queryByTestId('help')).toBe(null);
    });
    expect(screen.queryByTestId('section')).not.toBe(null);

    await openHelp();
    await click(screen.getByTestId('help-backdrop'));
    await waitFor(() => {
      expect(screen.queryByTestId('help')).toBe(null);
    });
    expect(screen.queryByTestId('section')).not.toBe(null);
  });
  it('resets nested state recorded while open when a handle-backed dialog closes', async () => {
    const help = Dialog.createHandle();
    const section = Dialog.createHandle();

    render(() => (
      <Dialog.Root handle={help}>
        <Dialog.Portal>
          <Dialog.Popup data-testid="help">Help</Dialog.Popup>
        </Dialog.Portal>
        <Dialog.Root handle={section}>
          <Dialog.Portal>
            <Dialog.Popup data-testid="section">Section</Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      </Dialog.Root>
    ));

    act(() => help.open(null));
    act(() => section.open(null));
    expect(await screen.findByTestId('section')).not.toBe(null);
    await waitFor(() => {
      expect(screen.getByTestId('help')).toHaveAttribute('data-nested-dialog-open');
    });

    // The section dialog stays open, so it never sends a zeroed count.
    act(() => help.close());
    await waitFor(() => {
      expect(screen.queryByTestId('help')).toBe(null);
    });
    expect(screen.queryByTestId('section')).not.toBe(null);

    act(() => help.open(null));
    expect(await screen.findByTestId('help')).not.toHaveAttribute('data-nested-dialog-open');
    expect(screen.getByTestId('help').style.getPropertyValue('--nested-dialogs')).toBe('0');
  });
  it('updates the parent nested state each time a handle-backed nested dialog opens and closes', async () => {
    const child = Dialog.createHandle();

    render(() => (
      <Dialog.Root defaultOpen>
        <Dialog.Portal>
          <Dialog.Popup data-testid="parent">
            <Dialog.Trigger handle={child}>Open child</Dialog.Trigger>
            <Dialog.Root handle={child}>
              <Dialog.Portal>
                <Dialog.Popup data-testid="child">
                  <Dialog.Close>Close child</Dialog.Close>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    ));

    const parent = await screen.findByTestId('parent');

    async function openAndCloseChild() {
      await click(screen.getByRole('button', { name: 'Open child' }));
      expect(await screen.findByTestId('child')).not.toBe(null);
      await waitFor(() => {
        expect(parent).toHaveAttribute('data-nested-dialog-open');
      });
      expect(parent.style.getPropertyValue('--nested-dialogs')).toBe('1');

      await click(screen.getByRole('button', { name: 'Close child' }));
      await waitFor(() => {
        expect(screen.queryByTestId('child')).toBe(null);
      });
      expect(parent).not.toHaveAttribute('data-nested-dialog-open');
      expect(parent.style.getPropertyValue('--nested-dialogs')).toBe('0');
    }

    await openAndCloseChild();
    await openAndCloseChild();
  });

  it('keeps the parent nested state when a closed handle-backed nested dialog mounts', async () => {
    const handle = Dialog.createHandle();
    const handleParentOpenChange = vi.fn();

    render(() => (
      <Dialog.Root defaultOpen onOpenChange={handleParentOpenChange}>
        <Dialog.Portal>
          <Dialog.Backdrop data-testid="parent-backdrop" />
          <Dialog.Popup data-testid="parent">
            <Dialog.Root defaultOpen>
              <Dialog.Portal>
                <Dialog.Popup data-testid="nested">Nested</Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
            {/* Must come after the open sibling so its layout effect runs last. */}
            <Dialog.Root handle={handle}>
              <Dialog.Portal>
                <Dialog.Popup>Closed</Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    ));

    await screen.findByTestId('nested');
    expect(screen.getByTestId('parent')).toHaveAttribute('data-nested-dialog-open');

    // The parent isn't topmost while the nested dialog is open, so its backdrop doesn't dismiss it.
    await click(screen.getByTestId('parent-backdrop'));
    expect(handleParentOpenChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('parent')).toBeVisible();
  });

  describe('handle-backed root ownership', () => {
    it('opens from a descendant layout effect on initial mount', async () => {
      const handle = Dialog.createHandle();
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      function OpenOnMount() {
        onSettled(() => {
          handle.open(null);
        });
        return null;
      }

      render(() => (
        <Dialog.Root handle={handle}>
          <OpenOnMount />
        </Dialog.Root>
      ));

      const detachedWarned = consoleWarn.mock.calls.some(
        ([message]) =>
          typeof message === 'string' && message.includes('no root using this handle is mounted'),
      );
      consoleWarn.mockRestore();

      expect(detachedWarned).toBe(false);
      expect(handle.isOpen).toBe(true);
    });

    it('opens with a payload from a descendant layout effect on initial mount', async () => {
      const handle = Dialog.createHandle<number>();
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      function OpenOnMount() {
        onSettled(() => {
          handle.openWithPayload(8);
        });
        return null;
      }

      render(() => (
        <Dialog.Root handle={handle}>
          {(state: NumberPayload) => (
            <>
              <span data-testid="payload">{state.payload ?? 'No payload'}</span>
              <OpenOnMount />
            </>
          )}
        </Dialog.Root>
      ));

      const detachedWarned = consoleWarn.mock.calls.some(
        ([message]) =>
          typeof message === 'string' && message.includes('no root using this handle is mounted'),
      );
      consoleWarn.mockRestore();

      expect(detachedWarned).toBe(false);
      expect(handle.isOpen).toBe(true);
      expect(screen.getByTestId('payload').textContent).toBe('8');
    });

    it('closes from a descendant layout effect on an initially open root', async () => {
      const handle = Dialog.createHandle();
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      function CloseOnMount() {
        onSettled(() => {
          handle.close();
        });
        return null;
      }

      render(() => (
        <Dialog.Root handle={handle} defaultOpen>
          <CloseOnMount />
        </Dialog.Root>
      ));

      const detachedWarned = consoleWarn.mock.calls.some(
        ([message]) =>
          typeof message === 'string' && message.includes('no root using this handle is mounted'),
      );
      consoleWarn.mockRestore();

      expect(detachedWarned).toBe(false);
      expect(handle.isOpen).toBe(false);
    });

    it('does not warn for a detached payload open in production', () => {
      const originalEnvironment = process.env.NODE_ENV;
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      process.env.NODE_ENV = 'production';

      try {
        const handle = Dialog.createHandle<number>();

        handle.openWithPayload(8);

        expect(handle.isOpen).toBe(false);
        expect(consoleWarn.mock.calls.length).toBe(0);
      } finally {
        process.env.NODE_ENV = originalEnvironment;
        consoleWarn.mockRestore();
      }
    });

    it('ignores openWithPayload() after the root unmounts and keeps the remounted root without payload', async () => {
      const handle = Dialog.createHandle<number>();
      const [mounted, setMounted] = createSignal(true);

      render(() => (
        <Show when={mounted()}>
          <Dialog.Root handle={handle}>
            {(state: NumberPayload) => (
              <span data-testid="payload">{state.payload ?? 'No payload'}</span>
            )}
          </Dialog.Root>
        </Show>
      ));
      act(() => setMounted(false));

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        handle.openWithPayload(8);
        expect(
          consoleWarn.mock.calls.filter(
            ([message]) =>
              typeof message === 'string' &&
              message.includes('openWithPayload() was called while no root using this handle'),
          ),
        ).toHaveLength(1);
      } finally {
        consoleWarn.mockRestore();
      }
      expect(handle.isOpen).toBe(false);

      act(() => setMounted(true));
      expect(handle.isOpen).toBe(false);
      expect(screen.getByTestId('payload').textContent).toBe('No payload');
    });

    it('attaches a fresh root store when the handle prop changes to a previously dirtied handle', async () => {
      const handleA = Dialog.createHandle<number>();
      const handleB = Dialog.createHandle<number>();

      function App() {
        const [phase, setPhase] = createSignal<'dirty' | 'main'>('dirty');
        const [handle, setHandle] = createSignal(handleA);

        return (
          <Show
            when={phase() === 'main'}
            fallback={
              <Dialog.Root handle={handleB}>
                {(state: NumberPayload) => (
                  <>
                    <span data-testid="dirty-payload">{state.payload ?? 'No payload'}</span>
                    <Dialog.Portal>
                      <Dialog.Popup>
                        Dirty dialog
                        <button type="button" onClick={() => setPhase('main')}>
                          Unmount dirty root
                        </button>
                      </Dialog.Popup>
                    </Dialog.Portal>
                  </>
                )}
              </Dialog.Root>
            }
          >
            <Dialog.Trigger handle={handle()} id="trigger" payload={1}>
              Trigger
            </Dialog.Trigger>
            <button type="button" onClick={() => setHandle(handleB)}>
              Switch to handle B
            </button>
            <Dialog.Root handle={handle()}>
              {(state: NumberPayload) => (
                <>
                  <span data-testid="payload">{state.payload ?? 'No payload'}</span>
                  <Dialog.Portal>
                    <Dialog.Popup>Dialog Content</Dialog.Popup>
                  </Dialog.Portal>
                </>
              )}
            </Dialog.Root>
          </Show>
        );
      }

      render(() => <App />);

      act(() => handleB.openWithPayload(8));
      await waitFor(() => {
        expect(screen.getByText('Dirty dialog')).toBeVisible();
      });
      expect(screen.getByTestId('dirty-payload').textContent).toBe('8');

      await click(screen.getByRole('button', { name: 'Unmount dirty root' }));
      expect(handleB.isOpen).toBe(false);
      expect(screen.queryByRole('dialog')).toBe(null);
      expect(screen.getByTestId('payload').textContent).toBe('No payload');

      await click(screen.getByRole('button', { name: 'Switch to handle B' }));
      expect(handleB.isOpen).toBe(false);
      expect(screen.queryByRole('dialog')).toBe(null);
      expect(screen.getByTestId('payload').textContent).toBe('No payload');

      const trigger = screen.getByRole('button', { name: 'Trigger' });
      await click(trigger);

      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });
      expect(screen.getByTestId('payload').textContent).toBe('1');
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });
    it('keeps a handle-backed dialog open and controllable across handle swaps on a live root', async () => {
      const handleA = Dialog.createHandle();
      const handleB = Dialog.createHandle();

      function App() {
        const [handle, setHandle] = createSignal(handleA);

        return (
          <>
            <Dialog.Trigger handle={handle()} id="trigger">
              Trigger
            </Dialog.Trigger>
            <button type="button" onClick={() => setHandle(handleA)}>
              Use handle A
            </button>
            <button type="button" onClick={() => setHandle(handleB)}>
              Use handle B
            </button>
            <Dialog.Root handle={handle()} modal={false} disablePointerDismissal>
              <Dialog.Portal>
                <Dialog.Popup>Dialog Content</Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        );
      }

      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      await click(trigger);
      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });

      // The store is owned by the Root, so swapping the handle re-attaches it without resetting state.
      await click(screen.getByRole('button', { name: 'Use handle B' }));
      expect(screen.getByText('Dialog Content')).toBeVisible();
      expect(handleB.isOpen).toBe(true);
      expect(handleA.isOpen).toBe(false);
      await waitFor(() => {
        expect(trigger.getAttribute('aria-controls')).toBe(
          screen.getByRole('dialog').getAttribute('id'),
        );
      });

      // Swapping back to a previously-attached handle keeps working (no stale registrations).
      await click(screen.getByRole('button', { name: 'Use handle A' }));
      expect(screen.getByText('Dialog Content')).toBeVisible();
      expect(handleA.isOpen).toBe(true);
      expect(handleB.isOpen).toBe(false);

      // The currently-attached handle controls the live dialog.
      act(() => handleA.close());
      await waitFor(() => {
        expect(screen.queryByText('Dialog Content')).toBe(null);
      });
    });
    it('attaches and detaches a handle when the prop toggles on a live root', async () => {
      const handle = Dialog.createHandle();
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      function App() {
        const [attached, setAttached] = createSignal(false);

        return (
          <>
            <Dialog.Trigger handle={handle} id="trigger">
              Trigger
            </Dialog.Trigger>
            <button type="button" onClick={() => setAttached((value) => !value)}>
              Toggle handle
            </button>
            <Dialog.Root
              handle={attached() ? handle : undefined}
              modal={false}
              disablePointerDismissal
            >
              <Dialog.Portal>
                <Dialog.Popup>Dialog Content</Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        );
      }

      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      act(() => handle.open('trigger'));
      expect(handle.isOpen).toBe(false);
      expect(screen.queryByRole('dialog')).toBe(null);

      await click(screen.getByRole('button', { name: 'Toggle handle' }));
      act(() => handle.open('trigger'));

      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });
      expect(trigger.getAttribute('aria-controls')).toBe(
        screen.getByRole('dialog').getAttribute('id'),
      );

      act(() => handle.close());
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });

      await click(screen.getByRole('button', { name: 'Toggle handle' }));
      act(() => handle.open('trigger'));
      expect(handle.isOpen).toBe(false);
      expect(screen.queryByRole('dialog')).toBe(null);

      const detachedWarnings = consoleWarn.mock.calls.filter(
        ([message]) =>
          typeof message === 'string' && message.includes('no root using this handle is mounted'),
      );
      consoleWarn.mockRestore();
      expect(detachedWarnings).toHaveLength(2);
    });

    it('associates the requested trigger when opened by id in the same commit a root attaches', async () => {
      const handle = Dialog.createHandle<number>();

      function OpenOnMount() {
        // Solid: runs when the initial render settles, with the root attached.
        onSettled(() => {
          handle.open('trigger');
        });
        return null;
      }

      render(() => (
        <>
          <Dialog.Trigger handle={handle} id="other" payload={9}>
            Other
          </Dialog.Trigger>
          <Dialog.Trigger handle={handle} id="trigger" payload={5}>
            Trigger
          </Dialog.Trigger>
          <Dialog.Root handle={handle}>
            {(state: NumberPayload) => (
              <>
                <span data-testid="payload">{state.payload ?? 'No payload'}</span>
                <Dialog.Portal>
                  <Dialog.Popup>Dialog Content</Dialog.Popup>
                </Dialog.Portal>
              </>
            )}
          </Dialog.Root>
          <OpenOnMount />
        </>
      ));

      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });

      // The requested trigger is associated (ARIA + its own payload), not the other detached trigger.
      const requestedTrigger = screen.getByRole('button', { name: 'Trigger', hidden: true });
      const otherTrigger = screen.getByRole('button', { name: 'Other', hidden: true });
      expect(requestedTrigger).toHaveAttribute('aria-expanded', 'true');
      expect(requestedTrigger.getAttribute('aria-controls')).toBe(
        screen.getByRole('dialog').getAttribute('id'),
      );
      expect(otherTrigger).not.toHaveAttribute('aria-controls');
      expect(screen.getByTestId('payload').textContent).toBe('5');
    });

    describe('multiple roots sharing one handle', () => {
      // Fake timers so the deferred overlap check only runs when ticked, after the handoff settles.
      beforeEach(() => {
        vi.useFakeTimers();
      });
      afterEach(() => {
        vi.useRealTimers();
      });

      const overlapWarned = (consoleWarn: { mock: { calls: unknown[][] } }) =>
        consoleWarn.mock.calls.some(
          ([message]: unknown[]) =>
            typeof message === 'string' && message.includes('more than one mounted root'),
        );

      type Phase = 'outgoing' | 'overlap' | 'incoming';

      function renderTransitioningRoots(handle: DialogHandle) {
        const [phase, setPhase] = createSignal<Phase>('outgoing');
        render(() => (
          <>
            <Show when={phase() === 'outgoing' || phase() === 'overlap'}>
              <Dialog.Root handle={handle}>
                <Dialog.Portal>
                  <Dialog.Popup>Outgoing</Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Show>
            <Show when={phase() === 'overlap' || phase() === 'incoming'}>
              <Dialog.Root handle={handle}>
                <Dialog.Portal>
                  <Dialog.Popup>Incoming</Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Show>
          </>
        ));
        return (next: Phase) => act(() => setPhase(next));
      }

      it('does not warn when one root replaces another during a route transition', async () => {
        const handle = Dialog.createHandle();
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const setPhase = renderTransitioningRoots(handle);
        // The incoming root mounts while the outgoing one is still mounted (overlap)...
        setPhase('overlap');
        // ...then the outgoing root unmounts, completing a clean handoff, all before the deferred
        // check runs.
        setPhase('incoming');

        vi.advanceTimersByTime(20);

        expect(overlapWarned(consoleWarn)).toBe(false);
        consoleWarn.mockRestore();
      });
      it('keeps the newer root attached after the older root unmounts', async () => {
        const handle = Dialog.createHandle();

        const setPhase = renderTransitioningRoots(handle);
        setPhase('overlap');
        setPhase('incoming');

        vi.advanceTimersByTime(20);

        act(() => handle.open(null));

        expect(screen.getByText('Incoming')).toBeVisible();
        expect(screen.queryByText('Outgoing')).toBe(null);
        expect(handle.isOpen).toBe(true);
      });
      it('restores control to the previous root when a newer overlapping root detaches', async () => {
        const handle = Dialog.createHandle();
        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const setPhase = renderTransitioningRoots(handle);
        // The incoming root mounts while the outgoing one is still mounted (overlap)...
        setPhase('overlap');
        // ...then the transition is canceled: the newer (incoming) root unmounts first while the
        // older (outgoing) root stays mounted.
        setPhase('outgoing');

        vi.advanceTimersByTime(20);

        // The still-mounted outgoing root regains control of the handle instead of being left inert.
        act(() => handle.open(null));

        expect(screen.getByText('Outgoing')).toBeVisible();
        expect(screen.queryByText('Incoming')).toBe(null);
        expect(handle.isOpen).toBe(true);
        // A canceled transient overlap should not warn.
        expect(overlapWarned(consoleWarn)).toBe(false);
        consoleWarn.mockRestore();
      });
    });
  });

  describe('multiple triggers within Root', () => {
    it('keeps the payload reactive', async () => {
      function App() {
        const [payloads, setPayloads] = createSignal([1, 2]);

        return (
          <div>
            <Dialog.Root>
              {(state: NumberPayload) => (
                <>
                  <Dialog.Trigger id="trigger-1" payload={payloads()[0]}>
                    Dialog 1
                  </Dialog.Trigger>
                  <Dialog.Trigger id="trigger-2" payload={payloads()[1]}>
                    Dialog 2
                  </Dialog.Trigger>

                  <Dialog.Portal>
                    <Dialog.Popup>
                      <span data-testid="content">{state.payload}</span>
                      <button type="button" onClick={() => setPayloads([8, 16])}>
                        Update payloads
                      </button>
                    </Dialog.Popup>
                  </Dialog.Portal>
                </>
              )}
            </Dialog.Root>
          </div>
        );
      }

      render(() => <App />);

      const trigger1 = screen.getByRole('button', { name: 'Dialog 1' });
      await click(trigger1);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('1');
      });

      const updateButton = screen.getByRole('button', { name: 'Update payloads' });
      await click(updateButton);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('8');
      });
    });
  });

  describe('multiple detached triggers', () => {
    it('attaches fresh root state when the root remounts after being unmounted while open', async () => {
      const testDialog = Dialog.createHandle();

      function App() {
        const [mounted, setMounted] = createSignal(true);

        return (
          <div>
            <Dialog.Trigger handle={testDialog} id="trigger-1">
              Trigger 1
            </Dialog.Trigger>
            <Dialog.Trigger handle={testDialog} id="trigger-2">
              Trigger 2
            </Dialog.Trigger>
            <Show when={!mounted()}>
              <button type="button" onClick={() => setMounted(true)}>
                Remount root
              </button>
            </Show>

            <Show when={mounted()}>
              <Dialog.Root handle={testDialog}>
                <Dialog.Portal>
                  <Dialog.Popup>
                    Dialog Content
                    <button type="button" onClick={() => setMounted(false)}>
                      Unmount root
                    </button>
                  </Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Show>
          </div>
        );
      }

      render(() => <App />);
      const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      await click(trigger1);
      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });

      await click(screen.getByRole('button', { name: 'Unmount root' }));
      expect(screen.queryByText('Dialog Content')).toBe(null);

      await click(screen.getByRole('button', { name: 'Remount root' }));
      expect(screen.queryByText('Dialog Content')).toBe(null);
      await waitFor(() => {
        expect(trigger1).toHaveAttribute('aria-expanded', 'false');
      });

      await click(trigger1);
      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });

      expect(trigger1).toHaveAttribute('aria-expanded', 'true');
      expect(trigger1.getAttribute('aria-controls')).toBe(
        screen.getByRole('dialog').getAttribute('id'),
      );
      expect(trigger2).toHaveAttribute('aria-expanded', 'false');
    });

    it('resets stale payload when a handle-backed root remounts', async () => {
      const testDialog = Dialog.createHandle<number>();

      function App() {
        const [mounted, setMounted] = createSignal(true);

        return (
          <div>
            <Show when={!mounted()}>
              <button type="button" onClick={() => setMounted(true)}>
                Remount root
              </button>
            </Show>

            <Show when={mounted()}>
              <Dialog.Root handle={testDialog}>
                {(state: NumberPayload) => (
                  <>
                    <span data-testid="payload">{state.payload ?? 'No payload'}</span>
                    <Dialog.Portal>
                      <Dialog.Popup>
                        Dialog Content
                        <button type="button" onClick={() => setMounted(false)}>
                          Unmount root
                        </button>
                      </Dialog.Popup>
                    </Dialog.Portal>
                  </>
                )}
              </Dialog.Root>
            </Show>
          </div>
        );
      }

      render(() => <App />);

      expect(screen.getByTestId('payload').textContent).toBe('No payload');

      act(() => testDialog.openWithPayload(8));
      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });
      expect(screen.getByTestId('payload').textContent).toBe('8');

      await click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Unmount root' }),
      );
      expect(screen.queryByTestId('payload')).toBe(null);

      await click(screen.getByRole('button', { name: 'Remount root' }));
      expect(screen.queryByRole('dialog')).toBe(null);
      expect(screen.getByTestId('payload').textContent).toBe('No payload');
    });
    it('notifies persistent detached triggers after attaching fresh root state on remount', async () => {
      const testDialog = Dialog.createHandle();

      function HeaderTrigger() {
        return (
          <Dialog.Trigger handle={testDialog} id="trigger">
            Trigger
          </Dialog.Trigger>
        );
      }

      function RouteRoot() {
        const [mounted, setMounted] = createSignal(true);

        return (
          <>
            <Show when={!mounted()}>
              <button type="button" onClick={() => setMounted(true)}>
                Remount root
              </button>
            </Show>

            <Show when={mounted()}>
              <Dialog.Root handle={testDialog}>
                <Dialog.Portal>
                  <Dialog.Popup>
                    Dialog Content
                    <button type="button" onClick={() => setMounted(false)}>
                      Unmount root
                    </button>
                  </Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Show>
          </>
        );
      }

      render(() => (
        <>
          <HeaderTrigger />
          <RouteRoot />
        </>
      ));
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      await click(trigger);
      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger.getAttribute('aria-controls')).toBe(
        screen.getByRole('dialog').getAttribute('id'),
      );

      await click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Unmount root' }),
      );
      expect(screen.queryByText('Dialog Content')).toBe(null);

      await click(screen.getByRole('button', { name: 'Remount root' }));
      expect(screen.queryByText('Dialog Content')).toBe(null);

      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
      });
      expect(trigger).not.toHaveAttribute('aria-controls');
    });

    it('resets stale controlled open state when a handle-backed root remounts uncontrolled', async () => {
      const testDialog = Dialog.createHandle();

      function App() {
        const [mode, setMode] = createSignal<'controlled' | 'unmounted' | 'uncontrolled'>(
          'controlled',
        );

        return (
          <div>
            <Dialog.Trigger handle={testDialog} id="trigger">
              Trigger
            </Dialog.Trigger>
            <button type="button" onClick={() => setMode('unmounted')}>
              Unmount root
            </button>
            <Show when={mode() === 'unmounted'}>
              <button type="button" onClick={() => setMode('uncontrolled')}>
                Remount uncontrolled root
              </button>
            </Show>

            <Show when={mode() === 'controlled'}>
              <Dialog.Root handle={testDialog} open triggerId="trigger">
                <Dialog.Portal>
                  <Dialog.Popup>
                    Dialog Content
                    <button type="button" onClick={() => setMode('unmounted')}>
                      Unmount root
                    </button>
                  </Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Show>

            <Show when={mode() === 'uncontrolled'}>
              <Dialog.Root handle={testDialog}>
                <Dialog.Portal>
                  <Dialog.Popup>Dialog Content</Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Show>
          </div>
        );
      }

      render(() => <App />);

      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });

      await click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Unmount root' }),
      );
      expect(screen.queryByText('Dialog Content')).toBe(null);

      await click(screen.getByRole('button', { name: 'Remount uncontrolled root' }));
      expect(screen.queryByText('Dialog Content')).toBe(null);
    });

    it('does not warn when a handle-backed root remounts controlled after being uncontrolled', async () => {
      const testDialog = Dialog.createHandle();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        function App() {
          const [mode, setMode] = createSignal<'uncontrolled' | 'unmounted' | 'controlled'>(
            'uncontrolled',
          );

          return (
            <div>
              <Dialog.Trigger handle={testDialog} id="trigger">
                Trigger
              </Dialog.Trigger>
              <button type="button" onClick={() => setMode('unmounted')}>
                Unmount root
              </button>
              <Show when={mode() === 'unmounted'}>
                <button type="button" onClick={() => setMode('controlled')}>
                  Remount controlled root
                </button>
              </Show>

              <Show when={mode() === 'uncontrolled'}>
                <Dialog.Root handle={testDialog}>
                  <Dialog.Portal>
                    <Dialog.Popup>Dialog Content</Dialog.Popup>
                  </Dialog.Portal>
                </Dialog.Root>
              </Show>

              <Show when={mode() === 'controlled'}>
                <Dialog.Root handle={testDialog} open triggerId="trigger">
                  <Dialog.Portal>
                    <Dialog.Popup>Dialog Content</Dialog.Popup>
                  </Dialog.Portal>
                </Dialog.Root>
              </Show>
            </div>
          );
        }

        render(() => <App />);

        await click(screen.getByRole('button', { name: 'Unmount root' }));
        expect(screen.queryByText('Dialog Content')).toBe(null);

        await click(screen.getByRole('button', { name: 'Remount controlled root' }));
        await waitFor(() => {
          expect(screen.getByText('Dialog Content')).toBeVisible();
        });

        expect(
          consoleError.mock.calls.some(([message]) => {
            return (
              typeof message === 'string' &&
              message.includes('controlled state of openProp') &&
              message.includes('controlled')
            );
          }),
        ).toBe(false);
      } finally {
        consoleError.mockRestore();
      }
    });

    it('keeps ARIA controls in sync when a detached handle is recreated while open', async () => {
      const [handle, setHandle] = createSignal(Dialog.createHandle());

      function DetachedTriggerTest(props: { handle: DialogHandle }) {
        return (
          <>
            <Dialog.Trigger id="trigger" handle={props.handle}>
              Trigger
            </Dialog.Trigger>
            <Dialog.Root handle={props.handle} open triggerId="trigger" modal={false}>
              <Dialog.Portal>
                <Dialog.Popup data-testid="popup">Dialog Content</Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        );
      }

      render(() => <DetachedTriggerTest handle={handle()} />);

      let trigger = screen.getByRole('button', { name: 'Trigger' });
      let popup = await screen.findByTestId('popup');

      await waitFor(() => {
        expect(trigger.getAttribute('aria-controls')).toBe(popup.getAttribute('id'));
      });

      act(() => setHandle(Dialog.createHandle()));

      trigger = screen.getByRole('button', { name: 'Trigger' });
      popup = await screen.findByTestId('popup');

      await waitFor(() => {
        expect(trigger.getAttribute('aria-controls')).toBe(popup.getAttribute('id'));
      });
    });

    it('keeps the payload reactive', async () => {
      type NumberAccessorPayload = { payload: (() => number) | undefined };
      const testDialog = Dialog.createHandle<() => number>();
      function Triggers() {
        // Setting up triggers in a separate component so payload is in their local state
        // and updating it does not cause the Dialog.Root to re-render automatically.
        // This verifies that the payload is reactive and not only set on mount or on trigger click.
        const [payloads, setPayloads] = createSignal([1, 2]);

        return (
          <div>
            <Dialog.Trigger id="trigger-1" payload={() => payloads()[0]} handle={testDialog}>
              Dialog 1
            </Dialog.Trigger>
            <Dialog.Trigger id="trigger-2" payload={() => payloads()[1]} handle={testDialog}>
              Dialog 2
            </Dialog.Trigger>
            <button type="button" onClick={() => setPayloads([8, 16])}>
              Update payloads
            </button>
          </div>
        );
      }

      function App() {
        return (
          <div>
            <Triggers />
            <Dialog.Root modal={false} disablePointerDismissal={true} handle={testDialog}>
              {(state: NumberAccessorPayload) => (
                <Dialog.Portal>
                  <Dialog.Popup>
                    <span data-testid="content">{state.payload?.()}</span>
                  </Dialog.Popup>
                </Dialog.Portal>
              )}
            </Dialog.Root>
          </div>
        );
      }

      render(() => <App />);

      const trigger1 = screen.getByRole('button', { name: 'Dialog 1' });
      await click(trigger1);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('1');
      });

      const updateButton = screen.getByRole('button', { name: 'Update payloads' });
      await click(updateButton);
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('8');
      });
    });
    it('closes a non-modal dialog with Escape from an inactive detached trigger', async () => {
      const testDialog = Dialog.createHandle();
      render(() => (
        <>
          <Dialog.Trigger handle={testDialog}>Trigger 1</Dialog.Trigger>
          <Dialog.Trigger handle={testDialog}>Trigger 2</Dialog.Trigger>
          <Dialog.Root handle={testDialog} modal={false}>
            <Dialog.Portal>
              <Dialog.Popup>Dialog Content</Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </>
      ));

      await click(screen.getByRole('button', { name: 'Trigger 1' }));
      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });

      const inactiveTrigger = screen.getByRole('button', { name: 'Trigger 2' });
      act(() => inactiveTrigger.focus());
      await keyboard('{Escape}');

      await waitFor(() => {
        expect(screen.queryByText('Dialog Content')).toBe(null);
      });
    });
  });

  describe('imperative actions on the handle', () => {
    it('associates an imperative open-by-id with a persistent detached trigger after the root remounts', async () => {
      const dialog = Dialog.createHandle<number>();

      function App() {
        const [mounted, setMounted] = createSignal(true);

        return (
          <div>
            <Dialog.Trigger handle={dialog} id="trigger" payload={7}>
              Trigger
            </Dialog.Trigger>
            <Show when={!mounted()}>
              <button type="button" onClick={() => setMounted(true)}>
                Remount root
              </button>
            </Show>
            <Show when={mounted()}>
              <Dialog.Root handle={dialog}>
                {(state: { payload: number | undefined }) => (
                  <>
                    <span data-testid="payload">{state.payload ?? 'No payload'}</span>
                    <Dialog.Portal>
                      <Dialog.Popup>
                        Dialog Content
                        <button type="button" onClick={() => setMounted(false)}>
                          Unmount root
                        </button>
                      </Dialog.Popup>
                    </Dialog.Portal>
                  </>
                )}
              </Dialog.Root>
            </Show>
          </div>
        );
      }

      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      act(() => dialog.open('trigger'));
      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger.getAttribute('aria-controls')).toBe(
        screen.getByRole('dialog').getAttribute('id'),
      );
      expect(screen.getByTestId('payload').textContent).toBe('7');

      await click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Unmount root' }),
      );
      expect(screen.queryByRole('dialog')).toBe(null);

      await click(screen.getByRole('button', { name: 'Remount root' }));
      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
      });

      // The trigger stayed mounted across the remount, so an imperative open-by-id must still
      // associate it (ARIA + payload), not open unassociated.
      act(() => dialog.open('trigger'));
      await waitFor(() => {
        expect(screen.getByText('Dialog Content')).toBeVisible();
      });
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger.getAttribute('aria-controls')).toBe(
        screen.getByRole('dialog').getAttribute('id'),
      );
      expect(screen.getByTestId('payload').textContent).toBe('7');
    });
    it('stops resolving a handle-A trigger after the root switches to handle B', async () => {
      const handleA = Dialog.createHandle<number>();
      const handleB = Dialog.createHandle<number>();
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        function App() {
          const [handle, setHandle] = createSignal(handleA);
          return (
            <div>
              <Dialog.Trigger handle={handleA} id="a" payload={1}>
                A trigger
              </Dialog.Trigger>
              <button type="button" onClick={() => setHandle(handleB)}>
                Switch root to B
              </button>
              <Dialog.Root handle={handle()} modal={false} disablePointerDismissal>
                <Dialog.Portal>
                  <Dialog.Popup>Dialog Content</Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </div>
          );
        }

        render(() => <App />);
        const aTrigger = screen.getByRole('button', { name: 'A trigger' });

        // Positive control: while the root is on handle A, opening by the A-trigger's id associates it.
        act(() => handleA.open('a'));
        await waitFor(() => {
          expect(screen.getByText('Dialog Content')).toBeVisible();
        });
        expect(aTrigger).toHaveAttribute('aria-expanded', 'true');
        act(() => handleA.close());
        await waitFor(() => {
          expect(screen.queryByText('Dialog Content')).toBe(null);
        });

        // The A-trigger stays mounted on handle A; only the root moves to handle B.
        await click(screen.getByRole('button', { name: 'Switch root to B' }));

        // Handle B's root must no longer resolve the handle-A trigger: the trigger followed its own
        // handle's store off the root's store, so open-by-id finds nothing and warns.
        consoleWarn.mockClear();
        act(() => handleB.open('a'));
        await waitFor(() => {
          expect(screen.getByText('Dialog Content')).toBeVisible();
        });
        expect(aTrigger).toHaveAttribute('aria-expanded', 'false');
        expect(
          consoleWarn.mock.calls.some(
            ([message]) => typeof message === 'string' && message.includes('No trigger found'),
          ),
        ).toBe(true);
      } finally {
        consoleWarn.mockRestore();
      }
    });

    it('does not associate the only rendered trigger when opened with a payload', async () => {
      const dialog = Dialog.createHandle<string>();
      render(() => (
        <div>
          <Dialog.Trigger handle={dialog} id="trigger" payload="from trigger">
            Trigger
          </Dialog.Trigger>
          <Dialog.Root handle={dialog}>
            {(state: { payload: string | undefined }) => (
              <Dialog.Portal>
                <Dialog.Popup data-testid="content">{state.payload}</Dialog.Popup>
              </Dialog.Portal>
            )}
          </Dialog.Root>
        </div>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger' });

      act(() => dialog.openWithPayload('from openWithPayload'));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBe(null);
      });

      expect(screen.getByTestId('content').textContent).toBe('from openWithPayload');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).not.toHaveAttribute('aria-controls');
      expect(trigger).not.toHaveAttribute('data-popup-open');

      act(() => dialog.close());
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });

      // Opening through the trigger afterwards still associates it and forwards its payload.
      await click(trigger);
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBe(null);
      });
      expect(screen.getByTestId('content').textContent).toBe('from trigger');
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger.getAttribute('aria-controls')).toBe(
        screen.getByRole('dialog').getAttribute('id'),
      );
    });

    it('does not let a trigger that mounts while open replace the programmatic payload', async () => {
      const dialog = Dialog.createHandle<string>();
      const [showTrigger, setShowTrigger] = createSignal(false);

      render(() => (
        <div>
          <Show when={showTrigger()}>
            <Dialog.Trigger handle={dialog} id="trigger" payload="from trigger">
              Trigger
            </Dialog.Trigger>
          </Show>
          <Dialog.Root handle={dialog}>
            {(state: { payload: string | undefined }) => (
              <Dialog.Portal>
                <Dialog.Popup data-testid="content">{state.payload}</Dialog.Popup>
              </Dialog.Portal>
            )}
          </Dialog.Root>
        </div>
      ));

      act(() => dialog.openWithPayload('from openWithPayload'));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBe(null);
      });
      expect(screen.getByTestId('content').textContent).toBe('from openWithPayload');

      act(() => setShowTrigger(true));

      expect(screen.getByTestId('content').textContent).toBe('from openWithPayload');
      // The modal dialog hides the rest of the page from the accessibility tree.
      const trigger = screen.getByRole('button', { name: 'Trigger', hidden: true });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).not.toHaveAttribute('aria-controls');
    });

    it('keeps the programmatic payload when a controlled dialog declines a close request', async () => {
      const dialog = Dialog.createHandle<string>();
      const [showTrigger, setShowTrigger] = createSignal(false);

      function App() {
        const [open, setOpen] = createSignal(false);

        return (
          <div>
            <Show when={showTrigger()}>
              <Dialog.Trigger handle={dialog} id="trigger" payload="from trigger">
                Trigger
              </Dialog.Trigger>
            </Show>
            <Dialog.Root
              handle={dialog}
              open={open()}
              onOpenChange={(nextOpen) => {
                // Accept opens, but keep the dialog open on close requests.
                if (nextOpen) {
                  setOpen(true);
                }
              }}
            >
              {(state: { payload: string | undefined }) => (
                <Dialog.Portal>
                  <Dialog.Popup data-testid="content">{state.payload}</Dialog.Popup>
                </Dialog.Portal>
              )}
            </Dialog.Root>
          </div>
        );
      }

      render(() => <App />);

      act(() => dialog.openWithPayload('from openWithPayload'));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBe(null);
      });

      // The close request is declined, so the dialog stays open without a trigger.
      act(() => dialog.close());
      expect(screen.queryByRole('dialog')).not.toBe(null);
      expect(dialog.isOpen).toBe(true);

      act(() => setShowTrigger(true));

      expect(screen.getByTestId('content').textContent).toBe('from openWithPayload');
      const trigger = screen.getByRole('button', { name: 'Trigger', hidden: true });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).not.toHaveAttribute('aria-controls');
    });
  });

  detachedTriggersConformanceTests({
    createHandle: Dialog.createHandle,
    Root: Dialog.Root,
    Trigger: Dialog.Trigger,
    Portal: Dialog.Portal,
    Popup: Dialog.Popup,
    Close: Dialog.Close,
    openInteractions: ['click'],
    ariaExpanded: true,
    throwOnMissingTrigger: false,
  });
});
