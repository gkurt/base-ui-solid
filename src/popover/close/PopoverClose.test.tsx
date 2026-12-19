// Port of packages/react/src/popover/close/PopoverClose.test.tsx
//
// Solid: rewritten against `test-utils`; the `App` state becomes a signal. The 'conformance' block
// (element, ref, class, style, render function, button) stays alongside `describeConformance`.
// The tooltip-trigger close button spreads the close props onto `<Tooltip.Trigger>` through a
// `render` function, as upstream does.
import { describe, expect, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Popover } from '..';
import { Tooltip } from '../../tooltip';
import { REASONS } from '../../internals/reasons';
import { describeConformance } from '../../../test/describeConformance';

function isElementOrAncestorInert(element: HTMLElement) {
  let current: HTMLElement | null = element;
  while (current) {
    if (current.getAttribute('aria-hidden') === 'true' || current.hasAttribute('inert')) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

describe('<Popover.Close />', () => {
  describeConformance((props) => <Popover.Close {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,

    render(node) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>{node()}</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderClose(props: Popover.Close.Props) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>
                <Popover.Close data-testid="close" {...props} />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
    }

    it('renders a button and forwards the ref', () => {
      const ref = vi.fn();
      renderClose({ ref });
      const close = screen.getByTestId('close');
      expect(close).toBeInstanceOf(window.HTMLButtonElement);
      expect(close).toHaveAttribute('type', 'button');
      expect(ref).toHaveBeenCalledWith(close);
    });

    it('applies `class` and `style`', () => {
      renderClose({ class: () => 'from-state', style: { color: 'red' } });
      const close = screen.getByTestId('close');
      expect(close).toHaveClass('from-state');
      expect(close.style.color).toBe('red');
    });

    it('renders the `render` function with its props', () => {
      renderClose({ render: (props) => <button {...props} data-rendered="" /> });
      expect(screen.getByTestId('close')).toHaveAttribute('data-rendered');
    });

    it('renders a non-native button with `nativeButton={false}`', () => {
      renderClose({ nativeButton: false, render: (props) => <span {...props} /> });
      const close = screen.getByTestId('close');
      expect(close.tagName).toBe('SPAN');
      expect(close).toHaveAttribute('role', 'button');
    });
  });

  it('renders when popover is closed', () => {
    render(() => (
      <Popover.Root>
        <Popover.Close aria-label="Close popover" />
      </Popover.Root>
    ));

    expect(screen.queryByRole('button', { name: 'Close popover' })).not.toBe(null);
  });

  it('should close popover when clicked', () => {
    render(() => (
      <Popover.Root defaultOpen>
        <Popover.Trigger>Trigger</Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup>
              Content
              <Popover.Close data-testid="close" />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    expect(screen.queryByText('Content')).not.toBe(null);

    fireEvent.click(screen.getByTestId('close'));

    expect(screen.queryByText('Content')).toBe(null);
  });

  it('keeps the trigger when closing with a tooltip trigger close button', () => {
    const handleOpenChange = vi.fn();

    render(() => (
      <Popover.Root defaultOpen onOpenChange={handleOpenChange}>
        <Popover.Trigger id="trigger-1">Trigger</Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup>
              Content
              <Popover.Close
                data-testid="close"
                render={(popoverCloseProps) => (
                  <Tooltip.Root>
                    <Tooltip.Trigger {...(popoverCloseProps as any)}>Close</Tooltip.Trigger>
                    <Tooltip.Portal>
                      <Tooltip.Positioner>
                        <Tooltip.Popup>Tooltip</Tooltip.Popup>
                      </Tooltip.Positioner>
                    </Tooltip.Portal>
                  </Tooltip.Root>
                )}
              />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    expect(screen.queryByText('Content')).not.toBe(null);

    fireEvent.click(screen.getByTestId('close'));

    expect(screen.queryByText('Content')).toBe(null);
    expect(handleOpenChange.mock.calls[0][0]).toBe(false);
    expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.closePress);
    expect(handleOpenChange.mock.calls[0][1].trigger?.id).toBe('trigger-1');
  });

  // `triggerId` can point at a trigger that isn't mounted (for example while a controlled id is
  // being handed over), but the popup is still anchored to the element it opened against, so the
  // close event has to report that element rather than nothing.
  it('falls back to the active trigger element when the active trigger id is unregistered', () => {
    const handleOpenChange = vi.fn();
    const [triggerId, setTriggerId] = createSignal<string | null>('trigger-1');

    render(() => (
      <Popover.Root open triggerId={triggerId()} onOpenChange={handleOpenChange}>
        <Popover.Trigger id="trigger-1">Trigger</Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup>
              Content
              <Popover.Close data-testid="close" />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    setTriggerId('unregistered');
    flush();

    fireEvent.click(screen.getByTestId('close'));

    expect(handleOpenChange).toHaveBeenCalledTimes(1);
    expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.closePress);
    expect(handleOpenChange.mock.calls[0][1].trigger).toBe(
      screen.getByRole('button', {
        name: 'Trigger',
      }),
    );
  });

  it('reports no trigger when the active trigger id has no mounted trigger', () => {
    const handleOpenChange = vi.fn();

    render(() => (
      <Popover.Root defaultOpen defaultTriggerId="never-mounted" onOpenChange={handleOpenChange}>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup>
              Content
              <Popover.Close data-testid="close" />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    fireEvent.click(screen.getByTestId('close'));

    expect(screen.queryByText('Content')).toBe(null);
    expect(handleOpenChange).toHaveBeenCalledTimes(1);
    expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.closePress);
    expect(handleOpenChange.mock.calls[0][1].trigger).toBe(undefined);
  });

  it.each([true, 'trap-focus'] as const)(
    'enables modal focus management when `modal=%s` and close is rendered',
    async (modal) => {
      render(() => (
        <div>
          <button data-testid="outside">Outside</button>
          <Popover.Root defaultOpen modal={modal}>
            <Popover.Trigger>Trigger</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup>
                  <Popover.Close aria-label="Close popover" />
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      ));

      await waitFor(() => {
        expect(isElementOrAncestorInert(screen.getByTestId('outside'))).toBe(true);
      });
    },
  );

  it('does not enable modal focus management when close is not rendered', async () => {
    render(() => (
      <div>
        <button data-testid="outside">Outside</button>
        <Popover.Root defaultOpen modal>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>Content</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </div>
    ));

    // The positioner is transparent until Floating UI settles (upstream's `act` drains it).
    await waitFor(() => {
      expect(screen.getByText('Content')).toBeVisible();
    });
    expect(isElementOrAncestorInert(screen.getByTestId('outside'))).toBe(false);
  });
});
