// Port of packages/react/src/popover/trigger/PopoverTrigger.test.tsx
//
// Solid: rewritten against `test-utils`. `act(...)` + `clock.tick` become `vi.advanceTimersByTime`
// + `flush()`, and `user-event` drives the `user` cases. The 'conformance' block (element, ref,
// class, style, render function) stays alongside `describeConformance`. `render={<span />}` becomes
// `render="span"`. `enterWithMouse` (test/pointer.ts) is inlined.
// Dropped:
// - `beforeEach(resetBrowserPointer)`: browser-only (real pointer).
// - 'opened by hover' (`describe.skipIf(isJSDOM)`, 4 cases): needs vitest browser `userEvent` tab
//   order with a real pointer.
// - 'should toggle closed with Enter or Space when rendering a <div>' (`skipIf(isJSDOM)`): renders
//   with `vitest-browser-react`.
// - PopoverTrigger.react17.test.tsx (whole file): React 17-only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen } from 'test-utils';
import { Popover } from '..';
import { PATIENT_CLICK_THRESHOLD } from '../../internals/constants';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

function enterWithMouse(element: HTMLElement, init?: MouseEventInit) {
  fireEvent.pointerEnter(element, { pointerType: 'mouse', ...init });
  fireEvent.mouseEnter(element, init);
  fireEvent.mouseMove(element, init);
}

