// Port of packages/react/src/popover/viewport/PopoverViewport.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, render
// function) stays alongside `describeConformance`; `viewportConformanceTests` (openOn: 'click') runs
// from `test/viewportConformanceTests.tsx` (see its header for the simulated morph transitions and
// the dropped StrictMode / fixed-positioner layout cases).
import { describe, expect, it, vi } from 'vitest';
import { For, omit } from 'solid-js';
import { render, screen } from 'test-utils';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { viewportConformanceTests } from '../../../test/viewportConformanceTests';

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

  viewportConformanceTests({
    render,
    openOn: 'click',
    createComponent: (props) => (
      <Popover.Root {...props.root}>
        {(state: { payload: unknown }) => (
          <>
            <For each={props.triggers}>
              {(trigger) => <Popover.Trigger {...omit(trigger, 'key')} />}
            </For>
            <Popover.Portal {...props.portal}>
              <Popover.Positioner {...props.positioner}>
                <Popover.Popup {...props.popup}>
                  <Popover.Viewport {...props.viewport}>
                    {props.renderContent(state.payload)}
                  </Popover.Viewport>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </>
        )}
      </Popover.Root>
    ),
  });
});
