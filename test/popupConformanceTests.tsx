// Port of packages/react/test/popupConformanceTests.tsx
//
// Solid deviations:
// - `createComponent` is a Solid component that receives live `{ root, trigger, portal, popup }`
//   props and spreads each on its part (`<X.Root {...props.root}>`). `render` is test-utils'
//   synchronous `render(() => ...)`; the suite renders through `renderPopup`, whose `rerender`
//   swaps the props through a signal (upstream re-renders the element). Components that upstream
//   writes with `React.useState` use signals read through getters.
// - `act(fn)` becomes `fn(); flush()`; `flushMicrotasks` drains a few microtasks and flushes.
//   `React.createRef` becomes `{ current: null }`. `user` comes from `userEvent.setup()`.
// - `toBeVisible()` right after a render waits for it: the positioner is hidden until Floating
//   UI's `computePosition` settles, which takes more microtasks than upstream's async `render`.
//   `toBeInaccessible()` (MUI matcher) becomes `isInaccessible` from @testing-library/dom.
// - The `{ strict: false }` render option (`NON_STRICT`) is dropped: there is no StrictMode.
// - 'prop: onOpenChangeComplete without animations' counts React commits with a Profiler; here it
//   checks that the open completes once the popup is mounted.
// - 'prop: onOpenChangeComplete' and 'animations' are `skipIf(isJSDOM)` upstream. Their cases run
//   here: the CSS animations they declare are simulated with `test/simulateCssTransitions.ts`
//   (an `[data-starting-style]` → open change stands for the enter animation, and
//   `[data-ending-style]` for the exit one). Simulated animations don't end by themselves, so the
//   cases that wait for an animation to end call `finish()` on it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createComponent, createSignal } from 'solid-js';
import type { Component } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { isInaccessible } from '@testing-library/dom';
import { fireEvent, flush, screen, waitFor } from 'test-utils';
import type { render as testRender } from 'test-utils';
import { enterWithMouse, tapWithTouch } from './pointer';
import { simulateCssTransitions } from './simulateCssTransitions';
import { randomStringValue } from './conformanceTests/utils';
import { REASONS } from '../src/internals/reasons';

export type UserEvent = ReturnType<typeof userEvent.setup>;

/** Upstream: `flushMicrotasks` from @mui/internal-test-utils. */
export async function flushMicrotasks() {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
  flush();
}

/** Upstream: `wait` from #test-utils. */
export async function wait(ms: number) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  flush();
}

