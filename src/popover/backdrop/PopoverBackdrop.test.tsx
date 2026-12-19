// Port of packages/react/src/popover/backdrop/PopoverBackdrop.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function) stays alongside `describeConformance`. `RecordState`'s layout effect becomes a
// `createEffect` on the state's `transitionStatus`. `user.hover` becomes mouse events (the hover
// trigger only reacts to mouse pointer events).
import { describe, expect, it, vi } from 'vitest';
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

  describe('conformance', () => {
    function renderBackdrop(props: Popover.Backdrop.Props) {
      return render(() => (
        <Popover.Root open>
          <Popover.Backdrop data-testid="backdrop" {...props} />
        </Popover.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderBackdrop({ ref });
      const backdrop = screen.getByTestId('backdrop');
      expect(backdrop).toBeInstanceOf(window.HTMLDivElement);
      expect(backdrop).toHaveAttribute('role', 'presentation');
      expect(ref).toHaveBeenCalledWith(backdrop);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderBackdrop({
        class: (state) => (state.open ? 'is-open' : 'is-closed'),
        style: { color: 'red' },
      });
      const backdrop = screen.getByTestId('backdrop');
      expect(backdrop).toHaveClass('is-open');
      expect(backdrop.style.color).toBe('red');
    });

    it('renders the `render` function with its props and state', () => {
      renderBackdrop({
        render: (props, state) => <section {...props} data-state-open={String(state.open)} />,
      });
      const backdrop = screen.getByTestId('backdrop');
      expect(backdrop.tagName).toBe('SECTION');
      expect(backdrop).toHaveAttribute('data-state-open', 'true');
    });
  });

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
