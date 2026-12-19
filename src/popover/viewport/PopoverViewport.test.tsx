// Port of packages/react/src/popover/viewport/PopoverViewport.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, render
// function) stays alongside `describeConformance`; `viewportConformanceTests` (openOn: 'click') is
// ported as 'Viewport conformance' for the cases that run in jsdom.
// Dropped: the StrictMode variants and the
// `skipIf(isJSDOM)` morphing / transition cases (CSS transitions).
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Popover.Viewport />', () => {
  describeConformance((props) => <Popover.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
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
    function renderViewport(props: Popover.Viewport.Props) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>
                <Popover.Viewport data-testid="viewport" {...props} />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderViewport({ ref });
      const viewport = screen.getByTestId('viewport');
      expect(viewport).toBeInstanceOf(window.HTMLDivElement);
      expect(ref).toHaveBeenCalledWith(viewport);
    });

    it('applies `class` from its state', () => {
      renderViewport({ class: (state) => (state.transitioning ? 'transitioning' : 'idle') });
      expect(screen.getByTestId('viewport')).toHaveClass('idle');
    });

    it('renders the `render` function with its props and state', () => {
      renderViewport({
        render: (props, state) => (
          <section {...props} data-state-transitioning={String(state.transitioning)} />
        ),
      });
      const viewport = screen.getByTestId('viewport');
      expect(viewport.tagName).toBe('SECTION');
      expect(viewport).toHaveAttribute('data-state-transitioning', 'false');
    });
  });

  describe('Viewport conformance', () => {
    it('renders children in the `current` container by default', async () => {
      render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>
                <Popover.Viewport data-testid="viewport">
                  <div data-testid="content">Content</div>
                </Popover.Viewport>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const currentContainer = screen.getByTestId('content').closest('[data-current]');
      expect(currentContainer).not.toBe(null);
      expect(currentContainer!.textContent).toBe('Content');
      expect(document.querySelector('[data-previous]')).toBe(null);

      const viewport = screen.getByTestId('viewport');
      expect(viewport).not.toHaveAttribute('data-transitioning');
      expect(viewport).not.toHaveAttribute('data-activation-direction');
    });

    it('remounts the `current` container when the active trigger changes', async () => {
      render(() => (
        <Popover.Root>
          {(arg: { payload: unknown }) => (
            <>
              <Popover.Trigger payload="first" data-testid="trigger1">
                Trigger 1
              </Popover.Trigger>
              <Popover.Trigger payload="second" data-testid="trigger2">
                Trigger 2
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup>
                    <Popover.Viewport>
                      <span data-testid={`payload-${String(arg.payload)}`}>
                        {String(arg.payload)}
                      </span>
                    </Popover.Viewport>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </>
          )}
        </Popover.Root>
      ));

      fireEvent.click(screen.getByTestId('trigger1'));

      const firstContent = await screen.findByTestId('payload-first');
      const firstContainer = firstContent.closest('[data-current]');
      expect(firstContainer).not.toBe(null);

      fireEvent.click(screen.getByTestId('trigger2'));

      await waitFor(() => {
        expect(screen.getByTestId('payload-second').closest('[data-current]')).not.toBe(null);
      });
      expect(screen.getByTestId('payload-second').closest('[data-current]')).not.toBe(
        firstContainer,
      );
    });
  });
});
