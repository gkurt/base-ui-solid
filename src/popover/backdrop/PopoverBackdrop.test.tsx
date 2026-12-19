// Port of packages/react/src/popover/backdrop/PopoverBackdrop.test.tsx
//
// Solid: rewritten against `test-utils`. `RecordState`'s layout effect becomes a `createEffect` on
// the state's `transitionStatus`. `user.hover` becomes mouse events (the hover trigger only reacts
// to mouse pointer events).
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Popover.Backdrop />', () => {
  describeConformance((props) => <Popover.Backdrop {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Popover.Root open>{node()}</Popover.Root>);
    },
  }));


  it.each([false, true])(
    'does not start an entry phase when initially open (controlled=%s)',
    async (controlled) => {
      const statuses = new Set<Popover.Backdrop.State['transitionStatus']>();

      function RecordState(props: { state: Popover.Backdrop.State }) {
        createEffect(
          () => props.state.transitionStatus,
          (status) => {
            statuses.add(status);
          },
        );
        return null;
      }

      render(() => (
        <Popover.Root open={controlled ? true : undefined} defaultOpen={!controlled}>
          <Popover.Backdrop
            render={(props, state) => (
              <div {...props}>
                <RecordState state={state} />
              </div>
            )}
          />
        </Popover.Root>
      ));
      await Promise.resolve();
      flush();

      expect(statuses).toEqual(new Set([undefined]));
    },
  );

  it('sets `pointer-events: none` style on backdrop if opened by hover', async () => {
    render(() => (
      <Popover.Root>
        <Popover.Trigger delay={0} openOnHover>
          Open
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Backdrop data-testid="backdrop" />
          <Popover.Positioner>
            <Popover.Popup />
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    const trigger = screen.getByText('Open');
    fireEvent.mouseEnter(trigger);
    fireEvent.mouseMove(trigger);

    await waitFor(() => {
      expect(screen.getByTestId('backdrop').style.pointerEvents).toBe('none');
    });
  });

  it('does not set `pointer-events: none` style on backdrop if opened by click', async () => {
    const user = userEvent.setup();
    render(() => (
      <Popover.Root>
        <Popover.Trigger openOnHover>Open</Popover.Trigger>
        <Popover.Portal>
          <Popover.Backdrop data-testid="backdrop" />
          <Popover.Positioner>
            <Popover.Popup />
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    await user.click(screen.getByText('Open'));
    flush();

    await waitFor(() => {
      expect(screen.getByTestId('backdrop').style.pointerEvents).not.toBe('none');
    });
  });
});