export function popupConformanceTests(config: PopupTestConfig) {
  const {
    createComponent: Tested,
    triggerMouseAction,
    render,
    expectedPopupRole,
    expectedAriaHasPopupValue = expectedPopupRole,
    alwaysMounted,
    combobox = false,
    exitAnimation = true,
    openReason = triggerMouseAction === 'hover' ? REASONS.triggerHover : REASONS.triggerPress,
    reportsTrigger = true,
    modal = false,
    skip = [],
  } = config;

  const itConformance = (title: string, fn: () => Promise<void>) =>
    (skip.includes(title) ? it.skip : it)(title, fn);

  const prepareComponent = (props: TestedComponentProps): TestedComponentProps => {
    return {
      ...props,
      trigger: {
        'data-testid': 'trigger',
        // Hover-opened popups open right away, so the tests don't depend on timers.
        ...(triggerMouseAction === 'hover' ? { delay: 0 } : {}),
        ...props.trigger,
      },
      popup: {
        'data-testid': 'popup',
        ...props.popup,
      },
    };
  };

  /**
   * Solid: renders `prepareComponent(props)` with live props (the getters re-read `props`).
   */
  function Prepared(props: TestedComponentProps) {
    return createComponent(Tested, {
      get root() {
        return props.root;
      },
      get portal() {
        return props.portal;
      },
      get trigger() {
        return prepareComponent(props).trigger;
      },
      get popup() {
        return prepareComponent(props).popup;
      },
    });
  }

  /**
   * Solid: upstream's `render(prepareComponent(props))`. `rerender` swaps the props.
   */
  function renderPopup(initial: TestedComponentProps, wrap?: (node: () => JSX.Element) => JSX.Element) {
    const [current, setCurrent] = createSignal(initial);
    const node = () =>
      createComponent(Prepared, {
        get root() {
          return current().root;
        },
        get portal() {
          return current().portal;
        },
        get trigger() {
          return current().trigger;
        },
        get popup() {
          return current().popup;
        },
      });
    render(() => (wrap ? wrap(node) : node()));
    const user = userEvent.setup();
    return {
      user,
      async rerender(next: TestedComponentProps) {
        setCurrent(() => next);
        flush();
        await flushMicrotasks();
      },
    };
  }

  const openWithTrigger = async (user: UserEvent) => {
    const trigger = getTrigger();
    if (triggerMouseAction === 'click') {
      await user.click(trigger);
      flush();
    } else if (triggerMouseAction === 'contextmenu') {
      fireEvent.contextMenu(trigger, { button: 2, clientX: 10, clientY: 10 });
      await flushMicrotasks();
    } else {
      enterWithMouse(trigger);
      await flushMicrotasks();
    }
  };

  const expectPopupClosed = createExpectPopupClosed(alwaysMounted);

  async function expectPopupVisible() {
    await waitFor(() => {
      expect(getPopup()).toBeVisible();
    });
  }

  describe('Popup conformance', () => {
    describe('controlled mode', () => {
      itConformance('opens the popup with the `open` prop', async () => {
        const { rerender } = renderPopup({ root: { open: false } });
        expect(getPopup()).toBe(null);

        await rerender({ root: { open: true } });
        expect(getPopup()).not.toBe(null);
      });

      itConformance('reports every close request while `open={true}` keeps the popup open', async () => {
        const handleOpenChange = vi.fn();
        const { user } = renderPopup({ root: { open: true, onOpenChange: handleOpenChange } });
        await expectPopupVisible();

        await user.keyboard('[Escape]');
        await flushMicrotasks();
        expect(getPopup()).toBeVisible();
        await user.keyboard('[Escape]');

        await waitFor(() => {
          expect(handleOpenChange).toHaveBeenCalledTimes(2);
        });
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          2,
          false,
          expect.objectContaining({ reason: REASONS.escapeKey }),
        );
      });
    });

    describe('prop: defaultOpen', () => {
      itConformance('opens initially and remains uncontrolled', async () => {
        const { user } = renderPopup({ root: { defaultOpen: true } });
        await expectPopupVisible();

        await user.keyboard('[Escape]');
        await waitFor(expectPopupClosed);
      });

      itConformance('is ignored when `open={false}` is passed', async () => {
        renderPopup({ root: { defaultOpen: true, open: false } });
        expect(getPopup()).toBe(null);
      });

      itConformance('is ignored when `open={true}` is passed, so Escape cannot close', async () => {
        const { user } = renderPopup({ root: { defaultOpen: true, open: true } });
        await expectPopupVisible();

        await user.keyboard('[Escape]');
        await flushMicrotasks();
        expect(getPopup()).toBeVisible();
      });
    });

    describe('prop: onOpenChange', () => {
      itConformance('is called with the new open state and the change details', async () => {
        const handleOpenChange = vi.fn();
        const { user } = renderPopup({ root: { onOpenChange: handleOpenChange } });
        expect(handleOpenChange).not.toHaveBeenCalled();

        await openWithTrigger(user);
        await waitFor(() => {
          expect(handleOpenChange).toHaveBeenCalledTimes(1);
        });
        await waitFor(() => {
          expect(getPopup()).toBeVisible();
        });
        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          1,
          true,
          expect.objectContaining({
            reason: openReason,
            trigger: reportsTrigger ? getTrigger() : undefined,
          }),
        );

        await user.keyboard('[Escape]');
        await waitFor(expectPopupClosed);
        expect(handleOpenChange).toHaveBeenCalledTimes(2);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          2,
          false,
          expect.objectContaining({
            reason: REASONS.escapeKey,
            trigger: reportsTrigger ? getTrigger() : undefined,
          }),
        );
      });

      itConformance('keeps the popup closed when the open change is canceled', async () => {
        const handleOpenChange = vi.fn(
          (nextOpen: boolean, eventDetails: OpenChangeEventDetails) => {
            if (nextOpen) {
              eventDetails.cancel();
            }
          },
        );
        const { user } = renderPopup({ root: { onOpenChange: handleOpenChange } });

        await openWithTrigger(user);
        await waitFor(() => {
          expect(handleOpenChange).toHaveBeenCalledTimes(1);
        });
        await flushMicrotasks();

        // The open request was made, so a missing popup proves `cancel()` prevented it.
        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          1,
          true,
          expect.objectContaining({ reason: openReason }),
        );
        expectPopupClosed();
        expect(getTrigger()).not.toHaveAttribute('data-popup-open');
      });

      itConformance('is not called when the `close` action is called while closed', async () => {
        const handleOpenChange = vi.fn();
        const actionsRef: ActionsRef = { current: null };
        renderPopup({ root: { actionsRef, onOpenChange: handleOpenChange } });

        actionsRef.current!.close();
        await flushMicrotasks();

        expect(handleOpenChange).not.toHaveBeenCalled();
        expect(getTrigger()).not.toHaveAttribute('data-popup-open');
      });

      itConformance(
        'is not called when the `close` action is called after the `open` prop opened and closed the popup',
        async () => {
          const handleOpenChange = vi.fn();
          const actionsRef: ActionsRef = { current: null };
          const renderRoot = (open: boolean): TestedComponentProps => ({
            root: { actionsRef, onOpenChange: handleOpenChange, open },
          });
          const { user, rerender } = renderPopup(renderRoot(false));

          // The parent ignores this open, so it stays recorded as a pending request until the prop
          // opens and closes the popup.
          await openWithTrigger(user);
          await waitFor(() => {
            expect(handleOpenChange).toHaveBeenCalledWith(true, expect.anything());
          });
          await rerender(renderRoot(true));
          await rerender(renderRoot(false));
          await waitFor(expectPopupClosed);
          handleOpenChange.mockClear();

          actionsRef.current!.close();
          await flushMicrotasks();

          expect(handleOpenChange).not.toHaveBeenCalled();
          expect(getTrigger()).not.toHaveAttribute('data-popup-open');
        },
      );

      itConformance('is called when the `close` action is called while open', async () => {
        const handleOpenChange = vi.fn();
        const actionsRef: ActionsRef = { current: null };
        renderPopup({
          root: { actionsRef, defaultOpen: true, onOpenChange: handleOpenChange },
        });
        await expectPopupVisible();

        actionsRef.current!.close();
        await flushMicrotasks();

        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          1,
          false,
          expect.objectContaining({ reason: REASONS.imperativeAction }),
        );
        await waitFor(expectPopupClosed);
      });

      if (triggerMouseAction === 'hover') {
        itConformance('cancels a pending hover open when the `close` action is called', async () => {
          const handleOpenChange = vi.fn();
          const actionsRef: ActionsRef = { current: null };
          renderPopup({
            root: { actionsRef, onOpenChange: handleOpenChange },
            trigger: { delay: 100 },
          });

          enterWithMouse(getTrigger());
          actionsRef.current!.close();
          flush();
          await wait(200);

          expect(handleOpenChange).not.toHaveBeenCalled();
          expect(getPopup()).toBe(null);
        });

        itConformance(
          'cancels a pending hover open when the `close` action is called while the popup is still mounted',
          async () => {
            const handleOpenChange = vi.fn(
              (nextOpen: boolean, eventDetails: OpenChangeEventDetails) => {
                if (!nextOpen) {
                  eventDetails.preventUnmountOnClose();
                }
              },
            );
            const actionsRef: ActionsRef = { current: null };
            const { user } = renderPopup({
              root: { actionsRef, defaultOpen: true, onOpenChange: handleOpenChange },
              trigger: { delay: 100 },
            });
            await expectPopupVisible();

            await user.keyboard('[Escape]');
            await flushMicrotasks();
            expect(getPopup()).not.toBe(null);
            expect(getPopup()).not.toHaveAttribute('data-open');
            handleOpenChange.mockClear();

            enterWithMouse(getTrigger());
            actionsRef.current!.close();
            flush();
            await wait(200);

            expect(handleOpenChange).not.toHaveBeenCalled();
            expect(getPopup()).not.toHaveAttribute('data-open');
          },
        );

        itConformance(
          'reopens a popup that is still mounted once the hover delay ends without a `close` action',
          async () => {
            const handleOpenChange = vi.fn(
              (nextOpen: boolean, eventDetails: OpenChangeEventDetails) => {
                if (!nextOpen) {
                  eventDetails.preventUnmountOnClose();
                }
              },
            );
            const { user } = renderPopup({
              root: { defaultOpen: true, onOpenChange: handleOpenChange },
              trigger: { delay: 100 },
            });
            await expectPopupVisible();

            await user.keyboard('[Escape]');
            await flushMicrotasks();
            expect(getPopup()).not.toBe(null);
            expect(getPopup()).not.toHaveAttribute('data-open');
            handleOpenChange.mockClear();

            enterWithMouse(getTrigger());
            await wait(200);

            expect(handleOpenChange).toHaveBeenCalledWith(true, expect.anything());
            expect(getPopup()).toHaveAttribute('data-open');
          },
        );

        itConformance(
          'is not called when the pointer leaves the trigger before the hover delay ends',
          async () => {
            const handleOpenChange = vi.fn();
            renderPopup({
              root: { onOpenChange: handleOpenChange },
              trigger: { delay: 100 },
            });
            const trigger = getTrigger();

            enterWithMouse(trigger);
            fireEvent.mouseLeave(trigger);
            await wait(200);

            expect(handleOpenChange).not.toHaveBeenCalled();
            expect(getPopup()).toBe(null);
          },
        );

        itConformance('opens once the hover delay ends without a `close` action', async () => {
          const handleOpenChange = vi.fn();
          renderPopup({
            root: { onOpenChange: handleOpenChange },
            trigger: { delay: 100 },
          });

          enterWithMouse(getTrigger());
          await wait(200);

          expect(handleOpenChange).toHaveBeenCalledWith(true, expect.anything());
          expect(getPopup()).not.toBe(null);
        });
      }

      itConformance(
        'closes normally after a canceled close that asked to keep the popup mounted',
        async () => {
          let closeCount = 0;
          const handleOpenChange = vi.fn(
            (nextOpen: boolean, eventDetails: OpenChangeEventDetails) => {
              if (!nextOpen) {
                closeCount += 1;
                if (closeCount === 1) {
                  eventDetails.preventUnmountOnClose();
                  eventDetails.cancel();
                }
              }
            },
          );
          const handleOpenChangeComplete = vi.fn();
          const { user } = renderPopup({
            root: {
              defaultOpen: true,
              onOpenChange: handleOpenChange,
              onOpenChangeComplete: handleOpenChangeComplete,
            },
          });
          await expectPopupVisible();

          await user.keyboard('[Escape]');
          await flushMicrotasks();
          expect(getPopup()).toBeVisible();

          await user.keyboard('[Escape]');
          await waitFor(() => {
            expect(closeCount).toBe(2);
          });
          await waitFor(expectPopupClosed);
          // A popup kept mounted doesn't finish closing until the `unmount` action is called.
          await waitFor(() => {
            expect(handleOpenChangeComplete).toHaveBeenCalledWith(false);
          });
        },
      );

      [
        { name: 'one close', closes: 1, synchronous: false },
        { name: 'a second close during the wait', closes: 2, synchronous: false },
        {
          name: 'a synchronous request and a second close during the wait',
          closes: 2,
          synchronous: true,
        },
      ].forEach(({ name, closes, synchronous }) => {
        itConformance(
          `keeps a controlled popup from finishing its close when it prevents unmounting after an await, with ${name}`,
          async () => {
            const onOpenChangeComplete = vi.fn();
            const handleClose = vi.fn();

            function App() {
              const [open, setOpen] = createSignal(true);
              const busyRef = { current: false };
              return (
                <Prepared
                  root={{
                    get open() {
                      return open();
                    },
                    onOpenChangeComplete,
                    onOpenChange: async (nextOpen, eventDetails) => {
                      if (nextOpen) {
                        setOpen(true);
                        return;
                      }
                      handleClose();
                      // A close that arrives while the first one waits is ignored.
                      if (busyRef.current) {
                        return;
                      }
                      busyRef.current = true;
                      if (synchronous) {
                        eventDetails.preventUnmountOnClose();
                      }
                      await wait(50);
                      if (!synchronous) {
                        eventDetails.preventUnmountOnClose();
                      }
                      setOpen(false);
                      flush();
                    },
                  }}
                />
              );
            }

            render(() => <App />);
            const user = userEvent.setup();
            await expectPopupVisible();

            await user.keyboard('[Escape]');
            if (closes === 2) {
              await user.keyboard('[Escape]');
            }
            expect(handleClose).toHaveBeenCalledTimes(closes);
            await waitFor(() => {
              expect(getTrigger()).not.toHaveAttribute('data-popup-open');
            });
            await wait(100);

            expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
            expect(getPopup()).not.toBe(null);
          },
        );
      });
    });

    describe('trigger DOM node', () => {
      // A new node loses the listeners that were attached to the old one, such as the hover listeners.
      function createTriggerNodeRecorder() {
        const nodes = new Set<HTMLElement>();
        const ref = (node: HTMLElement | null) => {
          if (node) {
            nodes.add(node);
          }
        };
        return { nodes, ref };
      }

      itConformance('keeps the same node from the first commit through open and close', async () => {
        const recorder = createTriggerNodeRecorder();
        const { user } = renderPopup({ trigger: { ref: recorder.ref } });
        expect(recorder.nodes.size).toBe(1);

        await openWithTrigger(user);
        await waitFor(() => {
          expect(getTrigger()).toHaveAttribute('data-popup-open');
        });
        await expectPopupVisible();
        expect(recorder.nodes.size).toBe(1);

        await user.keyboard('[Escape]');
        await waitFor(expectPopupClosed);
        expect(recorder.nodes.size).toBe(1);
        expect(recorder.nodes.has(getTrigger())).toBe(true);
      });

      itConformance('keeps the same node when the `id` prop changes', async () => {
        const recorder = createTriggerNodeRecorder();
        const { rerender } = renderPopup({ trigger: { id: 'trigger-a', ref: recorder.ref } });
        expect(getTrigger()).toHaveAttribute('id', 'trigger-a');

        await rerender({ trigger: { id: 'trigger-b', ref: recorder.ref } });
        expect(getTrigger()).toHaveAttribute('id', 'trigger-b');
        expect(recorder.nodes.size).toBe(1);
      });
    });

    if (triggerMouseAction === 'click') {
      describe('touch', () => {
        itConformance('opens on a tap on the trigger', async () => {
          const handleOpenChange = vi.fn();
          renderPopup({ root: { onOpenChange: handleOpenChange } });

          tapWithTouch(getTrigger());
          await waitFor(() => {
            expect(getPopup()).toBeVisible();
          });
          expect(handleOpenChange).toHaveBeenLastCalledWith(
            true,
            expect.objectContaining({ reason: openReason }),
          );
        });

        // Tapping a combobox input keeps its popup open, as a click does.
        if (!combobox) {
          itConformance('closes on another tap on the trigger', async () => {
            renderPopup({});
            tapWithTouch(getTrigger());
            await waitFor(() => {
              expect(getPopup()).toBeVisible();
            });

            tapWithTouch(getTrigger());

            await waitFor(expectPopupClosed);
          });
        } else {
          it.skip('closes on another tap on the trigger', () => {});
        }

        if (modal) {
          itConformance('covers the page with a backdrop when a tap opens it', async () => {
            renderPopup({});

            tapWithTouch(getTrigger());
            await waitFor(() => {
              expect(getPopup()).toBeVisible();
            });

            const backdrops = Array.from(
              document.querySelectorAll<HTMLElement>('[role="presentation"]'),
            );
            expect(backdrops.some((element) => element.style.position === 'fixed')).toBe(true);
          });
        } else {
          it.skip('covers the page with a backdrop when a tap opens it', () => {});
        }
      });
    }

    if (expectedPopupRole || triggerMouseAction === 'click') {
      describe('ARIA attributes', () => {
        if (expectedPopupRole) {
          itConformance(`has the ${expectedPopupRole} role on the popup`, async () => {
            renderPopup({ root: { open: true } });
            expect(getPopup()).toHaveAttribute('role', expectedPopupRole);
          });
        }

        if (triggerMouseAction === 'click') {
          itConformance('has the `aria-controls` attribute on the trigger', async () => {
            renderPopup({ root: { open: true } });
            await flushMicrotasks();
            const trigger = getTrigger();
            const popup = getPopup();
            expect(trigger).toHaveAttribute('aria-controls', popup?.id);
          });

          itConformance('opens on trigger click and sets `aria-expanded` on the trigger', async () => {
            const { user } = renderPopup({});
            const trigger = getTrigger();
            expect(getPopup()).toBe(null);
            expect(trigger).toHaveAttribute('aria-expanded', 'false');
            await user.click(trigger);
            flush();
            // A combobox popup is the listbox itself; other popups mark the open state.
            const [openAttribute, openValue] = combobox ? ['role', 'listbox'] : ['data-open', ''];
            await waitFor(() => {
              expect(getPopup()).toHaveAttribute(openAttribute, openValue);
            });
            expect(trigger).toHaveAttribute('aria-expanded', 'true');
          });

          if (expectedAriaHasPopupValue) {
            itConformance('has the `aria-haspopup` attribute on the trigger', async () => {
              const { rerender } = renderPopup({ root: { open: false } });
              expect(getTrigger()).toHaveAttribute('aria-haspopup', expectedAriaHasPopupValue);

              await rerender({ root: { open: true } });
              expect(getTrigger()).toHaveAttribute('aria-haspopup', expectedAriaHasPopupValue);
            });
          }

          itConformance('allows a custom `id` prop', async () => {
            renderPopup({ root: { open: true }, popup: { id: 'TestId' } });
            await flushMicrotasks();
            expect(getPopup()).toHaveAttribute('id', 'TestId');
            expect(getTrigger()).toHaveAttribute('aria-controls', 'TestId');
          });
        }
      });
    }

    describe('prop: onOpenChangeComplete without animations', () => {
      // Solid: there are no commits to count, so this checks that the open completes once the
      // popup is mounted.
      itConformance('is called on open in the commit that mounts the popup', async () => {
        let popupMountedOnComplete: boolean | null = null;
        const onOpenChangeComplete = (open: boolean) => {
          if (open) {
            popupMountedOnComplete = getPopup() !== null;
          }
        };

        const { rerender } = renderPopup({ root: { open: false, onOpenChangeComplete } });
        await rerender({ root: { open: true, onOpenChangeComplete } });
        await waitFor(() => {
          expect(popupMountedOnComplete).not.toBe(null);
        });

        expect(popupMountedOnComplete).toBe(true);
      });
    });

    // Upstream: `describe.skipIf(isJSDOM)`; see the header for how the animations are simulated.
    describe('prop: onOpenChangeComplete', () => {
      afterEach(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
      });

      itConformance('is not called on mount when closed', async () => {
        const onOpenChangeComplete = vi.fn();
        renderPopup({ root: { onOpenChangeComplete } });
        await flushMicrotasks();

        expect(onOpenChangeComplete).not.toHaveBeenCalled();
      });

      itConformance('is called on open when there is no enter animation', async () => {
        const onOpenChangeComplete = vi.fn();
        const { rerender } = renderPopup({ root: { open: false, onOpenChangeComplete } });

        await rerender({ root: { open: true, onOpenChangeComplete } });
        await waitFor(() => {
          expect(onOpenChangeComplete).toHaveBeenCalled();
        });
        await flushMicrotasks();
        expect(onOpenChangeComplete.mock.calls).toEqual([[true]]);
      });

      itConformance('is called on close when there is no exit animation', async () => {
        const onOpenChangeComplete = vi.fn();
        const { rerender } = renderPopup({ root: { open: true, onOpenChangeComplete } });

        await rerender({ root: { open: false, onOpenChangeComplete } });
        await waitFor(expectPopupClosed);
        await waitFor(() => {
          expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
        });
        expect(onOpenChangeComplete.mock.calls).toEqual([[true], [false]]);
      });

      if (exitAnimation) {
        const animationName = `anim-${randomStringValue()}`;
        const className = `open-change-complete-${animationName}`;
        let restoreAnimations: (() => void) | null = null;

        // Solid: stands in for the stylesheet upstream renders, `[data-open]` playing the enter
        // keyframes and `[data-ending-style]` the exit ones (see the header).
        function simulateAnimations() {
          restoreAnimations = simulateCssTransitions({
            selector: `.${className}`,
            computeStyle: (element) => {
              if (element.hasAttribute('data-ending-style')) {
                return 'exit';
              }
              return element.hasAttribute('data-starting-style') ? 'enter' : 'open';
            },
          });
        }

        afterEach(() => {
          restoreAnimations?.();
          restoreAnimations = null;
        });

        const isAnimating = () =>
          getPopup()!
            .getAnimations()
            .some((animation) => animation.playState === 'running');

        const finishAnimations = () => {
          getPopup()
            ?.getAnimations()
            .forEach((animation) => animation.finish());
        };

        itConformance(
          'is not called on close when onOpenChange prevents unmounting after an await',
          async () => {
            globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
            simulateAnimations();
            const onOpenChangeComplete = vi.fn();
            const { user } = renderPopup({
              root: {
                defaultOpen: true,
                onOpenChangeComplete,
                onOpenChange: async (nextOpen, eventDetails) => {
                  if (!nextOpen) {
                    await Promise.resolve();
                    eventDetails.preventUnmountOnClose();
                  }
                },
              },
              popup: { class: className },
            });
            await expectPopupVisible();
            finishAnimations();
            await flushMicrotasks();

            await user.keyboard('[Escape]');
            await waitFor(() => {
              expect(getPopup()).toHaveAttribute('data-ending-style');
            });
            await waitFor(() => {
              expect(isAnimating()).toBe(true);
            });
            finishAnimations();
            await wait(400);

            expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
            expect(getPopup()).not.toBe(null);
          },
        );

        itConformance('is called on open once the enter animation finishes', async () => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
          simulateAnimations();
          const onOpenChangeComplete = vi.fn();
          const { rerender } = renderPopup({
            root: { open: false, onOpenChangeComplete },
            popup: { class: className },
          });

          await rerender({ root: { open: true, onOpenChangeComplete }, popup: { class: className } });
          await waitFor(() => {
            expect(isAnimating()).toBe(true);
          });
          // Read synchronously after the check above: the animation is still running.
          expect(onOpenChangeComplete).not.toHaveBeenCalled();

          finishAnimations();
          await waitFor(() => {
            expect(onOpenChangeComplete).toHaveBeenCalled();
          });
          expect(onOpenChangeComplete.mock.calls).toEqual([[true]]);
        });

        itConformance('is called on close once the exit animation finishes', async () => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
          simulateAnimations();
          const onOpenChangeComplete = vi.fn();
          const { rerender } = renderPopup({
            root: { open: true, onOpenChangeComplete },
            popup: { class: className },
          });
          await waitFor(() => {
            finishAnimations();
            expect(onOpenChangeComplete).toHaveBeenCalled();
          });
          onOpenChangeComplete.mockClear();

          await rerender({ root: { open: false, onOpenChangeComplete }, popup: { class: className } });
          await waitFor(() => {
            expect(getPopup()).toHaveAttribute('data-ending-style');
          });
          await waitFor(() => {
            expect(isAnimating()).toBe(true);
          });
          expect(onOpenChangeComplete).not.toHaveBeenCalled();

          finishAnimations();
          await waitFor(expectPopupClosed);
          expect(onOpenChangeComplete.mock.calls).toEqual([[false]]);
        });
      }
    });

    describe('animations', () => {
      let restoreAnimations: (() => void) | null = null;

      beforeEach(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      });

      afterEach(() => {
        restoreAnimations?.();
        restoreAnimations = null;
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
      });

      // Upstream: `skipIf(isJSDOM)`. jsdom has no `getAnimations()`, so there is no animation.
      itConformance('removes the popup when there is no exit animation defined', async () => {
        const { rerender } = renderPopup({ root: { open: true } });

        await waitFor(() => {
          expect(getPopup()).not.toBe(null);
        });

        await rerender({ root: { open: false } });
        await waitFor(expectPopupClosed);
      });

      // Upstream: `skipIf(isJSDOM || !exitAnimation)`; the exit animation is simulated.
      if (exitAnimation) {
        itConformance('hides the kept-mounted popup once the exit animation finishes', async () => {
          const animationName = `anim-${randomStringValue()}`;
          const className = `animation-test-popup-${animationName}`;
          restoreAnimations = simulateCssTransitions({
            selector: `.${className}`,
            computeStyle: (element) => (element.hasAttribute('data-ending-style') ? 'exit' : 'idle'),
          });

          const props = (open: boolean): TestedComponentProps => ({
            root: { open },
            // Popups that stay mounted after opening don't accept `keepMounted`.
            portal: alwaysMounted ? {} : { keepMounted: true },
            popup: { class: className },
          });
          const { rerender } = renderPopup(props(true));
          // Solid: upstream's `render` is async; let the open popup settle (and its style be
          // computed) before closing it.
          await expectPopupVisible();
          await rerender(props(false));

          // The popup stays visible while the exit animation runs...
          await waitFor(() => {
            expect(getPopup()).toHaveAttribute('data-ending-style');
          });
          expect(getPopup()!.getAnimations()).not.toHaveLength(0);
          expect(isInaccessible(getPopup()!)).toBe(false);

          // ...and is hidden once it finishes.
          getPopup()!
            .getAnimations()
            .forEach((animation) => animation.finish());
          await waitFor(() => {
            expect(isInaccessible(getPopup()!)).toBe(true);
          });
        });
      } else {
        it.skip('hides the kept-mounted popup once the exit animation finishes', () => {});
      }
    });
  });
}

