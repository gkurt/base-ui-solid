// Port of packages/react/src/popover/arrow/PopoverArrow.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function) stays alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Popover.Arrow />', () => {
  describeConformance((props) => <Popover.Arrow {...props} />, () => ({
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
    function renderArrow(props: Popover.Arrow.Props) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>
                <Popover.Arrow data-testid="arrow" {...props} />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
    }

    it('renders a hidden div and forwards the ref', () => {
      const ref = vi.fn();
      renderArrow({ ref });
      const arrow = screen.getByTestId('arrow');
      expect(arrow).toBeInstanceOf(window.HTMLDivElement);
      expect(arrow).toHaveAttribute('aria-hidden', 'true');
      expect(ref).toHaveBeenCalledWith(arrow);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderArrow({
        class: (state) => (state.open ? `is-open-${state.side}-${state.align}` : 'is-closed'),
        style: { color: 'red' },
      });
      const arrow = screen.getByTestId('arrow');
      expect(arrow).toHaveClass('is-open-bottom-center');
      expect(arrow).toHaveAttribute('data-side', 'bottom');
      expect(arrow.style.color).toBe('red');
    });

    it('renders the `render` function with its props and state', () => {
      renderArrow({
        render: (props, state) => <span {...(props as any)} data-state-open={String(state.open)} />,
      });
      const arrow = screen.getByTestId('arrow');
      expect(arrow.tagName).toBe('SPAN');
      expect(arrow).toHaveAttribute('data-state-open', 'true');
    });
  });
});
