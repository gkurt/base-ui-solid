// Port of packages/react/test/detachedTriggersConformanceTests.tsx
//
// Solid deviations:
// - No `render` option: the cases render with `test-utils`'s synchronous `render(() => ...)` and
//   create their own `userEvent.setup()`. `act(fn)` becomes `fn(); flush()`.
// - `setProps` re-renders the fixture through a signal behind live (getter) props; changing
//   `nesting` recreates the wrappers and the triggers inside them, as React remounts them when the
//   tree shape changes. Controlled root props are passed as getters over signals.
// - The Root's payload render function reads `state.payload` where it renders (a getter).
// - `{cond && <X />}` becomes `<Show>`, React `key` remounts become keyed `<Show>`, and the
//   overlap case's `useLayoutEffect(fn, [])` becomes `onSettled`, rendered inside the incoming Root
//   instead of after it (see the case).
// - `describe.skipIf(isJSDOM)` blocks ('multiple triggers', 'reparenting') run here: they only
//   need events. `expectPositionerAlignedWith` needs layout: the cases that call it stub the
//   triggers' rects and the viewport size, and read the positioner's position from its styles
//   (jsdom measures the positioner as 0x0).
// - `skip` (Solid-only) lists case titles a component can't pass; they stay visible as `it.skip`,
//   and each call site comments why.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For, onSettled, Show, untrack, type Component } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { REASONS } from '../src/internals/reasons';

type User = ReturnType<typeof userEvent.setup>;

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

/**
 * Behavior shared by every popup that supports multiple triggers and detached triggers
 * (`handle` + `createHandle()`).
 *
 * Each multi-trigger scenario runs in two modes:
 * - `contained`: the triggers are children of the Root and no handle is involved, so they register
 *   through the Root's context.
 * - `detached`: the triggers are rendered outside the Root and connected to it with a handle, so they
 *   register through the handle's store.
 *
 * Handle-only behavior (imperative methods, root ownership, reparenting) runs in `detached` mode
 * only. The handle's store bookkeeping is unit tested in `popupHandle.test.ts`; the cases here are
 * the ones that depend on rendering.
 */