function getTrigger() {
  return screen.getByTestId('trigger');
}

export function getPopup() {
  return screen.queryByTestId('popup');
}

// Popups that stay mounted after opening are hidden instead of removed when they close.
export function createExpectPopupClosed(alwaysMounted: PopupTestConfig['alwaysMounted']) {
  return () => {
    if (alwaysMounted) {
      // Solid: `toBeInaccessible()` is a MUI matcher.
      expect(isInaccessible(getPopup()!)).toBe(true);
    } else {
      expect(getPopup()).toBe(null);
    }
  };
}

export interface PopupTestConfig {
  /**
   * A component that renders a tree with the component to test.
   * Its props contain props to be spread on the component's parts.
   * Solid: the props are live; spread them as `{...props.root}`.
   */
  createComponent: Component<TestedComponentProps>;
  /**
   * How the popup is triggered.
   */
  triggerMouseAction: 'click' | 'hover' | 'contextmenu';
  /**
   * Solid: `render` from 'test-utils'.
   */
  render: typeof testRender;
  /**
   * Expected `role` attribute of the popup element.
   */
  expectedPopupRole?: string;
  /**
   * Expected `aria-haspopup` attribute of the trigger element.
   */
  expectedAriaHasPopupValue?: string;
  /**
   * Set to `'only-after-open'` when the popup stays mounted (inaccessible) after it first closes.
   */
  alwaysMounted?: 'only-after-open';
  /**
   * Whether the popup is modal by default, covering the page with a backdrop while open.
   * @default false
   */
  modal?: boolean;
  /**
   * Whether the popup is a combobox.
   */
  combobox?: boolean;
  /**
   * Whether the element receiving the `popup` props plays the enter and exit animations.
   * @default true
   */
  exitAnimation?: boolean;
  /**
   * Whether `onOpenChange` details name the trigger. A context menu trigger is an area rather than
   * a popup trigger, so its details don't.
   * @default true
   */
  reportsTrigger?: boolean;
  /**
   * The `reason` passed to `onOpenChange` when the trigger opens the popup.
   * @default 'trigger-hover' for hover triggers, 'trigger-press' otherwise
   */
  openReason?: string;
  /**
   * Solid: titles of cases the component can't pass yet; they stay visible as `it.skip`, and every
   * call site that uses it comments why.
   */
  skip?: string[];
}

interface OpenChangeEventDetails {
  reason: string;
  event: Event;
  cancel: () => void;
  preventUnmountOnClose: () => void;
}

type ActionsRef = { current: { close: () => void; unmount: () => void } | null };

export interface RootProps {
  actionsRef?: ActionsRef;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, eventDetails: OpenChangeEventDetails) => void;
  onOpenChangeComplete?: (open: boolean) => void;
}

interface TriggerProps {
  'data-testid'?: string;
  delay?: number;
  id?: string;
  ref?: (node: HTMLElement | null) => void;
}

interface PopupProps {
  class?: string;
  id?: string;
  'data-testid'?: string;
}

interface PortalProps {
  keepMounted?: boolean;
  container?: HTMLElement | ShadowRoot | { current: HTMLElement | ShadowRoot | null };
}

export interface TestedComponentProps {
  root?: RootProps;
  popup?: PopupProps;
  trigger?: TriggerProps;
  portal?: PortalProps;
}
