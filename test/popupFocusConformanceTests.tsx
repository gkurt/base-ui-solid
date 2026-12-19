// Port of packages/react/test/popupFocusConformanceTests.tsx
//
// Solid deviations:
// - No `render` option: the cases render with `test-utils`' synchronous `render(() => ...)`, and
//   `user` is a `userEvent.setup()` whose actions flush Solid afterwards. `act(fn)` becomes
//   `fn(); flush()`, `setProps` a signal.
// - `createComponent` is rendered as a component (`<CreateComponent {...props} />`), so it must read
//   `props.open`, `props.children`... where it renders them (not destructure them). `children` is a
//   getter that creates the content where the popup renders it.
// - `autoFocus` becomes `AutoFocusInput` (Solid doesn't focus an inserted `autofocus` element), and
//   the `inside` ref is cleared from `onCleanup` (Solid never calls refs with `null`).
// - `toBeInaccessible()` (chai-dom, `@mui/internal-test-utils`) becomes `isInaccessible` from
//   `@testing-library/dom`.
// - `defaultChecked` becomes `checked`.
// - 'passes the interaction type to a function, ...': user-event's `click` is a `PointerEvent` with
//   an empty `pointerType`, which `useEnhancedClickHandler` reads natively (React's synthetic
//   `onClick` has none), so the mouse open is pressed by hand.
// - `skip` (Solid-only option) lists case titles a config can't pass; skipped cases stay visible
//   as `it.skip`, and each call site comments why.
// - The `skipIf(isJSDOM)` cases run here: frames are held by `holdFrames` (rAF is a `setTimeout` in
//   `test/setup.ts`; it also restores them when a test fails while they are held), and the removed
//   button blurs itself and unmounts synchronously (`blurOnRemoval`), standing in for the browser's
//   blur on removal. Exception: 'moves focus into the popup right away when a screen reader press
//   opens it' stays `skipIf(isJSDOM)`, since `isVirtualPointerEvent` returns false under jsdom.
import { expect, vi, describe, it, onTestFinished } from 'vitest';
import userEvent from '@testing-library/user-event';
import { isInaccessible } from '@testing-library/dom';
import { createSignal, onCleanup, onSettled, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { InteractionType } from '../src/base-utils/useEnhancedClickHandler';
import { isJSDOM } from '../src/base-utils/testUtils';
import { fireEvent, flush, render, screen, waitFor } from './utils';
import { pressWithScreenReader, tapWithTouch } from './pointer';

/**
 * Focus management of a popup through its public parts:
 * - value resolution of the `initialFocus` and `finalFocus` props: elements, refs, functions and
 *   their `true`/`null`/`false`/`undefined` results, and the interaction type passed to functions
 * - where focus goes on open, the Tab order while open, and focus recovery inside the popup
 */
export function popupFocusConformanceTests(config: PopupFocusConformanceTestsConfig) {
  const {
    createComponent: CreateComponent,
    initialFocus: testInitialFocus = true,
    triggerRole = 'button',
    alwaysMounted = false,
    mouseCloseType = 'mouse',
    focusTrap,
    restoreFocus,
    immediateScreenReaderFocus = true,
    skip = [],
  } = config;

  function testCase(title: string, fn: () => Promise<void>) {
    (skip.includes(title) ? it.skip : it)(title, fn);
  }

  function Test(props: {
    popupProps?: PopupFocusProps;
    withPopupInputs?: boolean;
    content?: () => JSX.Element;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    keepMounted?: boolean;
  }) {
    const outsideRef: FocusTargets['outside'] = { current: null };
    const insideRef: FocusTargets['inside'] = { current: null };

    const targets: FocusTargets = { outside: outsideRef, inside: insideRef };
    const resolve = (value: PopupFocusPropFactory) =>
      typeof value === 'function' ? value(targets) : value;

    return (
      <div>
        <input data-testid="outside-before" />
        <CreateComponent
          data-testid="popup"
          open={props.open}
          onOpenChange={props.onOpenChange}
          keepMounted={props.keepMounted}
          initialFocus={resolve(props.popupProps?.initialFocus)}
          finalFocus={resolve(props.popupProps?.finalFocus)}
        >
          {props.content?.() ??
            (props.withPopupInputs ? (
              <>
                <input data-testid="inside-1" />
                <InsideInput insideRef={insideRef} />
              </>
            ) : null)}
        </CreateComponent>
        <input
          data-testid="outside-target"
          ref={(element) => {
            outsideRef.current = element;
          }}
        />
        <div aria-live="polite" data-testid="live-region" />
      </div>
    );
  }

  // A combobox trigger is named by its label rather than its content, so find it by role alone.
  // It precedes any combobox inside the popup.
  const getTrigger = () =>
    triggerRole === 'combobox'
      ? screen.getAllByRole('combobox')[0]
      : screen.getByRole('button', { name: 'Open' });

  const getPopup = () => screen.getByTestId('popup');

  function expectClosed() {
    if (alwaysMounted) {
      expect(isInaccessible(screen.getByText('Close'))).toBe(true);
    } else {
      expect(screen.queryByText('Close')).toBe(null);
    }
  }

  async function findClickableClose() {
    const close = await screen.findByText('Close');
    // Positioners ignore pointer events until they have been positioned.
    await waitFor(() => {
      expect(getComputedStyle(close).pointerEvents).not.toBe('none');
    });
    return close;
  }

  async function closeWithPointer(user: User) {
    await user.click(await findClickableClose());
  }

  // Screen readers re-sync focus to their cursor right after a synthesized press, so a focus
  // that lands a frame later gets pulled back to the trigger.
  // Adapters can skip this known limitation of the current implementation without
  // requiring an implementation that fixes it to fail. A screen reader press can't be detected
  // under jsdom (`isVirtualPointerEvent` returns false there).
  it.skipIf(isJSDOM || !immediateScreenReaderFocus)(
    'moves focus into the popup right away when a screen reader press opens it',
    async () => {
      render(() => <Test withPopupInputs />);
      const runFrames = holdFrames();

      pressWithScreenReader(getTrigger());
      await flushMicrotasks();
      try {
        expect(getPopup()).toContainElement(document.activeElement as HTMLElement);
      } finally {
        await runFrames();
      }
    },
  );

  if (testInitialFocus) {
    describe('prop: initialFocus', () => {
      testCase('focuses the first focusable element by default', async () => {
        const user = setupUser();
        render(() => <Test withPopupInputs />);

        await user.click(getTrigger());
        await waitFor(() => {
          expect(screen.getByTestId('inside-1')).toHaveFocus();
        });
      });

      testCase('focuses the checked radio of a named group by default', async () => {
        const user = setupUser();
        render(() => (
          <Test
            content={() => (
              <>
                <input type="radio" name="group" value="one" data-testid="radio-one" />
                <input type="radio" name="group" value="two" data-testid="radio-two" checked />
              </>
            )}
          />
        ));

        await user.click(getTrigger());
        await waitFor(() => {
          expect(screen.getByTestId('radio-two')).toHaveFocus();
        });
      });

      testCase('focuses an element with autoFocus by default', async () => {
        const user = setupUser();
        render(() => (
          <Test
            content={() => (
              <>
                <input data-testid="inside-1" />
                <AutoFocusInput data-testid="auto" />
              </>
            )}
          />
        ));

        await user.click(getTrigger());
        await waitFor(() => {
          expect(screen.getByTestId('auto')).toHaveFocus();
        });
      });

      function pressTrigger() {
        const trigger = getTrigger();
        fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
        fireEvent.mouseDown(trigger, { detail: 1 });
        fireEvent.pointerUp(trigger, { pointerType: 'mouse' });
        fireEvent.mouseUp(trigger, { detail: 1 });
        fireEvent.click(trigger, { detail: 1 });
      }

      testCase('moves focus into the popup one frame after a mouse press opens it', async () => {
        render(() => <Test withPopupInputs />);
        const runFrames = holdFrames();

        pressTrigger();
        await flushMicrotasks();
        // Solid: positioning settles over more microtasks than `flushMicrotasks` drains.
        await waitFor(() => {
          expect(screen.getByTestId('inside-1')).toBeVisible();
        });
        expect(screen.getByTestId('inside-1')).not.toHaveFocus();

        await runFrames();
        await waitFor(() => {
          expect(screen.getByTestId('inside-1')).toHaveFocus();
        });
      });

      // Focusing an input would open the virtual keyboard.
      testCase('focuses the popup instead of its first input when a tap opens it', async () => {
        render(() => <Test withPopupInputs />);

        tapWithTouch(getTrigger());

        await waitFor(() => {
          expect(getPopup()).toHaveFocus();
        });
        expect(screen.getByTestId('inside-1')).not.toHaveFocus();
      });

      testCase('focuses the element of a ref', async () => {
        const user = setupUser();
        render(() => (
          <Test withPopupInputs popupProps={{ initialFocus: ({ inside }) => inside }} />
        ));

        await user.click(getTrigger());
        await waitFor(() => {
          expect(screen.getByTestId('inside-2')).toHaveFocus();
        });
      });

      it.each([
        {
          name: 'an element',
          returns: ({ inside }: FocusTargets) => inside.current,
          focused: 'inside-2',
        },
        // `true` and `null` keep the default target, so the spy proves the function was consulted.
        { name: 'true', returns: () => true, focused: 'inside-1' },
        { name: 'null', returns: () => null, focused: 'inside-1' },
      ])(
        'focuses the right element when a function returns $name',
        async ({ returns, focused }) => {
          const initialFocusSpy = vi.fn();
          const user = setupUser();
          render(() => (
            <Test
              withPopupInputs
              popupProps={{
                initialFocus: (targets) => (openType: InteractionType) => {
                  initialFocusSpy(openType);
                  return returns(targets);
                },
              }}
            />
          ));

          await user.click(getTrigger());
          await waitFor(() => {
            expect(screen.getByTestId(focused)).toHaveFocus();
          });
          expect(initialFocusSpy).toHaveBeenCalledTimes(1);
        },
      );

      testCase('does not move focus when `false`', async () => {
        const user = setupUser();
        render(() => <Test withPopupInputs popupProps={{ initialFocus: false }} />);

        const trigger = getTrigger();
        await user.click(trigger);
        await screen.findByText('Close');
        await waitSingleFrame();

        expect(trigger).toHaveFocus();
      });

      testCase(
        'passes the interaction type to a function, and does nothing when it returns undefined',
        async () => {
          const initialFocusSpy = vi.fn();
          const user = setupUser();

          render(() => (
            <Test
              withPopupInputs
              popupProps={{
                initialFocus:
                  ({ inside }) =>
                  (openType: InteractionType) => {
                    initialFocusSpy(openType);
                    return openType === 'keyboard' ? inside.current : undefined;
                  },
              }}
            />
          ));

          const trigger = getTrigger();

          // Solid: pressed by hand (see the header): `fireEvent.click` is a `MouseEvent`.
          fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
          fireEvent.mouseDown(trigger, { detail: 1 });
          trigger.focus();
          fireEvent.pointerUp(trigger, { pointerType: 'mouse' });
          fireEvent.mouseUp(trigger, { detail: 1 });
          fireEvent.click(trigger, { detail: 1 });
          await waitFor(() => {
            expect(initialFocusSpy).toHaveBeenLastCalledWith('mouse');
          });
          expect(trigger).toHaveFocus();

          await user.keyboard('[Escape]');
          await waitFor(() => {
            expectClosed();
          });

          trigger.focus();
          flush();
          await user.keyboard('[Enter]');
          await waitFor(() => {
            expect(screen.getByTestId('inside-2')).toHaveFocus();
          });
          expect(initialFocusSpy).toHaveBeenLastCalledWith('keyboard');

          await user.keyboard('[Escape]');
          await waitFor(() => {
            expectClosed();
          });

          fireEvent.pointerDown(trigger, { pointerType: 'touch' });
          fireEvent.click(trigger, { detail: 1 });
          await waitFor(() => {
            expect(initialFocusSpy).toHaveBeenLastCalledWith('touch');
          });
          expect(initialFocusSpy).toHaveBeenCalledTimes(3);
        },
      );

      testCase('is not called again when the popup closes', async () => {
        const initialFocusSpy = vi.fn();
        const user = setupUser();

        render(() => (
          <Test
            withPopupInputs
            popupProps={{
              initialFocus:
                ({ inside }) =>
                () => {
                  initialFocusSpy();
                  return inside.current;
                },
            }}
          />
        ));

        await user.click(getTrigger());
        await waitFor(() => {
          expect(screen.getByTestId('inside-2')).toHaveFocus();
        });
        expect(initialFocusSpy).toHaveBeenCalledTimes(1);

        await closeWithPointer(user);
        await waitFor(() => {
          expect(getTrigger()).toHaveFocus();
        });
        expect(initialFocusSpy).toHaveBeenCalledTimes(1);
      });
    });
  }

  describe('prop: finalFocus', () => {
    testCase('uses the latest finalFocus target without moving focus while open', async () => {
      const [popupProps, setPopupProps] = createSignal<PopupFocusProps>({
        finalFocus: () => () => screen.getByTestId('outside-before'),
      });
      const user = setupUser();
      render(() => <Test withPopupInputs popupProps={popupProps()} />);
      await user.click(getTrigger());
      await findClickableClose();
      const inside = screen.getByTestId('inside-1');
      inside.focus();
      flush();
      expect(inside).toHaveFocus();

      setPopupProps({ finalFocus: ({ outside }: FocusTargets) => outside });
      flush();
      await waitSingleFrame();
      expect(inside).toHaveFocus();

      await closeWithPointer(user);

      await waitFor(() => {
        expect(screen.getByTestId('outside-target')).toHaveFocus();
      });
    });

    testCase(
      'clears the keyboard close type before a programmatic close in the next keepMounted session',
      async () => {
        const finalFocus = vi.fn((_closeType: InteractionType) => true);
        const [open, setOpen] = createSignal(false);
        const user = setupUser();
        render(() => (
          <Test
            withPopupInputs
            keepMounted
            open={open()}
            onOpenChange={setOpen}
            popupProps={{ finalFocus: () => finalFocus }}
          />
        ));
        const trigger = getTrigger();
        await user.click(trigger);
        await findClickableClose();
        const popup = getPopup();
        screen.getByTestId('inside-1').focus();
        flush();
        expect(screen.getByTestId('inside-1')).toHaveFocus();

        await user.keyboard('[Escape]');
        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });
        expect(finalFocus).toHaveBeenLastCalledWith('keyboard');
        expect(getPopup()).toBe(popup);
        expect(isInaccessible(popup)).toBe(true);
        finalFocus.mockClear();

        setOpen(true);
        flush();
        await findClickableClose();
        screen.getByTestId('inside-1').focus();
        flush();
        expect(screen.getByTestId('inside-1')).toHaveFocus();
        setOpen(false);
        flush();

        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });
        expect(finalFocus).toHaveBeenLastCalledWith('');
        expect(finalFocus).not.toHaveBeenCalledWith('keyboard');
        expect(getPopup()).toBe(popup);
        expect(isInaccessible(popup)).toBe(true);
      },
    );

    testCase('focuses the trigger by default', async () => {
      const user = setupUser();
      render(() => <Test />);

      await user.click(getTrigger());
      await closeWithPointer(user);

      await waitFor(() => {
        expect(getTrigger()).toHaveFocus();
      });
    });

    testCase('focuses the element of a ref', async () => {
      const user = setupUser();
      render(() => <Test popupProps={{ finalFocus: ({ outside }) => outside }} />);

      await user.click(getTrigger());
      await closeWithPointer(user);

      await waitFor(() => {
        expect(screen.getByTestId('outside-target')).toHaveFocus();
      });
    });

    it.each([
      {
        name: 'an element',
        returns: ({ outside }: FocusTargets) => outside.current,
        getFocused: () => screen.getByTestId('outside-target'),
      },
      // `true` and `null` keep the default target, so the spy proves the function was consulted.
      { name: 'true', returns: () => true, getFocused: getTrigger },
      { name: 'null', returns: () => null, getFocused: getTrigger },
    ])(
      'focuses the right element when a function returns $name',
      async ({ returns, getFocused }) => {
        const finalFocusSpy = vi.fn();
        const user = setupUser();
        render(() => (
          <Test
            popupProps={{
              finalFocus: (targets) => (closeType: InteractionType) => {
                finalFocusSpy(closeType);
                return returns(targets);
              },
            }}
          />
        ));

        await user.click(getTrigger());
        await closeWithPointer(user);

        await waitFor(() => {
          expect(getFocused()).toHaveFocus();
        });
        expect(finalFocusSpy).toHaveBeenCalledTimes(1);
      },
    );

    testCase(
      'focuses the first tabbable element inside a target that is not focusable',
      async () => {
        function WrapperTest() {
          const wrapperRef: { current: HTMLDivElement | null } = {
            current: null,
          };
          return (
            <div>
              <CreateComponent data-testid="popup" initialFocus={undefined} finalFocus={wrapperRef}>
                <input data-testid="inside-1" />
              </CreateComponent>
              <div
                ref={(element) => {
                  wrapperRef.current = element;
                }}
              >
                <button>Wrapper target</button>
              </div>
            </div>
          );
        }
        const user = setupUser();
        render(() => <WrapperTest />);

        await user.click(getTrigger());
        await findClickableClose();
        screen.getByTestId('inside-1').focus();
        flush();
        await closeWithPointer(user);

        await waitFor(() => {
          expect(screen.getByRole('button', { name: 'Wrapper target' })).toHaveFocus();
        });
      },
    );

    it.each([
      { name: 'false', result: false },
      { name: 'undefined', result: undefined },
    ])('does not move focus when a function returns $name', async ({ result }) => {
      const user = setupUser();
      render(() => <Test withPopupInputs popupProps={{ finalFocus: () => () => result }} />);

      await user.click(getTrigger());
      await findClickableClose();
      screen.getByTestId('inside-1').focus();
      flush();
      await closeWithPointer(user);
      await waitFor(() => {
        expectClosed();
      });
      await waitSingleFrame();

      expect(getTrigger()).not.toHaveFocus();
    });

    testCase('calls a function while the refs inside the popup are still set', async () => {
      const user = setupUser();
      render(() => (
        <Test
          withPopupInputs
          popupProps={{
            finalFocus:
              ({ inside, outside }) =>
              () =>
                inside.current ? outside.current : true,
          }}
        />
      ));

      await user.click(getTrigger());
      await closeWithPointer(user);

      await waitFor(() => {
        expect(screen.getByTestId('outside-target')).toHaveFocus();
      });
    });

    it.each([
      { name: 'shows', closeWith: 'keyboard', focusVisible: true },
      // The browser's own heuristics decide.
      { name: 'leaves', closeWith: 'pointer', focusVisible: undefined },
    ])(
      '$name the focus ring of the trigger it returns to after a $closeWith close',
      async ({ closeWith, focusVisible }) => {
        const user = setupUser();
        render(() => <Test withPopupInputs />);
        const trigger = getTrigger();
        await user.click(trigger);
        await findClickableClose();
        screen.getByTestId('inside-1').focus();
        flush();
        const focusSpy = vi.spyOn(trigger, 'focus');

        if (closeWith === 'keyboard') {
          await user.keyboard('[Escape]');
        } else {
          await closeWithPointer(user);
        }

        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });
        expect((focusSpy.mock.lastCall?.[0] as any)?.focusVisible).toBe(focusVisible);
      },
    );

    testCase('does not scroll the page to the trigger it returns focus to', async () => {
      const user = setupUser();
      render(() => <Test withPopupInputs />);
      const trigger = getTrigger();
      await user.click(trigger);
      await findClickableClose();
      screen.getByTestId('inside-1').focus();
      flush();
      const focusSpy = vi.spyOn(trigger, 'focus');

      await user.keyboard('[Escape]');

      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(focusSpy.mock.lastCall?.[0]?.preventScroll).toBe(true);
    });

    testCase('does not move focus when `false`', async () => {
      const user = setupUser();
      render(() => <Test popupProps={{ finalFocus: false }} />);

      await user.click(getTrigger());
      // Focus must have moved into the popup before the close for the result to mean anything.
      await waitFor(() => {
        expect(getPopup()).toContainElement(document.activeElement as HTMLElement);
      });
      await closeWithPointer(user);
      await waitFor(() => {
        expectClosed();
      });
      await waitSingleFrame();

      expect(getTrigger()).not.toHaveFocus();
      if (!alwaysMounted) {
        // The focused close control was removed, so focus falls back to the body.
        // eslint-disable-next-line vitest/no-conditional-expect -- a kept-mounted close control is not removed, so focus doesn't fall back
        expect(document.body).toHaveFocus();
      }
    });

    // Some browsers and assistive technology dispatch clicks as a `PointerEvent` with an empty
    // `pointerType`, so the close type comes from the press before it and the click count.
    it.each([
      {
        name: 'no click count after a mouse press',
        pointerType: 'mouse',
        detail: 0,
        closeType: 'keyboard',
      },
      {
        name: 'a click count after a touch press',
        pointerType: 'touch',
        detail: 1,
        closeType: 'touch',
      },
      {
        name: 'a click count after a pen press',
        pointerType: 'pen',
        detail: 1,
        closeType: 'pen',
      },
    ])(
      'passes the close type of a click without a pointer type and $name',
      async ({ pointerType, detail, closeType }) => {
        const finalFocusSpy = vi.fn();
        const user = setupUser();
        render(() => <Test popupProps={{ finalFocus: () => finalFocusSpy }} />);
        await user.click(getTrigger());
        const close = await findClickableClose();

        fireEvent.pointerDown(close, { pointerType });
        fireEvent(
          close,
          new PointerEvent('click', {
            bubbles: true,
            cancelable: true,
            detail,
            pointerType: '',
          }),
        );

        await waitFor(() => {
          expect(finalFocusSpy).toHaveBeenCalledTimes(1);
        });
        expect(finalFocusSpy).toHaveBeenCalledWith(closeType);
      },
    );

    testCase('passes the close type to a function', async () => {
      const finalFocusSpy = vi.fn();
      const user = setupUser();

      render(() => (
        <Test
          popupProps={{
            finalFocus:
              ({ outside }) =>
              (closeType: InteractionType) => {
                finalFocusSpy(closeType);
                return closeType === 'keyboard' ? outside.current : true;
              },
          }}
        />
      ));

      const trigger = getTrigger();

      await user.click(trigger);
      // user-event's synthetic clicks carry no pointer type, so the mouse press is dispatched
      // directly.
      const close = await findClickableClose();
      fireEvent.pointerDown(close, { pointerType: 'mouse' });
      fireEvent.click(close, { detail: 1 });
      await waitFor(() => {
        expectClosed();
      });
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(finalFocusSpy).toHaveBeenNthCalledWith(1, mouseCloseType);

      await user.click(trigger);
      await screen.findByText('Close');
      await waitSingleFrame();
      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.getByTestId('outside-target')).toHaveFocus();
      });
      expect(finalFocusSpy).toHaveBeenNthCalledWith(2, 'keyboard');
      expect(finalFocusSpy).toHaveBeenCalledTimes(2);
    });
  });

  if (focusTrap !== undefined) {
    describe('Tab order', () => {
      async function renderOpen() {
        const user = setupUser();
        render(() => <Test withPopupInputs popupProps={{ initialFocus: false }} />);
        await user.click(getTrigger());
        await findClickableClose();
        return user;
      }

      if (focusTrap) {
        testCase('wraps focus within the popup on Tab and Shift+Tab', async () => {
          const user = await renderOpen();
          const close = screen.getByText('Close');

          close.focus();
          flush();
          await user.tab();
          expect(screen.getByTestId('inside-1')).toHaveFocus();

          await user.tab({ shift: true });
          expect(close).toHaveFocus();
        });

        testCase(
          'hides the content outside the popup from assistive technology while open',
          async () => {
            const user = setupUser();
            render(() => <Test />);
            const outside = screen.getByTestId('outside-target');
            expect(isHiddenFromAssistiveTechnology(outside)).toBe(false);

            await user.click(getTrigger());
            await findClickableClose();
            expect(isHiddenFromAssistiveTechnology(outside)).toBe(true);

            await user.keyboard('[Escape]');
            await waitFor(() => {
              expectClosed();
            });
            expect(isHiddenFromAssistiveTechnology(outside)).toBe(false);
          },
        );

        testCase(
          'keeps live regions outside the popup exposed to assistive technology while open',
          async () => {
            await renderOpen();

            expect(isHiddenFromAssistiveTechnology(screen.getByTestId('outside-target'))).toBe(
              true,
            );
            expect(isHiddenFromAssistiveTechnology(screen.getByTestId('live-region'))).toBe(false);
          },
        );
      } else {
        testCase(
          'keeps the content outside the popup exposed to assistive technology while open',
          async () => {
            await renderOpen();

            expect(isHiddenFromAssistiveTechnology(screen.getByTestId('outside-target'))).toBe(
              false,
            );
          },
        );

        testCase('keeps the popup content exposed to assistive technology while open', async () => {
          await renderOpen();

          expect(isHiddenFromAssistiveTechnology(getPopup())).toBe(false);
          expect(isHiddenFromAssistiveTechnology(screen.getByTestId('inside-1'))).toBe(false);
          expect(isHiddenFromAssistiveTechnology(screen.getByText('Close'))).toBe(false);
        });

        testCase('moves focus from the trigger into the popup on Tab', async () => {
          const user = await renderOpen();

          getTrigger().focus();
          flush();
          await user.tab();

          expect(screen.getByTestId('inside-1')).toHaveFocus();
        });

        testCase(
          'moves focus from the start of the popup back to the trigger on Shift+Tab',
          async () => {
            const user = await renderOpen();

            screen.getByTestId('inside-1').focus();
            flush();
            await user.tab({ shift: true });

            expect(getTrigger()).toHaveFocus();
          },
        );

        testCase(
          'closes and moves focus from the end of the popup to the element after the trigger on Tab',
          async () => {
            const user = await renderOpen();

            // List items aren't always tabbable, so start from the last input or button.
            const last = Array.from(getPopup().querySelectorAll('input, button')).at(
              -1,
            ) as HTMLElement;
            last.focus();
            flush();
            expect(last).toHaveFocus();
            await user.tab();

            expect(screen.getByTestId('outside-target')).toHaveFocus();
            await waitFor(() => {
              expectClosed();
            });
          },
        );
      }
    });
  }

  if (restoreFocus === 'tabbable') {
    describe('focus recovery to a tabbable element', () => {
      function RemovedOnClick(props: { tabindex?: number }) {
        const [mounted, setMounted] = createSignal(true);
        return (
          <Show when={mounted()}>
            <button
              tabindex={props.tabindex}
              onClick={(event) => {
                blurOnRemoval(event.currentTarget);
                setMounted(false);
                flush();
              }}
            >
              Remove
            </button>
          </Show>
        );
      }

      async function renderAndFocusRemovable(removable: () => JSX.Element) {
        const user = setupUser();
        render(() => (
          <Test
            content={() => (
              <>
                <input data-testid="inside-1" />
                {removable()}
                <input data-testid="inside-2" />
              </>
            )}
          />
        ));
        await user.click(getTrigger());
        const remove = await screen.findByText('Remove');
        await waitFor(() => {
          expect(getComputedStyle(remove).pointerEvents).not.toBe('none');
        });
        screen.getByTestId('inside-1').focus();
        flush();
        remove.focus();
        flush();
        expect(remove).toHaveFocus();
        return { user, remove };
      }

      testCase(
        'moves focus to the last tabbable element in the popup when the focused element inside it is removed',
        async () => {
          const { user, remove } = await renderAndFocusRemovable(() => <RemovedOnClick />);

          await user.click(remove);

          await waitFor(() => {
            expect(screen.getByTestId('inside-2')).toHaveFocus();
          });
        },
      );

      testCase(
        'moves focus back to the tabbable element focused before a removed element that is not tabbable',
        async () => {
          const { user, remove } = await renderAndFocusRemovable(() => (
            <RemovedOnClick tabindex={-1} />
          ));

          await user.click(remove);

          await waitFor(() => {
            expect(screen.getByTestId('inside-1')).toHaveFocus();
          });
        },
      );
    });
  }

  if (restoreFocus === 'popup') {
    describe('focus recovery', () => {
      function RemovedOnClick() {
        const [mounted, setMounted] = createSignal(true);
        return (
          <Show when={mounted()}>
            <button
              onClick={(event) => {
                blurOnRemoval(event.currentTarget);
                setMounted(false);
                flush();
              }}
            >
              Remove
            </button>
          </Show>
        );
      }

      async function renderWithRemovable() {
        const user = setupUser();
        render(() => (
          <Test
            content={() => (
              <>
                <RemovedOnClick />
                <input data-testid="inside-1" />
              </>
            )}
          />
        ));
        await user.click(getTrigger());
        const remove = await screen.findByText('Remove');
        await waitFor(() => {
          expect(getComputedStyle(remove).pointerEvents).not.toBe('none');
        });
        remove.focus();
        flush();
        expect(remove).toHaveFocus();
        return user;
      }

      // Focus moves to the popup right away and again on the next frame, as focus can be lost
      // twice when the removed element was the last one focused.
      it.each([
        {
          name: 'keeps focus that moved elsewhere before the next frame',
          moveFocus: () => screen.getByTestId('inside-1').focus(),
          getFocused: () => screen.getByTestId('inside-1'),
        },
        {
          name: 'moves focus to the popup again when it is lost again before the next frame',
          moveFocus: () => (document.activeElement as HTMLElement).blur(),
          getFocused: () => getPopup(),
        },
      ])('$name', async ({ moveFocus, getFocused }) => {
        await renderWithRemovable();
        // Lets a frame that the shared scheduler requested earlier run first, as it would otherwise
        // run the re-focus before the held frames do.
        await waitSingleFrame();
        const runFrames = holdFrames();
        fireEvent.click(screen.getByText('Remove'));
        await flushMicrotasks();
        expect(getPopup()).toHaveFocus();

        moveFocus();
        flush();
        await runFrames();

        expect(getFocused()).toHaveFocus();
      });

      testCase(
        'moves focus to the popup when the focused element inside it is removed',
        async () => {
          const user = setupUser();
          render(() => <Test content={() => <RemovedOnClick />} />);
          await user.click(getTrigger());
          const remove = await screen.findByText('Remove');
          await waitFor(() => {
            expect(getComputedStyle(remove).pointerEvents).not.toBe('none');
          });

          remove.focus();
          flush();
          expect(remove).toHaveFocus();
          await user.click(remove);

          await findClickableClose();
          const popup = getPopup();
          await waitFor(() => {
            expect(popup).toHaveFocus();
          });
        },
      );
    });
  }
}

