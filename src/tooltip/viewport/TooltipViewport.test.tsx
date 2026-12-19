// Port of packages/react/src/tooltip/viewport/TooltipViewport.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, render
// function) stays alongside `describeConformance`; `viewportConformanceTests` (`openOn: 'focus'`)
// runs from `test/viewportConformanceTests.tsx` (see its header for the simulated morph transitions
// and the dropped StrictMode / fixed-positioner layout cases).
// Dropped: the React element `render` prop cases, 'anchors the positioner from the far edge while
// it transitions' and 'should mirror the instant animation type of the tooltip'
// (`skipIf(isJSDOM)`: CSS transitions / animations).
import { describe, expect, it, vi } from 'vitest';
import { For, omit } from 'solid-js';
import { render, screen } from 'test-utils';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { viewportConformanceTests } from '../../../test/viewportConformanceTests';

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

  viewportConformanceTests({
    render,
    openOn: 'focus',
    createComponent: (props) => (
      <Tooltip.Root {...props.root}>
        {(state: { payload: unknown }) => (
          <>
            <For each={props.triggers}>
              {(trigger) => <Tooltip.Trigger delay={0} {...omit(trigger, 'key')} />}
            </For>
            <Tooltip.Portal {...props.portal}>
              <Tooltip.Positioner {...props.positioner}>
                <Tooltip.Popup {...props.popup}>
                  <Tooltip.Viewport {...props.viewport}>
                    {props.renderContent(state.payload)}
                  </Tooltip.Viewport>
                </Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </>
        )}
      </Tooltip.Root>
    ),
  });
});
