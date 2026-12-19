// Port of packages/react/src/popover/popup/PopoverPopupTransitionState.test.tsx
// Solid: upstream runs this suite in a real browser only (`describe.skipIf(isJSDOM)`). Here it runs
// under jsdom with the CSS transition simulated by `test/simulateCssTransitions` (opacity toggled
// by `[data-enter]`, as upstream's stylesheet does); `user-event` dispatches the events.
// `useIsoLayoutEffect` becomes a two-phase `createEffect`; `forwardRef` becomes a `ref` prop.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEffect, omit } from 'solid-js';
import userEvent from '@testing-library/user-event';
import { flush, render, screen, waitFor } from 'test-utils';
import { simulateCssTransitions } from '../../../test/simulateCssTransitions';
import { Popover } from '..';
import type { HTMLProps } from '../../internals/types';

type PopupState = Pick<Popover.Popup.State, 'open' | 'transitionStatus'>;

function TrackedPopup(
  props: HTMLProps & {
    state: PopupState;
    onState: (state: PopupState) => void;
  },
) {
  const elementProps = omit(props, 'state', 'onState');
  // This is the input used by transition components such as Material UI Grow.
  const enter = () => props.state.open && props.state.transitionStatus !== 'starting';
  createEffect(
    () => ({ open: props.state.open, transitionStatus: props.state.transitionStatus }),
    (state) => {
      props.onState(state);
    },
  );
  return <div {...elementProps} data-enter={enter() || undefined} />;
}

describe('Popover popup transition state', () => {
  let restoreTransitions: () => void;

  beforeEach(() => {
    restoreTransitions = simulateCssTransitions({
      selector: '.transition-state-popup',
      computeStyle: (element) => (element.hasAttribute('data-enter') ? '1' : '0'),
    });
  });

  afterEach(() => {
    restoreTransitions();
  });

  it('starts each opening once when the popup is kept mounted', async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
    const states: PopupState[] = [];
    function onState(state: PopupState) {
      const previous = states[states.length - 1];
      if (previous?.open !== state.open || previous?.transitionStatus !== state.transitionStatus) {
        states.push(state);
      }
    }
    const completed = vi.fn();

    function TestPopover() {
      return (
        <Popover.Root onOpenChangeComplete={completed}>
          <Popover.Trigger>Toggle</Popover.Trigger>
          <Popover.Portal keepMounted>
            <Popover.Positioner>
              <Popover.Popup
                class="transition-state-popup"
                render={(props, state) => (
                  <TrackedPopup {...props} state={state} onState={onState} />
                )}
              >
                Content
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    const user = userEvent.setup();
    render(() => <TestPopover />);
    const trigger = screen.getByRole('button', { name: 'Toggle' });

    // The transition lasts longer than any phase of the test, so it cannot end before it is
    // observed on a busy runner. Each phase is finished explicitly instead of waited out.
    async function finishPhase(element: HTMLElement) {
      await waitFor(() => expect(element.getAnimations().length).toBeGreaterThan(0));
      expect(completed).not.toHaveBeenCalled();
      element.getAnimations().forEach((animation) => animation.finish());
    }

    async function openPopover() {
      states.length = 0;
      completed.mockClear();
      await user.click(trigger);
      flush();
      const popup = await screen.findByRole('dialog');
      await finishPhase(popup);
      await waitFor(() => expect(completed).toHaveBeenCalledExactlyOnceWith(true));
      expect(states.filter((state) => state.open)).toEqual([
        { open: true, transitionStatus: 'starting' },
        { open: true, transitionStatus: undefined },
      ]);
      return popup;
    }

    async function closePopover(popup: HTMLElement) {
      completed.mockClear();
      await user.keyboard('{Escape}');
      flush();
      await finishPhase(popup);
      await waitFor(() => expect(completed).toHaveBeenCalledExactlyOnceWith(false));
      // `keepMounted` retains the element, so the next opening reuses it.
      expect(popup.isConnected).toBe(true);
    }

    const popup = await openPopover();
    await closePopover(popup);
    expect(await openPopover()).toBe(popup);
  });
});