type User = ReturnType<typeof setupUser>;

// user-event dispatches native events; Solid's writes become visible after a flush.
function setupUser() {
  const user = userEvent.setup();
  return {
    async click(element: Element) {
      await user.click(element);
      flush();
    },
    async keyboard(keys: string) {
      await user.keyboard(keys);
      flush();
    },
    async tab(options?: { shift?: boolean }) {
      await user.tab(options);
      flush();
    },
  };
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

// Upstream `waitSingleFrame` from `#test-utils`, inside `act`.
async function waitSingleFrame() {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
  flush();
}

// `autoFocus` of a React input: Solid doesn't focus an inserted `autofocus` element, so it
// focuses itself once mounted (PORTING.md).
function AutoFocusInput(props: { 'data-testid': string }) {
  let element!: HTMLInputElement;
  onSettled(() => {
    element.focus();
  });
  return <input data-testid={props['data-testid']} autofocus ref={element} />;
}

// React sets a ref to `null` when its element unmounts; Solid never calls refs with `null`, so the
// owner clears it.
function InsideInput(props: { insideRef: { current: HTMLInputElement | null } }) {
  onCleanup(() => {
    props.insideRef.current = null;
  });
  return (
    <input
      data-testid="inside-2"
      ref={(element) => {
        props.insideRef.current = element;
      }}
    />
  );
}

// Browsers blur the focused element when it is removed, which `FloatingFocusManager`'s
// `focusout` listener reacts to; jsdom only resets `activeElement`. Solid-only stand-in: the
// handler blurs the element, then removes it with a synchronous flush, so it is gone by the time
// the listener's microtask runs, as in a browser.
function blurOnRemoval(element: HTMLElement) {
  if (document.activeElement === element) {
    element.blur();
  }
}

// Holds the animation frames requested from now on until the test runs them.
// Solid: also restores the frame functions when a test fails while they are held.
function holdFrames() {
  onTestFinished(() => {
    vi.mocked(window.requestAnimationFrame).mockRestore?.();
    vi.mocked(window.cancelAnimationFrame).mockRestore?.();
  });
  const frames = new Map<number, FrameRequestCallback>();
  let lastId = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    lastId += 1;
    frames.set(lastId, callback);
    return lastId;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    frames.delete(id);
  });
  return async () => {
    vi.mocked(window.requestAnimationFrame).mockRestore();
    vi.mocked(window.cancelAnimationFrame).mockRestore();
    frames.forEach((callback) => callback(performance.now()));
    flush();
    await flushMicrotasks();
  };
}