export function detachedTriggersConformanceTests(config: DetachedTriggersTestConfig) {
  const {
    createHandle,
    Root,
    Trigger,
    Portal,
    Positioner,
    Popup,
    Viewport,
    Close,
    triggerProps,
    openInteractions,
    ariaExpanded,
    throwOnMissingTrigger,
    skip = [],
  } = config;

  const itMaybe = (title: string) => (skip.includes(title) ? it.skip : it);

  const primaryInteraction = openInteractions[0];
  // Switching the active trigger must keep the popup mounted. Hover-opened popups close on
  // `mouseleave` before the next trigger is entered, so they switch with focus instead.
  const switchInteraction: OpenInteraction = openInteractions.includes('focus')
    ? 'focus'
    : primaryInteraction;

  function Triggers(props: {
    handle: DetachedTriggersTestHandle | undefined;
    triggerCount: number;
    triggerProps: Record<string, unknown> | undefined;
  }) {
    return (
      <For each={Array.from({ length: props.triggerCount }, (_, index) => index + 1)}>
        {(number) => (
          <Trigger
            {...triggerProps}
            {...props.triggerProps}
            handle={props.handle}
            id={`trigger-${number}`}
            data-testid={`trigger-${number}`}
            payload={number}
          >
            {`Trigger ${number}`}
          </Trigger>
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
          <Triggers
            handle={handle()}
            triggerCount={props.triggerCount ?? 2}
            triggerProps={props.triggerProps}
          />
        );
        for (let level = 0; level < nesting; level += 1) {
          node = <div>{node}</div>;
        }
        return node;
      });
    };

    function renderPopup(state: { payload: unknown }) {
      const content = () => <span data-testid="content">{String(state.payload)}</span>;
      const popup = () => (
        <Popup data-testid="popup">
          <Show when={props.withViewport && Viewport} fallback={content()}>
            {(ViewportPart) => {
              const ViewportComponent = ViewportPart();
              return <ViewportComponent>{content()}</ViewportComponent>;
            }}
          </Show>
          {Close && <Close>Close popup</Close>}
        </Popup>
      );

      return (
        <Portal>
          {Positioner ? (
            <Positioner data-testid="positioner" {...props.positionerProps}>
              {popup()}
            </Positioner>
          ) : (
            popup()
          )}
        </Portal>
      );
    }

    const root = () => (
      <Show when={props.rootMounted ?? true}>
        <Root handle={handle()} {...props.rootProps}>
          {(state: { payload: unknown }) => (
            <>
              {!detached && triggers()}
              <span data-testid="root-payload">
                {state.payload === undefined ? 'No payload' : String(state.payload)}
              </span>
              {renderPopup(state)}
            </>
          )}
        </Root>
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
    'positionerProps',
    'withViewport',
    'triggerProps',
  ];

  /**
   * Solid: stands in for upstream's `render(<Fixture />)` + `setProps`.
   */
  function renderFixture(initialProps: FixtureProps) {
    // One signal per prop, so a `setProps` only notifies the props it changes (React re-renders
    // the whole fixture, but keeps the elements whose props are unchanged).
    const setters = {} as Record<keyof FixtureProps, (value: unknown) => void>;
    const liveProps = {} as FixtureProps;
    for (const key of FIXTURE_KEYS) {
      const [value, setValue] = createSignal<unknown>(initialProps[key]);
      setters[key] = (next) => setValue(() => next);
      Object.defineProperty(liveProps, key, { enumerable: true, get: value });
    }
    const result = render(() => <Fixture {...liveProps} />);
    return {
      ...result,
      setProps(partial: Partial<FixtureProps>) {
        for (const key of Object.keys(partial) as (keyof FixtureProps)[]) {
          setters[key](partial[key]);
        }
        flush();
      },
    };
  }

  function getTrigger(number: number) {
    return screen.getByTestId(`trigger-${number}`);
  }

  async function openWith(interaction: OpenInteraction, user: User, trigger: HTMLElement) {
    if (interaction === 'click') {
      await user.click(trigger);
      flush();
    } else if (interaction === 'hover') {
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
    } else {
      trigger.focus();
      flush();
    }
  }

  async function closeWith(interaction: OpenInteraction, user: User, trigger: HTMLElement) {
    if (interaction === 'click') {
      if (Close) {
        await user.click(screen.getByText('Close popup'));
      } else {
        await user.keyboard('{Escape}');
      }
      flush();
    } else if (interaction === 'hover') {
      fireEvent.mouseLeave(trigger);
    } else {
      trigger.blur();
      flush();
    }
  }

  async function switchTrigger(
    interaction: OpenInteraction,
    user: User,
    from: HTMLElement,
    to: HTMLElement,
  ) {
    if (interaction === 'hover') {
      fireEvent.mouseLeave(from);
      fireEvent.mouseEnter(to);
      fireEvent.mouseMove(to);
    } else {
      await openWith(interaction, user, to);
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
    const popupId = activeNumber === null ? null : screen.getByTestId('popup').id;

    for (let number = 1; number <= triggerCount; number += 1) {
      const trigger = getTrigger(number);
      const active = number === activeNumber;

      if (active) {
        expect(trigger).toHaveAttribute('data-popup-open');
      } else {
        expect(trigger).not.toHaveAttribute('data-popup-open');
      }

      if (ariaExpanded) {
        expect(trigger).toHaveAttribute('aria-expanded', String(active));
        if (active) {
          expect(popupId).not.toBe('');
          expect(trigger).toHaveAttribute('aria-controls', popupId);
        } else if (popupId !== null) {
          expect(trigger).not.toHaveAttribute('aria-controls');
        }
      }
    }
  }

  function countWarnings(consoleWarn: { mock: { calls: unknown[][] } }, text: string) {
    return consoleWarn.mock.calls.filter(
      ([message]) => typeof message === 'string' && message.includes(text),
    ).length;
  }

  describe('detached triggers conformance', () => {
    describe.each([{ mode: 'contained' as const }, { mode: 'detached' as const }])(
      '$mode triggers',
      ({ mode }) => {
        // In `contained` mode the handle is never passed to the parts.
        const getHandle = () => (mode === 'detached' ? createHandle() : undefined);

        describe('multiple triggers', () => {
          it.each(openInteractions.map((interaction) => ({ interaction })))(
            'opens with any trigger on $interaction and marks only that trigger as active',
            async ({ interaction }) => {
              const user = userEvent.setup();
              renderFixture({ mode, handle: getHandle(), triggerCount: 3 });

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
                await closeWith(interaction, user, trigger);
                // eslint-disable-next-line no-await-in-loop
                await waitForPopupClosed();
                expectActiveTrigger(null, 3);
              }
            },
          );

          it('sets the payload of the active trigger and renders content based on it', async () => {
            const user = userEvent.setup();
            renderFixture({ mode, handle: getHandle() });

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
            renderFixture({ mode, handle: getHandle(), rootProps: { onOpenChange } });

            await openWith(primaryInteraction, user, getTrigger(2));
            await waitForPopupOpen();
            expectActiveTrigger(2);
            await user.keyboard('[Escape]');
            flush();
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
            const { setProps } = renderFixture({ mode, handle, rootProps: { onOpenChange } });

            await openWith(primaryInteraction, user, getTrigger(2));
            await waitForPopupOpen();
            setProps({ triggerCount: 1 });
            // Some popups close as their active trigger unmounts; the others close on Escape.
            await user.keyboard('[Escape]');
            flush();
            await waitForPopupClosed();

            expect(onOpenChange).toHaveBeenLastCalledWith(
              false,
              expect.objectContaining({ trigger: undefined }),
            );
          });

          it('reuses the popup DOM nodes when switching triggers', async () => {
            const user = userEvent.setup();
            renderFixture({ mode, handle: getHandle() });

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
          it.skipIf(!Close)(
            'keeps focus in the popup when a controlled `triggerId` moves it to another trigger',
            async () => {
              const handle = getHandle();
              const { setProps } = renderFixture({
                mode,
                handle,
                rootProps: { open: true, triggerId: 'trigger-1' },
              });
              await waitForContent('1');
              const close = screen.getByText('Close popup');
              close.focus();
              flush();
              expect(close).toHaveFocus();

              setProps({ mode, handle, rootProps: { open: true, triggerId: 'trigger-2' } });
              await waitForContent('2');
              await flushMicrotasks();

              expect(close).toHaveFocus();
            },
          );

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
            const user = userEvent.setup();
            const handle = getHandle();
            const restoreLayout = stubTriggerLayout();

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

            try {
              render(() => <Controlled />);

              // Queried up front: a modal popup hides the rest of the page from the accessibility tree.
              const openTrigger1 = screen.getByRole('button', { name: 'Open Trigger 1' });
              const openTrigger2 = screen.getByRole('button', { name: 'Open Trigger 2' });
              const closeExternally = screen.getByRole('button', { name: 'Close externally' });

              await user.click(openTrigger1);
              flush();
              await waitForContent('1');
              expectActiveTrigger(1);
              await expectPositionerAlignedWith(getTrigger(1));

              await user.click(openTrigger2);
              flush();
              await waitForContent('2');
              expectActiveTrigger(2);
              await expectPositionerAlignedWith(getTrigger(2));

              if (Close) {
                await user.click(screen.getByText('Close popup'));
                flush();
                await waitForPopupClosed();
                // Focus returns to the element that opened the popup.
                await waitFor(() => {
                  // eslint-disable-next-line vitest/no-conditional-expect -- only popups with a Close part can be closed from inside
                  expect(openTrigger2).toHaveFocus();
                });
              } else {
                await user.click(closeExternally);
                flush();
                await waitForPopupClosed();
              }
              expectActiveTrigger(null);
            } finally {
              restoreLayout();
            }
          });

          it('keeps the trigger a controlled `triggerId` moved the popup to while it closes', async () => {
            const user = userEvent.setup();
            const handle = getHandle();
            const restoreLayout = stubTriggerLayout();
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
                    positionerProps={{ side: 'bottom', align: 'start' }}
                  />
                </div>
              );
            }

            try {
              render(() => <Controlled />);

              await openWith(primaryInteraction, user, getTrigger(1));
              await waitForContent('1');
              moveToTrigger2();
              flush();
              await waitForContent('2');
              expectActiveTrigger(2);

              await user.keyboard('[Escape]');
              flush();
              await waitFor(() => {
                expect(getTrigger(2)).not.toHaveAttribute('data-popup-open');
              });
              await flushMicrotasks();

              expect(screen.getByTestId('content').textContent).toBe('2');
              await expectPositionerAlignedWith(getTrigger(2));
            } finally {
              restoreLayout();
            }
          });

          if (Viewport) {
            itMaybe('does not leave an inline scale style on the popup after switching triggers')(
              'does not leave an inline scale style on the popup after switching triggers',
              async () => {
                globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

                try {
                  const user = userEvent.setup();
                  const onOpenChange = vi.fn();
                  renderFixture({
                    mode,
                    handle: getHandle(),
                    rootProps: { onOpenChange },
                    withViewport: true,
                  });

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
              },
            );
          }
        });
      },
    );

    describe('detached triggers', () => {
      describe('imperative actions on the handle', () => {
        it('opens by trigger id with its payload and closes', async () => {
          const handle = createHandle();
          renderFixture({ mode: 'detached', handle });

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

        if (throwOnMissingTrigger) {
          it('throws when opened with an unregistered trigger id', async () => {
            const handle = createHandle();
            renderFixture({ mode: 'detached', handle });

            expect(() => handle.open('missing')).toThrow(
              'was called with the trigger id "missing", but no matching trigger is registered',
            );
            expect(handle.isOpen).toBe(false);
          });
        } else {
          it('opens unassociated with a warning when opened with an unregistered trigger id', async () => {
            const handle = createHandle();
            renderFixture({ mode: 'detached', handle });

            const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            try {
              handle.open('missing');
              flush();
              expect(countWarnings(consoleWarn, 'No trigger found with id "missing"')).toBe(1);
            } finally {
              consoleWarn.mockRestore();
            }

            await waitForPopupOpen();
            expect(handle.isOpen).toBe(true);
            expectActiveTrigger(null);
          });
        }
      });

      describe('root ownership', () => {
        it('ignores imperative calls while no root is attached and follows the root across remounts', async () => {
          const handle = createHandle();
          const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

          try {
            handle.open('trigger-1');
            handle.close();
            expect(handle.isOpen).toBe(false);
            expect(countWarnings(consoleWarn, 'no root using this handle is mounted')).toBe(2);

            const { setProps } = renderFixture({ mode: 'detached', handle, rootMounted: true });
            expect(screen.queryByTestId('popup')).toBe(null);
            expect(screen.getByTestId('root-payload').textContent).toBe('No payload');

            handle.open('trigger-1');
            flush();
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

            handle.open('trigger-2');
            flush();
            await waitForContent('2');
            expect(handle.isOpen).toBe(true);
          } finally {
            consoleWarn.mockRestore();
          }
        });

        it.skipIf(!openInteractions.includes('hover'))(
          'drops a hover open pending when the root mounts and opens on the next hover',
          async () => {
            const delay = 50;
            const { setProps } = renderFixture({
              mode: 'detached',
              handle: createHandle(),
              rootMounted: false,
              triggerProps: { delay },
            });
            const trigger = getTrigger(1);

            fireEvent.mouseEnter(trigger);
            fireEvent.mouseMove(trigger);
            setProps({ rootMounted: true });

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
          },
        );

        it('registers a detached trigger declared after the root', async () => {
          const user = userEvent.setup();
          renderFixture({ mode: 'detached', handle: createHandle(), rootFirst: true });

          await openWith(primaryInteraction, user, getTrigger(2));
          await waitForContent('2');
          expectActiveTrigger(2);
        });

        itMaybe(
          'resolves a trigger still registered to the previous root during a transient overlap',
        )(
          'resolves a trigger still registered to the previous root during a transient overlap',
          async () => {
            const handle = createHandle();
            const openErrors: unknown[] = [];
            const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

            // Solid: upstream's `useLayoutEffect(fn, [])`.
            function OpenOnMount() {
              onSettled(() => {
                try {
                  handle.open('trigger-2');
                } catch (error) {
                  openErrors.push(error);
                }
              });
              return null;
            }

            function renderRoot(key: string, children?: () => JSX.Element) {
              const popup = () => <Popup>{key}</Popup>;
              return (
                <Root handle={handle}>
                  <Portal>{Positioner ? <Positioner>{popup()}</Positioner> : popup()}</Portal>
                  {children?.()}
                </Root>
              );
            }

            const [phase, setPhase] = createSignal<'outgoing' | 'overlap' | 'incoming'>(
              'outgoing',
            );

            function App() {
              return (
                <>
                  <For each={[1, 2]}>
                    {(number) => (
                      <Trigger
                        {...triggerProps}
                        handle={handle}
                        id={`trigger-${number}`}
                        data-testid={`trigger-${number}`}
                      >
                        {`Trigger ${number}`}
                      </Trigger>
                    )}
                  </For>
                  <Show when={phase() === 'outgoing' || phase() === 'overlap'}>
                    {renderRoot('outgoing')}
                  </Show>
                  <Show when={phase() === 'overlap' || phase() === 'incoming'}>
                    {/* Solid: rendered inside the incoming Root rather than after it. React runs the
                        Root subtree's layout effects (its handle attachment) before a later
                        sibling's; Solid resolves the Root's children when they are inserted, after
                        a later sibling component has already created its effects. Inside the Root,
                        the open runs right after the attachment, as upstream. */}
                    {renderRoot('incoming', () => (
                      <OpenOnMount />
                    ))}
                  </Show>
                </>
              );
            }

            try {
              // The detached trigger settles into the outgoing root's store (it is no longer in the
              // fallback map). The incoming root then attaches while the outgoing one is still
              // mounted, and an effect in that same settle opens by trigger id, before the
              // trigger has migrated to the incoming root's store.
              render(() => <App />);
              setPhase('overlap');
              flush();

              expect(openErrors).toEqual([]);
              expect(countWarnings(consoleWarn, 'No trigger found')).toBe(0);
              expect(handle.isOpen).toBe(true);
              expect(getTrigger(2)).toHaveAttribute('data-popup-open');
              expect(getTrigger(1)).not.toHaveAttribute('data-popup-open');

              // Completing the handoff (the outgoing root unmounts) keeps the popup open and
              // associated.
              setPhase('incoming');
              flush();
              expect(handle.isOpen).toBe(true);
              expect(getTrigger(2)).toHaveAttribute('data-popup-open');
              expect(getTrigger(1)).not.toHaveAttribute('data-popup-open');
            } finally {
              consoleWarn.mockRestore();
            }
          },
        );
      });

      describe('reparenting', () => {
        async function expectOpensAndCloses(user: User) {
          await openWith(primaryInteraction, user, getTrigger(1));
          await waitForPopupOpen();
          expectActiveTrigger(1, 1);
          await closeWith(primaryInteraction, user, getTrigger(1));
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
          const user = userEvent.setup();
          const [initialNesting, ...nextNestings] = nestings;
          const { setProps } = renderFixture({
            mode: 'detached',
            handle: createHandle(),
            triggerCount: 1,
            nesting: initialNesting,
          });

          await expectOpensAndCloses(user);

          for (const nesting of nextNestings) {
            setProps(recreateHandle ? { nesting, handle: createHandle() } : { nesting });
            // eslint-disable-next-line no-await-in-loop
            await expectOpensAndCloses(user);
          }
        });
      });
    });
  });

  /**
   * Solid: jsdom has no layout. Places each trigger at its own spot and gives the viewport a size,
   * so the positioner (measured 0x0) is placed against the trigger's stubbed rect.
   */
  function stubTriggerLayout() {
    if (!Positioner) {
      return () => {};
    }
    const original = HTMLElement.prototype.getBoundingClientRect;
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function getBoundingClientRect(this: HTMLElement) {
        const rect = triggerRect(this);
        return rect ?? original.call(this);
      });
    const clientWidth = vi.spyOn(document.documentElement, 'clientWidth', 'get');
    const clientHeight = vi.spyOn(document.documentElement, 'clientHeight', 'get');
    clientWidth.mockReturnValue(1000);
    clientHeight.mockReturnValue(1000);
    return () => {
      spy.mockRestore();
      clientWidth.mockRestore();
      clientHeight.mockRestore();
    };
  }

  async function expectPositionerAlignedWith(trigger: HTMLElement) {
    if (!Positioner) {
      return;
    }

    await waitFor(() => {
      expect(
        Math.abs(
          getPositionerLeft(screen.getByTestId('positioner')) -
            trigger.getBoundingClientRect().left,
        ),
      ).toBeLessThanOrEqual(1);
    });
  }
}

