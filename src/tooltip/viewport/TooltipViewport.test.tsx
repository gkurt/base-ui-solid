// Port of packages/react/src/tooltip/viewport/TooltipViewport.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, render
// function) stays alongside `describeConformance`; `viewportConformanceTests` (`openOn: 'focus'`)
// is ported as 'Viewport conformance' for the cases that run in jsdom.
// Dropped: the React element `render` prop cases, the StrictMode variants, the
// `viewportConformanceTests` morphing / transition cases, 'anchors the positioner from the far edge
// while it transitions' and 'should mirror the instant animation type of the tooltip'
// (`skipIf(isJSDOM)`: CSS transitions / animations).
import { describe, expect, it, vi } from 'vitest';
import { flush, render, screen, waitFor } from 'test-utils';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Tooltip.Viewport />', () => {
  describeConformance((props) => <Tooltip.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Tooltip.Root open>
          <Tooltip.Trigger>Trigger</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup>{node()}</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderViewport(props: Tooltip.Viewport.Props) {
      return render(() => (
        <Tooltip.Root open>
          <Tooltip.Trigger>Trigger</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup>
                <Tooltip.Viewport data-testid="viewport" {...props} />
              </Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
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
        <Tooltip.Root open>
          <Tooltip.Trigger delay={0}>Trigger</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup>
                <Tooltip.Viewport data-testid="viewport">
                  <div data-testid="content">Content</div>
                </Tooltip.Viewport>
              </Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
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
        <Tooltip.Root>
          {(arg: { payload: unknown }) => (
            <>
              <Tooltip.Trigger delay={0} payload="first" data-testid="trigger1">
                Trigger 1
              </Tooltip.Trigger>
              <Tooltip.Trigger delay={0} payload="second" data-testid="trigger2">
                Trigger 2
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Positioner>
                  <Tooltip.Popup>
                    <Tooltip.Viewport>
                      <span data-testid={`payload-${String(arg.payload)}`}>
                        {String(arg.payload)}
                      </span>
                    </Tooltip.Viewport>
                  </Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </>
          )}
        </Tooltip.Root>
      ));

      screen.getByTestId('trigger1').focus();
      flush();

      const firstContent = await screen.findByTestId('payload-first');
      const firstContainer = firstContent.closest('[data-current]');
      expect(firstContainer).not.toBe(null);

      screen.getByTestId('trigger2').focus();
      flush();

      await waitFor(() => {
        expect(screen.getByTestId('payload-second').closest('[data-current]')).not.toBe(null);
      });
      expect(screen.getByTestId('payload-second').closest('[data-current]')).not.toBe(
        firstContainer,
      );
    });
  });
});
