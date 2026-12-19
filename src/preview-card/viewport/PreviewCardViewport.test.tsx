// Port of packages/react/src/preview-card/viewport/PreviewCardViewport.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, render
// function) stays alongside `describeConformance`; `viewportConformanceTests` (`openOn: 'focus'`)
// runs from `test/viewportConformanceTests.tsx` (see its header for the simulated morph transitions
// and the dropped StrictMode / fixed-positioner layout cases).
import { Errored, For, omit } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { viewportConformanceTests } from '../../../test/viewportConformanceTests';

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

  viewportConformanceTests({
    render,
    openOn: 'focus',
    createComponent: (props) => (
      <PreviewCard.Root {...props.root}>
        {(state: { payload: unknown }) => (
          <>
            <For each={props.triggers}>
              {(trigger) => <PreviewCard.Trigger href="#" delay={0} {...omit(trigger, 'key')} />}
            </For>
            <PreviewCard.Portal {...props.portal}>
              <PreviewCard.Positioner {...props.positioner}>
                <PreviewCard.Popup {...props.popup}>
                  <PreviewCard.Viewport {...props.viewport}>
                    {props.renderContent(state.payload)}
                  </PreviewCard.Viewport>
                </PreviewCard.Popup>
              </PreviewCard.Positioner>
            </PreviewCard.Portal>
          </>
        )}
      </PreviewCard.Root>
    ),
  });
});