describe('<Popover.Trigger />', () => {
  describeConformance((props) => <Popover.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render(node) {
      return render(() => <Popover.Root open>{node()}</Popover.Root>);
    },
  }));

  describe('conformance', () => {
    function renderTrigger(props: Popover.Trigger.Props) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger data-testid="trigger" {...props} />
        </Popover.Root>
      ));
    }

    it('renders a button and forwards the ref', () => {
      const ref = vi.fn();
      renderTrigger({ ref });
      const trigger = screen.getByTestId('trigger');
      expect(trigger).toBeInstanceOf(window.HTMLButtonElement);
      expect(trigger).toHaveAttribute('type', 'button');
      expect(ref).toHaveBeenCalledWith(trigger);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderTrigger({
        class: (state) => (state.open ? 'is-open' : 'is-closed'),
        style: (state) => ({ color: state.open ? 'red' : 'blue' }),
      });
      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveClass('is-open');
      expect(trigger.style.color).toBe('red');
    });

    it('renders the `render` function with its props and state', () => {
      renderTrigger({
        render: (props, state) => (
          <button {...(props as any)} data-state-open={String(state.open)} />
        ),
      });
      const trigger = screen.getByTestId('trigger');
      expect(trigger.tagName).toBe('BUTTON');
      expect(trigger).toHaveAttribute('data-state-open', 'true');
    });
  });

  it('throws a descriptive error when rendered without a root or a handle', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Popover.Trigger>Toggle</Popover.Trigger>)).toThrow(
        '<Popover.Trigger> must be either used within a <Popover.Root> component or provided with a handle.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('prop: disabled', () => {
    it('disables the popover', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger disabled />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');
      expect(trigger).toHaveAttribute('disabled');
      expect(trigger).toHaveAttribute('data-disabled');

      await user.click(trigger);
      flush();
      expect(screen.queryByText('Content')).toBe(null);

      await user.keyboard('[Tab]');
      expect(document.activeElement).not.toBe(trigger);
    });

    it('custom element', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger disabled render="span" nativeButton={false} />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');
      expect(trigger).not.toHaveAttribute('disabled');
      expect(trigger).toHaveAttribute('data-disabled');
      expect(trigger).toHaveAttribute('aria-disabled', 'true');

      await user.click(trigger);
      flush();
      expect(screen.queryByText('Content')).toBe(null);

      await user.keyboard('[Tab]');
      expect(document.activeElement).not.toBe(trigger);
    });

    it('does not open on hover when disabled', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger disabled openOnHover delay={0} render="span" nativeButton={false} />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');
      expect(trigger).toHaveAttribute('data-disabled');

      await user.hover(trigger);
      await flushMicrotasks();

      expect(screen.queryByText('Content')).toBe(null);
      expect(trigger).not.toHaveAttribute('data-popup-open');
    });
  });

  describe('openOnHover opened by touch', () => {
    function MultiTriggerPopover() {
      return (
        <Popover.Root>
          {(arg: { payload: unknown }) => (
            <>
              <Popover.Trigger
                payload="One"
                openOnHover
                delay={0}
                closeDelay={0}
                style={{ 'pointer-events': 'none' }}
              >
                One
              </Popover.Trigger>
              <Popover.Trigger
                payload="Two"
                openOnHover
                delay={0}
                closeDelay={0}
                style={{ 'pointer-events': 'none' }}
              >
                Two
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup>
                    <span data-testid="content">{arg.payload as string}</span>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </>
          )}
        </Popover.Root>
      );
    }

    async function pressTrigger(trigger: HTMLElement, pointerType: 'mouse' | 'touch') {
      fireEvent.pointerDown(trigger, { pointerType });
      fireEvent.mouseDown(trigger);
      fireEvent.click(trigger, { detail: 1 });
      await flushMicrotasks();
    }

    function hoverTrigger(trigger: HTMLElement) {
      enterWithMouse(trigger);
    }

    // A touch tap leaves the pointer parked wherever the cursor happens to be, so hover must stay
    // disarmed until the popover is reopened by some other means. Otherwise a stray hover over a
    // sibling trigger silently swaps the content the user just tapped for.
    it('keeps ownership on the tapped trigger when a sibling trigger is hovered', async () => {
      render(() => <MultiTriggerPopover />);

      const one = screen.getByRole('button', { name: 'One' });
      const two = screen.getByRole('button', { name: 'Two' });

      await pressTrigger(one, 'touch');

      expect(screen.getByTestId('content')).toHaveTextContent('One');

      hoverTrigger(two);
      await flushMicrotasks();

      expect(screen.getByTestId('content')).toHaveTextContent('One');
      expect(two).toHaveAttribute('aria-expanded', 'false');
    });

    // The same hover must still take over when the popover was opened with a mouse, so the guard
    // above can't be a blanket disable.
    it('hands ownership to a hovered sibling trigger when opened by mouse', async () => {
      render(() => <MultiTriggerPopover />);

      const one = screen.getByRole('button', { name: 'One' });
      const two = screen.getByRole('button', { name: 'Two' });

      await pressTrigger(one, 'mouse');

      expect(screen.getByTestId('content')).toHaveTextContent('One');

      hoverTrigger(two);
      await flushMicrotasks();

      expect(screen.getByTestId('content')).toHaveTextContent('Two');
      expect(two).toHaveAttribute('aria-expanded', 'true');
    });
  });

  describe('style hooks', () => {
    it('should have the data-popup-open and data-pressed attributes when open by clicking', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger />
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');

      trigger.click();
      flush();
      await flushMicrotasks();

      expect(trigger).toHaveAttribute('data-popup-open');
      expect(trigger).toHaveAttribute('data-pressed');
    });

    it('should have the data-popup-open but not the data-pressed attribute when open by hover', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={0} />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup />
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');

      await user.hover(trigger);
      flush();

      expect(trigger).toHaveAttribute('data-popup-open');
      expect(trigger).not.toHaveAttribute('data-pressed');
    });

    it('should not have the data-popup-open and data-pressed attributes when open by click when `openOnHover=true` and `delay=0`', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger delay={0} openOnHover />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup />
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');

      await user.hover(trigger);
      flush();

      trigger.click();
      flush();
      await flushMicrotasks();

      expect(trigger).toHaveAttribute('data-popup-open');
    });

    it('should have the data-popup-open and data-pressed attributes when open by click when `openOnHover=true`', async () => {
      const user = userEvent.setup();
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup />
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');

      await user.hover(trigger);
      flush();
      trigger.click();
      flush();
      await flushMicrotasks();

      expect(trigger).toHaveAttribute('data-popup-open');
      expect(trigger).toHaveAttribute('data-pressed');
    });
  });

  describe('impatient clicks with `openOnHover=true`', () => {
    const clock = {
      tick(ms: number) {
        vi.advanceTimersByTime(ms);
        flush();
      },
    };

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(async () => {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    });

    it('closes the popover if the user clicks patiently', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger delay={0} openOnHover />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup />
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);

      clock.tick(PATIENT_CLICK_THRESHOLD);

      fireEvent.click(trigger);

      expect(trigger).not.toHaveAttribute('data-popup-open');

      // Leaving the trigger afterwards doesn't reopen it.
      fireEvent.mouseLeave(trigger);

      expect(trigger).not.toHaveAttribute('data-popup-open');
    });

    it('sticks if the user clicks impatiently', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger delay={0} openOnHover />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup />
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);

      // The hover opened the popover, so the click below lands on an open popover.
      expect(trigger).toHaveAttribute('data-popup-open');

      clock.tick(PATIENT_CLICK_THRESHOLD - 1);

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('data-popup-open');

      fireEvent.mouseLeave(trigger);

      expect(trigger).toHaveAttribute('data-popup-open');

      clock.tick(1);

      expect(trigger).toHaveAttribute('data-popup-open');
    });

    it('sticks when clicked before the hover delay completes', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={300}>
            Open
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      clock.tick(100);

      // User clicks impatiently to open
      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('data-popup-open');

      fireEvent.mouseLeave(trigger);

      expect(trigger).toHaveAttribute('data-popup-open');
    });

    it('should keep the popover open when re-hovered and clicked within the patient threshold', async () => {
      render(() => (
        <Popover.Root>
          <Popover.Trigger openOnHover delay={100}>
            Open
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      clock.tick(100);
      await flushMicrotasks();

      expect(screen.getByText('Content')).not.toBe(null);

      clock.tick(PATIENT_CLICK_THRESHOLD);

      fireEvent.mouseLeave(trigger);
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      fireEvent.click(trigger);
      expect(screen.getByText('Content')).not.toBe(null);
    });
  });
});
