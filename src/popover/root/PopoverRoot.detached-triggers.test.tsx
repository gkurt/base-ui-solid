// Port of packages/react/src/popover/root/PopoverRoot.detached-triggers.test.tsx
// Port of packages/react/test/detachedTriggersConformanceTests.tsx (the Popover config:
// `openInteractions: ['click']`, `ariaExpanded: true`, `throwOnMissingTrigger: true`, with the
// Close and Viewport parts), inlined under `detached triggers conformance`.
//
// Solid: rewritten against `test-utils`; `act(fn)` becomes `fn(); flush()`, `setProps` becomes
// signals, handles are created outside the JSX (a JSX prop expression is a getter, so an inline
// `createHandle()` would create a new handle on every read), `{cond && <X />}` becomes `<Show>`,
// React `key` remounts become keyed `<Show>`, `useIsoLayoutEffect(fn, [])` becomes `onSettled`, and
// payload render functions read `arg.payload` where it renders. `StaleRefButton` reads its `ref`
// once at setup (Solid components run once, so every component "retains" the first ref).
// The `describe.skipIf(isJSDOM)` cases that only need events (no layout, no CSS animations) are
// ported, driven with `fireEvent` / `user-event`. A payload rendered as the Popup's only child is
// wrapped in a `<span>` (a lone text child of a part is read once, see PORTING.md).
// Dropped:
// - `beforeEach(resetBrowserPointer)`: browser-only (real pointer).
// - `{ strict: false }` render option: React StrictMode.
// - `does not re-render inactive triggers` keeps its cases, but in Solid a render function runs
//   once, so the counter only shows that the bystander trigger was not re-created.
// - 'multiple detached triggers': the six `trigger-change` instant cases (real CSS transitions,
//   `getAnimations()`) and 'keeps positioning correct when conditional triggers unmount and the
//   tree remounts' (real layout) are browser-only.
// - conformance: the `expectPositionerAlignedWith` layout checks (browser-only), 'resolves a
//   trigger still registered to the previous root during a transient overlap' (relies on React
//   committing two keyed Roots and a layout effect in one commit), 'drops a hover open pending when
//   the root mounts' (skipped upstream: Popover's `openInteractions` has no 'hover') and
//   'reparenting' (`skipIf(isJSDOM)`, moves a trigger between real DOM containers with the
//   browser pointer).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For, omit, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Popover } from '..';
import type { PopoverHandle } from '../store/PopoverHandle';
import { PATIENT_CLICK_THRESHOLD } from '../../internals/constants';
import { REASONS } from '../../internals/reasons';
import { detachedTriggersConformanceTests } from '../../../test/detachedTriggersConformanceTests';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

const clock = {
  tick(ms: number) {
    vi.advanceTimersByTime(ms);
    flush();
  },
  withFakeTimers() {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });
    afterEach(async () => {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    });
  },
};