function triggerRect(element: Element) {
  const match = /^trigger-(\d+)$/.exec(element.getAttribute('data-testid') ?? '');
  if (!match) {
    return null;
  }
  const left = 100 * Number(match[1]);
  return DOMRect.fromRect({ x: left, y: 100, width: 80, height: 20 });
}

/**
 * Solid: reads the positioner's left edge from its styles (jsdom measures it as 0x0 at 0,0).
 */
function getPositionerLeft(positioner: HTMLElement) {
  const match = /translate\((-?[\d.]+)px/.exec(positioner.style.transform);
  if (match) {
    return Number(match[1]);
  }
  return parseFloat(positioner.style.left);
}

type OpenInteraction = 'click' | 'hover' | 'focus';

// Parts of different components have unrelated prop types; the suite only passes props that every
// tested component accepts.
type AnyComponent = Component<any>;

export interface DetachedTriggersTestHandle {
  open(triggerId: string): void;
  close(): void;
  readonly isOpen: boolean;
}

export interface DetachedTriggersTestConfig {
  /**
   * Creates a new handle for the tested component, e.g. `Popover.createHandle`.
   */
  createHandle: () => DetachedTriggersTestHandle;
  Root: AnyComponent;
  Trigger: AnyComponent;
  Portal: AnyComponent;
  /**
   * Omit for popups that are not anchored to their trigger.
   */
  Positioner?: AnyComponent;
  Popup: AnyComponent;
  /**
   * Enables the inline scale check after switching triggers.
   */
  Viewport?: AnyComponent;
  /**
   * When provided, click-opened popups are closed with it, and the programmatic test checks that
   * focus returns to the element that opened the popup.
   */
  Close?: AnyComponent;
  /**
   * Props applied to every trigger, e.g. `{ href: '#', delay: 0 }`.
   */
  triggerProps?: Record<string, unknown>;
  /**
   * Interactions that open the popup from a trigger. The first one is the primary interaction.
   */
  openInteractions: readonly [OpenInteraction, ...OpenInteraction[]];
  /**
   * Whether triggers expose `aria-expanded` and `aria-controls`.
   */
  ariaExpanded: boolean;
  /**
   * Whether `handle.open()` throws for an unregistered trigger id (anchored popups) instead of
   * opening unassociated with a warning (Dialog).
   */
  throwOnMissingTrigger: boolean;
  /**
   * Solid: case titles to skip (see the header).
   */
  skip?: string[];
}

interface FixtureProps {
  mode: 'contained' | 'detached';
  handle?: DetachedTriggersTestHandle | undefined;
  triggerCount?: number;
  rootProps?: Record<string, unknown>;
  rootMounted?: boolean;
  /**
   * Renders the detached triggers after the Root.
   */
  rootFirst?: boolean;
  /**
   * Number of wrapper elements around the triggers.
   */
  nesting?: number;
  positionerProps?: Record<string, unknown>;
  withViewport?: boolean;
  /**
   * Props applied to every trigger, over the config's `triggerProps`.
   */
  triggerProps?: Record<string, unknown>;
}
