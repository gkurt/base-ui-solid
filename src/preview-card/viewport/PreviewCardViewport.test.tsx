// Port of packages/react/src/preview-card/viewport/PreviewCardViewport.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, render
// function) stays alongside `describeConformance`; `viewportConformanceTests` is ported as
// 'Viewport conformance' for the cases that run in jsdom.
// Dropped: the StrictMode variants and the
// `skipIf(isJSDOM)` morphing / transition cases (CSS transitions).
import { Errored } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';
import { flush, render, screen, waitFor } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<PreviewCard.Viewport />', () => {
  describeConformance((props) => <PreviewCard.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Trigger>Trigger</PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup>{node()}</PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderViewport(props: PreviewCard.Viewport.Props) {
      return render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Trigger>Trigger</PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup>
                <PreviewCard.Viewport data-testid="viewport" {...props} />
              </PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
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
        render: (props, state) => <section {...props} data-state-transitioning={String(state.transitioning)} />,
      });
      const viewport = screen.getByTestId('viewport');
      expect(viewport.tagName).toBe('SECTION');
      expect(viewport).toHaveAttribute('data-state-transitioning', 'false');
    });
  });

  describe('Viewport conformance', () => {
    it('renders children in the `current` container by default', async () => {
      render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Trigger href="#" delay={0}>
            Trigger
          </PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup>
                <PreviewCard.Viewport data-testid="viewport">
                  <div data-testid="content">Content</div>
                </PreviewCard.Viewport>
              </PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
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
        <PreviewCard.Root>
          {(arg: { payload: unknown }) => (
            <>
              <PreviewCard.Trigger href="#" delay={0} payload="first" data-testid="trigger1">
                Trigger 1
              </PreviewCard.Trigger>
              <PreviewCard.Trigger href="#" delay={0} payload="second" data-testid="trigger2">
                Trigger 2
              </PreviewCard.Trigger>
              <PreviewCard.Portal>
                <PreviewCard.Positioner>
                  <PreviewCard.Popup>
                    <PreviewCard.Viewport>
                      <span data-testid={`payload-${String(arg.payload)}`}>
                        {String(arg.payload)}
                      </span>
                    </PreviewCard.Viewport>
                  </PreviewCard.Popup>
                </PreviewCard.Positioner>
              </PreviewCard.Portal>
            </>
          )}
        </PreviewCard.Root>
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

  it('throws a descriptive error when rendered outside <PreviewCard.Positioner>', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Solid: the Root renders its children inside its own owner, so the error reaches the
      // nearest error boundary instead of escaping `render`.
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
              <PreviewCard.Root open>
                <PreviewCard.Portal>
                  <PreviewCard.Viewport />
                </PreviewCard.Portal>
              </PreviewCard.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'PreviewCardPositionerContext is missing. PreviewCardPositioner parts must be placed within <PreviewCard.Positioner>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