describe('<Popover.Root />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  // Stands in for ref mergers like `@rc-component/util`'s `useComposeRef`, which retain the
  // callback they were first given.
  function StaleRefButton(
    props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
      ref?: (element: HTMLButtonElement) => void;
      nodeKey?: () => string;
    },
  ) {
    const staleRef = untrack(() => props.ref);
    const other = omit(props, 'ref', 'nodeKey');
    const button = () => <button {...other} ref={staleRef} />;
    if (!props.nodeKey) {
      return button();
    }
    return (
      <Show when={props.nodeKey()} keyed>
        {(_key) => button()}
      </Show>
    );
  }

  it('opens by trigger from a descendant layout effect on initial mount', async () => {
    const handle = Popover.createHandle();
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    function OpenOnMount() {
      onSettled(() => {
        handle.open('trigger');
      });
      return null;
    }

    render(() => (
      <Popover.Root handle={handle}>
        <Popover.Trigger id="trigger">Trigger</Popover.Trigger>
        <OpenOnMount />
      </Popover.Root>
    ));
    flush();

    const detachedWarned = consoleWarn.mock.calls.some(
      ([message]) =>
        typeof message === 'string' && message.includes('no root using this handle is mounted'),
    );
    consoleWarn.mockRestore();

    expect(detachedWarned).toBe(false);
    expect(handle.isOpen).toBe(true);
    expect(screen.getByRole('button', { name: 'Trigger' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('hands off hover between detached triggers when the rendered component retains a stale ref', async () => {
    const user = userEvent.setup();
    const handle = Popover.createHandle<number>();
    const fallbackStore = handle.store;

    render(() => (
      <>
        <For each={[1, 2]}>
          {(payload) => (
            <Popover.Trigger
              handle={handle}
              id={`trigger-${payload}`}
              payload={payload}
              openOnHover
              delay={0}
              // Forces the handoff path: without a close delay the popup just closes and reopens,
              // which works even when the trigger is registered on the wrong store.
              closeDelay={100}
              render={(props) => <StaleRefButton {...props} />}
            >
              Trigger {payload}
            </Popover.Trigger>
          )}
        </For>
        <Popover.Root handle={handle}>
          {(arg: { payload: number | undefined }) => (
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popup">
                  {/* Solid: a lone text child of a part is read once; the span keeps it live. */}
                  <span>{arg.payload}</span>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          )}
        </Popover.Root>
      </>
    ));

    expect(fallbackStore.context.triggerElements.size).toBe(0);
    expect(handle.store.context.triggerElements.size).toBe(2);

    await user.hover(screen.getByRole('button', { name: 'Trigger 1' }));
    await waitFor(() => {
      expect(screen.getByTestId('popup')).toHaveTextContent('1');
    });

    await user.hover(screen.getByRole('button', { name: 'Trigger 2' }));
    await waitFor(() => {
      expect(screen.getByTestId('popup')).toHaveTextContent('2');
    });
  });

  it('keeps registration on the attached store when a stale-ref component swaps its host node', async () => {
    const user = userEvent.setup();
    const handle = Popover.createHandle<number>();
    const fallbackStore = handle.store;

    function App() {
      const [nodeKey, setNodeKey] = createSignal('a');
      return (
        <>
          <button type="button" onClick={() => setNodeKey('b')}>
            Swap node
          </button>
          <Popover.Trigger
            handle={handle}
            id="trigger"
            payload={1}
            render={(props) => <StaleRefButton {...props} nodeKey={nodeKey} />}
          >
            Trigger
          </Popover.Trigger>
          <Popover.Root handle={handle}>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popup">Content</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </>
      );
    }

    render(() => <App />);

    const initialTrigger = screen.getByRole('button', { name: 'Trigger' });
    expect(fallbackStore.context.triggerElements.size).toBe(0);
    expect(handle.store.context.triggerElements.getById('trigger')).toBe(initialTrigger);

    // Replacing the host node re-fires the retained ref callback after the migration.
    await user.click(screen.getByRole('button', { name: 'Swap node' }));
    flush();

    const swappedTrigger = screen.getByRole('button', { name: 'Trigger' });
    // Guards the setup: without a real host swap the rest of the test proves nothing.
    expect(swappedTrigger).not.toBe(initialTrigger);
    expect(initialTrigger.isConnected).toBe(false);
    expect(fallbackStore.context.triggerElements.size).toBe(0);
    expect(handle.store.context.triggerElements.getById('trigger')).toBe(swappedTrigger);

    // `open()` searches attached stores first, so a registration left on the wrong store would
    // anchor the popup to the removed node.
    handle.open('trigger');
    flush();

    await waitFor(() => {
      expect(screen.getByTestId('popup')).toBeVisible();
    });
    expect(handle.store.state.activeTriggerElement).toBe(swappedTrigger);
  });

  it('does not detach the consumer ref when the handle attaches to a root', async () => {
    const handle = Popover.createHandle();
    const refCalls: (Element | null)[] = [];

    render(() => (
      <>
        <Popover.Trigger
          handle={handle}
          id="trigger"
          ref={(element: HTMLElement | null) => {
            refCalls.push(element);
          }}
        >
          Trigger
        </Popover.Trigger>
        <Popover.Root handle={handle}>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </>
    ));

    expect(handle.store.context.triggerElements.getById('trigger')).toBe(
      screen.getByRole('button', { name: 'Trigger' }),
    );
    // Migrating from the fallback store to the root's store must not churn the merged ref, which
    // would hand the consumer a spurious `null` and back.
    expect(refCalls).toEqual([screen.getByRole('button', { name: 'Trigger' })]);
  });

  describe('detached triggers conformance', () => {
    type Mode = 'contained' | 'detached';

    interface FixtureProps {
      mode: Mode;
      handle?: PopoverHandle<unknown> | undefined;
      triggerCount?: number;
      rootProps?: Record<string, any>;
      rootMounted?: boolean;
      rootFirst?: boolean;
      positionerProps?: Record<string, any>;
      withViewport?: boolean;
    }

    function Fixture(props: FixtureProps) {
      const detached = untrack(() => props.mode === 'detached');

      const triggers = () => (
        <For each={Array.from({ length: props.triggerCount ?? 2 }, (_, index) => index + 1)}>
          {(number) => (
            <Popover.Trigger
              handle={detached ? props.handle : undefined}
              id={`trigger-${number}`}
              data-testid={`trigger-${number}`}
              payload={number}
            >
              {`Trigger ${number}`}
            </Popover.Trigger>
          )}
        </For>
      );

      function renderPopup(arg: { payload: unknown }) {
        const content = () => <span data-testid="content">{String(arg.payload)}</span>;
        return (
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" {...props.positionerProps}>
              <Popover.Popup data-testid="popup">
                <Show when={props.withViewport} fallback={content()}>
                  <Popover.Viewport>{content()}</Popover.Viewport>
                </Show>
                <Popover.Close>Close popup</Popover.Close>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        );
      }

      const root = () => (
        <Show when={props.rootMounted ?? true}>
          <Popover.Root handle={detached ? props.handle : undefined} {...props.rootProps}>
            {(arg: { payload: unknown }) => (
              <>
                {!detached && triggers()}
                <span data-testid="root-payload">
                  {arg.payload === undefined ? 'No payload' : String(arg.payload)}
                </span>
                {renderPopup(arg)}
              </>
            )}
          </Popover.Root>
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

    function getTrigger(number: number) {
      return screen.getByTestId(`trigger-${number}`);
    }

    type OpenInteraction = 'click';
    const openInteractions: OpenInteraction[] = ['click'];
    const primaryInteraction = openInteractions[0];
    // Switching the active trigger must keep the popup mounted. Hover-opened popups close on
    // `mouseleave` before the next trigger is entered, so they switch with focus instead.
    const switchInteraction: OpenInteraction = primaryInteraction;

    type User = ReturnType<typeof userEvent.setup>;

    async function openWith(_interaction: OpenInteraction, user: User, trigger: HTMLElement) {
      await user.click(trigger);
      flush();
    }

    async function closeWith(_interaction: OpenInteraction, user: User) {
      await user.click(screen.getByText('Close popup'));
      flush();
    }

    async function switchTrigger(
      interaction: OpenInteraction,
      user: User,
      _from: HTMLElement,
      to: HTMLElement,
    ) {
      await openWith(interaction, user, to);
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

        // ariaExpanded: true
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
        const getHandle = () => (mode === 'detached' ? Popover.createHandle() : undefined);

        describe('multiple triggers', () => {
          it.each(openInteractions.map((interaction) => ({ interaction })))(
            'opens with any trigger on $interaction and marks only that trigger as active',
            async ({ interaction }) => {
              const user = userEvent.setup();
              const handle = getHandle();
              render(() => <Fixture mode={mode} handle={handle} triggerCount={3} />);

              expect(screen.queryByTestId('popup')).toBe(null);
              expectActiveTrigger(null, 3);

              for (const number of [1, 2, 3]) {
                const trigger = getTrigger(number);

                // eslint-disable-next-line no-await-in-loop
                await openWith(interaction, user, trigger);
                // eslint-disable-next-line no-await-in-loop
                await waitForPopupOpen();
                expectActiveTrigger(number, 3);

                // eslint-disable-next-line no-await-in-loop
                await closeWith(interaction, user);
                // eslint-disable-next-line no-await-in-loop
                await waitForPopupClosed();
                expectActiveTrigger(null, 3);
              }
            },
          );

          it('sets the payload of the active trigger and renders content based on it', async () => {
            const user = userEvent.setup();
            const handle = getHandle();
            render(() => <Fixture mode={mode} handle={handle} />);

            await openWith(primaryInteraction, user, getTrigger(1));
            await waitForContent('1');
            expect(screen.getByTestId('root-payload').textContent).toBe('1');

            await switchTrigger(primaryInteraction, user, getTrigger(1), getTrigger(2));
            await waitForContent('2');
            expect(screen.getByTestId('root-payload').textContent).toBe('2');
            expectActiveTrigger(2);
          });

          it('reports the trigger the popup was opened from for an Escape close', async () => {
            const user = userEvent.setup();
            const onOpenChange = vi.fn();
            const handle = getHandle();
            render(() => <Fixture mode={mode} handle={handle} rootProps={{ onOpenChange }} />);

            await openWith(primaryInteraction, user, getTrigger(2));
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

            await openWith(primaryInteraction, user, getTrigger(2));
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
            const user = userEvent.setup();
            const handle = getHandle();
            render(() => <Fixture mode={mode} handle={handle} />);

            await openWith(switchInteraction, user, getTrigger(1));
            await waitForContent('1');
            const popupElement = screen.getByTestId('popup');
            const positionerElement = screen.queryByTestId('positioner');

            await switchTrigger(switchInteraction, user, getTrigger(1), getTrigger(2));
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

          // The focus manager restarts for the new trigger without closing, so the return
          // focus queued for the previous trigger must not run.
          it('keeps focus in the popup when a controlled `triggerId` moves it to another trigger', async () => {
            const handle = getHandle();
            const [triggerId, setTriggerId] = createSignal('trigger-1');
            render(() => (
              <Fixture
                mode={mode}
                handle={handle}
                rootProps={{
                  open: true,
                  get triggerId() {
                    return triggerId();
                  },
                }}
              />
            ));
            await waitForContent('1');
            const close = screen.getByText('Close popup');
            close.focus();
            flush();
            expect(close).toHaveFocus();

            setTriggerId('trigger-2');
            flush();
            await waitForContent('2');
            await flushMicrotasks();

            expect(close).toHaveFocus();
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
                    positionerProps={{ side: 'bottom', align: 'start' }}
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

            await user.click(openTrigger1);
            flush();
            await waitForContent('1');
            expectActiveTrigger(1);

            await user.click(openTrigger2);
            flush();
            await waitForContent('2');
            expectActiveTrigger(2);

            await user.click(screen.getByText('Close popup'));
            flush();
            await waitForPopupClosed();
            // Focus returns to the element that opened the popup.
            await waitFor(() => {
              expect(openTrigger2).toHaveFocus();
            });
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
                    positionerProps={{ side: 'bottom', align: 'start' }}
                  />
                </div>
              );
            }

            render(() => <Controlled />);

            await openWith(primaryInteraction, user, getTrigger(1));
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

          it('does not leave an inline scale style on the popup after switching triggers', async () => {
            globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

            try {
              const user = userEvent.setup();
              const onOpenChange = vi.fn();
              const handle = getHandle();
              render(() => (
                <Fixture mode={mode} handle={handle} rootProps={{ onOpenChange }} withViewport />
              ));

              await openWith(switchInteraction, user, getTrigger(1));
              await waitForContent('1');

              await switchTrigger(switchInteraction, user, getTrigger(1), getTrigger(2));
              await waitForContent('2');

              // The trigger changed while the popup stayed open, rather than closing and reopening.
              expect(onOpenChange).toHaveBeenCalled();
              expect(onOpenChange.mock.calls.map(([open]) => open)).not.toContain(false);
              // An inline scale would override CSS transitions on the popup.
              expect(screen.getByTestId('popup').style.scale).toBe('');
            } finally {
              globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
            }
          });
        });
      },
    );

    describe('detached triggers', () => {
      describe('imperative actions on the handle', () => {
        it('opens by trigger id with its payload and closes', async () => {
          const handle = Popover.createHandle();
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
          const handle = Popover.createHandle();
          render(() => <Fixture mode="detached" handle={handle} />);

          expect(() => handle.open('missing')).toThrow(
            'was called with the trigger id "missing", but no matching trigger is registered',
          );
          expect(handle.isOpen).toBe(false);
        });
      });

      describe('root ownership', () => {
        it('ignores imperative calls while no root is attached and follows the root across remounts', async () => {
          const handle = Popover.createHandle();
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

        it('registers a detached trigger declared after the root', async () => {
          const user = userEvent.setup();
          const handle = Popover.createHandle();
          render(() => <Fixture mode="detached" handle={handle} rootFirst />);

          await openWith(primaryInteraction, user, getTrigger(2));
          await waitForContent('2');
          expectActiveTrigger(2);
        });
      });
    });
  });

  describe('does not re-render inactive triggers', () => {
    function renderPopover(
      options: {
        rootProps?: Popover.Root.Props;
        triggerProps?: Popover.Trigger.Props;
        popupChildren?: () => JSX.Element;
      } = {},
    ) {
      const user = userEvent.setup();
      const handle = Popover.createHandle();
      const inactiveTrigger = { renders: 0 };

      render(() => (
        <div>
          <Popover.Trigger handle={handle} id="trigger-1" {...options.triggerProps}>
            Trigger 1
          </Popover.Trigger>
          <Popover.Trigger handle={handle} id="trigger-2" {...options.triggerProps}>
            Trigger 2
          </Popover.Trigger>
          <Popover.Trigger
            handle={handle}
            id="trigger-3"
            {...options.triggerProps}
            render={(props) => {
              inactiveTrigger.renders += 1;
              return <button {...props} />;
            }}
          >
            Trigger 3
          </Popover.Trigger>
          <Popover.Root handle={handle} {...options.rootProps}>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popup">
                  Content
                  {options.popupChildren?.()}
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      ));

      inactiveTrigger.renders = 0;
      return {
        user,
        handle,
        inactiveTrigger,
        trigger: screen.getByRole('button', { name: 'Trigger 1' }),
        trigger2: screen.getByRole('button', { name: 'Trigger 2' }),
      };
    }

    async function expectOpenedBy(trigger: HTMLElement) {
      expect(await screen.findByTestId('popup')).not.toBe(null);
      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
      });
    }

    async function expectClosed(trigger: HTMLElement) {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    }

    it('when a click opens and closes the popup', async () => {
      const { user, inactiveTrigger, trigger } = renderPopover();

      async function openAndClose() {
        await user.click(trigger);
        flush();
        await expectOpenedBy(trigger);
        await user.click(trigger);
        flush();
        await expectClosed(trigger);
      }

      await openAndClose();
      await openAndClose();

      expect(inactiveTrigger.renders).toBe(0);
    });

    it('when a touch press opens and closes the popup', async () => {
      const { user, inactiveTrigger, trigger } = renderPopover();

      async function openAndClose() {
        await user.pointer({ keys: '[TouchA]', target: trigger });
        flush();
        await expectOpenedBy(trigger);
        await user.pointer({ keys: '[TouchA]', target: trigger });
        flush();
        await expectClosed(trigger);
      }

      await openAndClose();
      await openAndClose();

      expect(inactiveTrigger.renders).toBe(0);
    });

    it('when a modal popup closes from Popover.Close', async () => {
      const { user, inactiveTrigger, trigger } = renderPopover({
        rootProps: { modal: true },
        popupChildren: () => <Popover.Close>Close</Popover.Close>,
      });

      async function openAndClose() {
        await user.click(trigger);
        flush();
        await expectOpenedBy(trigger);
        await user.click(screen.getByRole('button', { name: 'Close' }));
        flush();
        await expectClosed(trigger);
      }

      await openAndClose();
      await openAndClose();

      expect(inactiveTrigger.renders).toBe(0);
    });

    it('when the popup moves to another trigger', async () => {
      const { user, inactiveTrigger, trigger, trigger2 } = renderPopover();

      await user.click(trigger);
      flush();
      await expectOpenedBy(trigger);
      await user.click(trigger2);
      flush();
      await expectOpenedBy(trigger2);
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).not.toHaveAttribute('data-pressed');
      expect(trigger2).toHaveAttribute('data-pressed');
      expect(trigger.previousElementSibling).toBe(null);
      expect(trigger2.previousElementSibling).toHaveAttribute('data-base-ui-focus-guard');
      expect(trigger2.nextElementSibling).toHaveAttribute('data-base-ui-focus-guard');
      await user.click(trigger2);
      flush();
      await expectClosed(trigger2);

      expect(inactiveTrigger.renders).toBe(0);
    });

    describe('with openOnHover', () => {
      clock.withFakeTimers();

      it('when a hover opens the popup', async () => {
        const { handle, inactiveTrigger, trigger } = renderPopover({
          triggerProps: { openOnHover: true, delay: 0, closeDelay: 0 },
        });

        async function openAndClose() {
          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger);
          await flushMicrotasks();
          expect(screen.queryByTestId('popup')).not.toBe(null);
          expect(trigger).toHaveAttribute('aria-expanded', 'true');

          // Covers the patient-click window ending while open.
          clock.tick(PATIENT_CLICK_THRESHOLD);
          fireEvent.mouseLeave(trigger);
          handle.close();
          flush();
          await flushMicrotasks();
          expect(screen.queryByTestId('popup')).toBe(null);
          expect(trigger).toHaveAttribute('aria-expanded', 'false');
        }

        await openAndClose();
        await openAndClose();

        expect(inactiveTrigger.renders).toBe(0);
      });

      it('when a press takes over a hover-opened popup', async () => {
        const { handle, inactiveTrigger, trigger } = renderPopover({
          triggerProps: { openOnHover: true, delay: 0, closeDelay: 0 },
        });

        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);
        await flushMicrotasks();
        expect(screen.queryByTestId('popup')).not.toBe(null);

        // A press inside the patient-click window keeps it open and changes the open reason.
        fireEvent.click(trigger);
        await flushMicrotasks();
        expect(trigger).toHaveAttribute('data-pressed');

        fireEvent.mouseLeave(trigger);
        handle.close();
        flush();
        await flushMicrotasks();
        expect(screen.queryByTestId('popup')).toBe(null);

        expect(inactiveTrigger.renders).toBe(0);
      });
    });
  });

  describe('after a prop-only reopen', () => {
    clock.withFakeTimers();

    it('keeps the popup open when the last hovered trigger is pressed', async () => {
      const handle = Popover.createHandle();
      const [open, setOpenState] = createSignal(false);

      function App() {
        return (
          <div>
            <Popover.Trigger handle={handle} id="trigger-1" openOnHover delay={0}>
              Trigger 1
            </Popover.Trigger>
            <Popover.Trigger handle={handle} id="trigger-2">
              Trigger 2
            </Popover.Trigger>
            <Popover.Root
              handle={handle}
              open={open()}
              onOpenChange={(nextOpen) => setOpenState(nextOpen)}
            >
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup data-testid="popup">Content</Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </div>
        );
      }

      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Trigger 1' });

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      await flushMicrotasks();
      expect(screen.queryByTestId('popup')).not.toBe(null);
      // End the hover's patient-click window so only the close-time reset keeps the click sticky.
      clock.tick(PATIENT_CLICK_THRESHOLD);

      setOpenState(false);
      flush();
      await flushMicrotasks();
      expect(screen.queryByTestId('popup')).toBe(null);

      setOpenState(true);
      flush();
      await flushMicrotasks();
      expect(screen.queryByTestId('popup')).not.toBe(null);

      fireEvent.click(trigger);
      await flushMicrotasks();
      expect(screen.queryByTestId('popup')).not.toBe(null);
    });
  });

  it('dismisses a keyboard-reopened popup on a virtual outside click after a touch session', async () => {
    const user = userEvent.setup();
    const handle = Popover.createHandle();
    render(() => (
      <>
        <button>Outside</button>
        <Popover.Trigger handle={handle} id="trigger">
          Trigger
        </Popover.Trigger>
        <Popover.Root handle={handle}>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-testid="popup">Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    await user.click(trigger);
    flush();
    const popup = await screen.findByTestId('popup');

    fireEvent.pointerDown(popup, { pointerType: 'touch', button: 0 });
    fireEvent.pointerUp(popup, { pointerType: 'touch', button: 0 });
    fireEvent.click(popup);
    await user.keyboard('[Escape]');
    flush();
    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });

    trigger.focus();
    flush();
    await user.keyboard('[Enter]');
    flush();
    await screen.findByTestId('popup');

    // Virtual clicks have no pointerdown to replace the previous session's touch type.
    fireEvent.click(screen.getByRole('button', { name: 'Outside' }), { detail: 0 });
    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });

  describe('multiple triggers within Root', () => {
    it('returns focus to the active trigger when opening programmatically from body focus', async () => {
      const user = userEvent.setup();

      function Test() {
        const [open, setOpen] = createSignal(false);
        const [activeTrigger, setActiveTrigger] = createSignal<string | null>(null);

        return (
          <>
            <Popover.Root
              open={open()}
              triggerId={activeTrigger()}
              onOpenChange={(nextOpen, details) => {
                setActiveTrigger(details.trigger?.id ?? null);
                setOpen(nextOpen);
              }}
            >
              <Popover.Trigger payload={1} id="trigger-1">
                Trigger 1
              </Popover.Trigger>
              <Popover.Trigger payload={2} id="trigger-2">
                Trigger 2
              </Popover.Trigger>

              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup>
                    <span data-testid="content">Content</span>
                    <Popover.Close>Close</Popover.Close>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>

            <button
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setOpen(true);
                setActiveTrigger('trigger-2');
              }}
            >
              Open Trigger 2 without focus
            </button>
          </>
        );
      }

      render(() => <Test />);

      const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      await user.click(trigger1);
      flush();
      await user.click(screen.getByRole('button', { name: 'Close' }));
      flush();
      await waitFor(() => {
        expect(trigger1).toHaveFocus();
      });

      trigger1.blur();
      flush();
      expect(document.body).toHaveFocus();

      await user.click(screen.getByRole('button', { name: 'Open Trigger 2 without focus' }));
      flush();
      await waitFor(() => {
        expect(screen.getByTestId('content')).toBeVisible();
      });

      await user.click(screen.getByRole('button', { name: 'Close' }));
      flush();
      await waitFor(() => {
        expect(trigger2).toHaveFocus();
      });
    });

    it('returns focus to the previous element when the trigger unmounts while open', async () => {
      const user = userEvent.setup();

      function Test() {
        const [open, setOpen] = createSignal(false);
        const [showTrigger, setShowTrigger] = createSignal(true);

        return (
          <>
            <button type="button">Focus fallback</button>

            <Popover.Root
              open={open()}
              onOpenChange={(nextOpen) => {
                if (nextOpen) {
                  setShowTrigger(false);
                }
                setOpen(nextOpen);
              }}
            >
              <Show when={showTrigger()}>
                <Popover.Trigger onMouseDown={(event) => event.preventDefault()}>
                  Disappearing trigger
                </Popover.Trigger>
              </Show>

              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup>
                    <span data-testid="content">Content</span>
                    <Popover.Close>Close</Popover.Close>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </>
        );
      }

      render(() => <Test />);

      const fallback = screen.getByRole('button', { name: 'Focus fallback' });
      await user.click(fallback);
      flush();
      expect(fallback).toHaveFocus();

      await user.click(screen.getByRole('button', { name: 'Disappearing trigger' }));
      flush();
      await waitFor(() => {
        expect(screen.getByTestId('content')).toBeVisible();
      });

      await user.click(screen.getByRole('button', { name: 'Close' }));
      flush();
      await waitFor(() => {
        expect(screen.queryByTestId('content')).toBe(null);
      });
      expect(fallback).toHaveFocus();
    });
  });

  describe('multiple detached triggers', () => {
    it('renders focus guards around the active detached trigger and reports it on close', async () => {
      const user = userEvent.setup();
      const testPopover = Popover.createHandle();
      const onOpenChange = vi.fn();
      render(() => (
        <>
          <Popover.Trigger handle={testPopover} id="trigger-1">
            Trigger 1
          </Popover.Trigger>
          <Popover.Trigger handle={testPopover} id="trigger-2">
            Trigger 2
          </Popover.Trigger>
          <span>After</span>
          <Popover.Root handle={testPopover} onOpenChange={onOpenChange}>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup>
                  Content
                  <Popover.Close>Close</Popover.Close>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </>
      ));

      const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

      await user.click(trigger2);
      flush();
      await waitFor(() => {
        expect(screen.getByText('Content')).toBeVisible();
      });
      expect(trigger2.previousElementSibling).toHaveAttribute('data-base-ui-focus-guard');
      expect(trigger2.nextElementSibling).toHaveAttribute('data-base-ui-focus-guard');

      await user.click(screen.getByRole('button', { name: 'Close' }));
      flush();
      await waitFor(() => {
        expect(screen.queryByText('Content')).toBe(null);
      });
      expect(trigger2.previousElementSibling).not.toHaveAttribute('data-base-ui-focus-guard');
      expect(trigger2.nextElementSibling).not.toHaveAttribute('data-base-ui-focus-guard');
      // Closing with Popover.Close reports the active trigger.
      expect(onOpenChange).toHaveBeenCalledTimes(2);
      expect(onOpenChange.mock.calls[1][0]).toBe(false);
      expect(onOpenChange.mock.calls[1][1].trigger).toBe(trigger2);
    });
  });

  detachedTriggersConformanceTests({
    createHandle: Popover.createHandle,
    Root: Popover.Root,
    Trigger: Popover.Trigger,
    Portal: Popover.Portal,
    Positioner: Popover.Positioner,
    Popup: Popover.Popup,
    Viewport: Popover.Viewport,
    Close: Popover.Close,
    openInteractions: ['click'],
    ariaExpanded: true,
    throwOnMissingTrigger: true,
  });
});