function isHiddenFromAssistiveTechnology(element: Element) {
  return element.closest('[aria-hidden="true"], [inert]') !== null;
}

interface FocusTargets {
  /**
   * An input rendered after the popup, outside of it.
   */
  outside: { current: HTMLInputElement | null };
  /**
   * The second of two inputs rendered inside the popup.
   */
  inside: { current: HTMLInputElement | null };
}

type FocusPropValue =
  | boolean
  | { current: HTMLElement | null }
  | ((interactionType: InteractionType) => boolean | HTMLElement | null | void)
  | undefined;

/**
 * A plain value, or a factory that builds the prop value from the test's focus targets.
 */
type PopupFocusPropFactory = boolean | undefined | ((targets: FocusTargets) => FocusPropValue);

interface PopupFocusProps {
  initialFocus?: PopupFocusPropFactory;
  finalFocus?: PopupFocusPropFactory;
}

export interface PopupFocusComponentProps {
  'data-testid': string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  keepMounted?: boolean;
  initialFocus: FocusPropValue;
  finalFocus: FocusPropValue;
  children: JSX.Element;
}

export interface PopupFocusConformanceTestsConfig {
  /**
   * Returns the popup tree. It must render a trigger labeled "Open", pass `initialFocus` and
   * `finalFocus` and `data-testid` to the popup, forward `open` to the root and `keepMounted` to
   * the portal, and render `children` followed by a control labeled "Close" that
   * closes the popup when clicked.
   *
   * Solid: rendered as a component; read the props where they render (don't destructure them).
   */
  createComponent: (props: PopupFocusComponentProps) => JSX.Element;
  /**
   * Whether the popup accepts `initialFocus`.
   * @default true
   */
  initialFocus?: boolean;
  /**
   * The role of the trigger. A `button` trigger must be labeled "Open"; a `combobox` trigger must
   * come before any other `combobox`.
   * @default 'button'
   */
  triggerRole?: 'button' | 'combobox';
  /**
   * Whether the popup stays mounted (inaccessible) after it closes.
   * @default false
   */
  alwaysMounted?: boolean;
  /**
   * The close type passed to a `finalFocus` function when the "Close" control is clicked with a
   * mouse. Only set it to document a popup whose close control doesn't report the pointer type.
   * @default 'mouse'
   */
  mouseCloseType?: InteractionType;
  /**
   * Whether Tab is trapped inside the open popup (`true`), or moves through it in the order of
   * the trigger (`false`). Leave it unset for popups whose content isn't in the Tab order.
   */
  focusTrap?: boolean;
  /**
   * Where focus goes when the focused element inside the popup is removed: the popup itself
   * (`'popup'`), or a tabbable element inside it (`'tabbable'`). Leave it unset to skip these tests.
   */
  restoreFocus?: 'popup' | 'tabbable';
  /**
   * Whether the implementation focuses immediately after a screen reader press.
   * Set to false only for an implementation with this known limitation.
   * @default true
   */
  immediateScreenReaderFocus?: boolean;
  /**
   * Solid-only: titles of cases (not `it.each` ones) this config can't pass. Each call site
   * comments why.
   */
  skip?: string[];
}
