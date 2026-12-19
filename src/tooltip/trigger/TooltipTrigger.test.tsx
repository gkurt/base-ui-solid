// Port of packages/react/src/tooltip/trigger/TooltipTrigger.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function) stays alongside `describeConformance`.
// Dropped: `beforeEach(resetBrowserPointer)` (browser-only) and 'opens on delayed hover when
// rendered as a disabled toolbar button' (`skipIf(isJSDOM)`; it relies on real pointer events
// reaching a disabled-looking toolbar button).
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

async function wait(ms: number) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  flush();
}

describe('<Tooltip.Trigger />', () => {
  describeConformance((props) => <Tooltip.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    render(node) {
      return render(() => <Tooltip.Root>{node()}</Tooltip.Root>);
    },
  }));

  describe('conformance', () => {
    function renderTrigger(props: Tooltip.Trigger.Props) {
      return render(() => (
        <Tooltip.Root>
          <Tooltip.Trigger data-testid="trigger" {...props} />
        </Tooltip.Root>
      ));
    }

    it('renders a button and forwards the ref', () => {
      const ref = vi.fn();
      renderTrigger({ ref });
      const trigger = screen.getByTestId('trigger');
      expect(trigger).toBeInstanceOf(window.HTMLButtonElement);
      expect(ref).toHaveBeenCalledWith(trigger);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderTrigger({
        class: (state) => (state.open ? 'is-open' : 'is-closed'),
        style: (state) => ({ color: state.open ? 'red' : 'blue' }),
      });
      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveClass('is-closed');
      expect(trigger.style.color).toBe('blue');
    });

    it('renders the `render` function with its props and state', () => {
      renderTrigger({
        render: (props, state) => <span {...(props as any)} data-state-open={String(state.open)} />,
      });
      const trigger = screen.getByTestId('trigger');
      expect(trigger.tagName).toBe('SPAN');
      expect(trigger).toHaveAttribute('data-state-open', 'false');
    });
  });

  it('throws a descriptive error when rendered without a root or a handle', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Tooltip.Trigger>Trigger</Tooltip.Trigger>)).toThrow(
        '<Tooltip.Trigger> must be either used within a <Tooltip.Root> component or provided with a handle.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('removes `data-popup-open` as soon as `open` becomes false', async () => {
    function TooltipWithPreventedUnmount() {
      const [open, setOpen] = createSignal(false);

      return (
        <Tooltip.Root
          open={open()}
          onOpenChange={(nextOpen, eventDetails) => {
            if (!nextOpen) {
              eventDetails.preventUnmountOnClose();
            }
            setOpen(nextOpen);
          }}
        >
          <Tooltip.Trigger
            data-testid="trigger"
            delay={0}
            closeDelay={0}
            style={{ 'pointer-events': 'none' }}
          >
            Trigger
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup>Content</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      );
    }

    render(() => <TooltipWithPreventedUnmount />);
    const trigger = screen.getByTestId('trigger');

    fireEvent.mouseEnter(trigger);
    fireEvent.mouseMove(trigger);
    await flushMicrotasks();
    expect(trigger).toHaveAttribute('data-popup-open');
    expect(screen.getByText('Content')).not.toBe(null);

    fireEvent.mouseLeave(trigger);
    await flushMicrotasks();
    expect(trigger).not.toHaveAttribute('data-popup-open');
    expect(screen.getByText('Content')).not.toBe(null);
  });

  it('opens when the rendered trigger element has its own id', async () => {
    const user = userEvent.setup();
    render(() => (
      <Tooltip.Root>
        <Tooltip.Trigger
          delay={0}
          closeDelay={0}
          render={(props) => (
            <button {...props} id="custom-button" data-testid="trigger" type="button" />
          )}
        >
          Trigger
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner>
            <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    ));

    const trigger = screen.getByTestId('trigger');

    expect(trigger).toHaveAttribute('id', 'custom-button');

    await user.hover(trigger);

    await waitFor(() => {
      expect(screen.getByTestId('popup')).not.toBe(null);
    });
    expect(trigger).toHaveAttribute('data-popup-open');
  });

  describe('once the tooltip has unmounted', () => {
    it('stays closed when focus returns to the trigger after leaving the window', async () => {
      const user = userEvent.setup();
      render(() => (
        <Tooltip.Root>
          <Tooltip.Trigger>Trigger</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      await user.keyboard('[Tab]');
      expect(trigger).toHaveFocus();
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });

      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      // Leaving the window blurs the trigger, then the window, while the trigger stays the
      // active element; coming back focuses the window, then the trigger.
      fireEvent.blur(trigger);
      fireEvent.blur(window);
      fireEvent.focus(window);
      fireEvent.focus(trigger);
      await wait(50);

      expect(screen.queryByTestId('popup')).toBe(null);
    });

    it('does not request an open when its previously active trigger is hovered while the tooltip is open without a trigger', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();

      function App() {
        const [open, setOpen] = createSignal(false);
        return (
          <>
            <button type="button" onClick={() => setOpen(true)}>
              Open externally
            </button>
            <Tooltip.Root
              open={open()}
              onOpenChange={(nextOpen, eventDetails) => {
                onOpenChange(nextOpen, eventDetails);
                setOpen(nextOpen);
              }}
            >
              <Tooltip.Trigger delay={50}>Trigger</Tooltip.Trigger>
              <Tooltip.Trigger delay={50}>Other trigger</Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Positioner>
                  <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </Tooltip.Root>
          </>
        );
      }

      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      trigger.focus();
      flush();
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      trigger.blur();
      flush();
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      await user.click(screen.getByRole('button', { name: 'Open externally' }));
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      onOpenChange.mockClear();

      await user.hover(trigger);
      await wait(100);

      expect(onOpenChange).not.toHaveBeenCalled();
    });
  });
});
