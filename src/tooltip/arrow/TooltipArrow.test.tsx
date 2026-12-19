// Port of packages/react/src/tooltip/arrow/TooltipArrow.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function) stays alongside `describeConformance`.
// Dropped: 'is marked uncentered when it cannot point at the anchor' and 'is not marked uncentered
// when it can point at the anchor' (`skipIf(isJSDOM)`: they need real layout).
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Tooltip.Arrow />', () => {
  describeConformance((props) => <Tooltip.Arrow {...props} />, () => ({
    refInstanceof: window.Element,
    render(node) {
      return render(() => (
        <Tooltip.Root open>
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
    function renderArrow(props: Tooltip.Arrow.Props) {
      return render(() => (
        <Tooltip.Root open>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup>
                <Tooltip.Arrow data-testid="arrow" {...props} />
              </Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderArrow({ ref });
      const arrow = screen.getByTestId('arrow');
      expect(arrow).toBeInstanceOf(window.HTMLDivElement);
      expect(ref).toHaveBeenCalledWith(arrow);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderArrow({
        class: (state) => (state.open ? `is-open-${state.side}-${state.align}` : 'is-closed'),
        style: { color: 'red' },
      });
      const arrow = screen.getByTestId('arrow');
      expect(arrow).toHaveClass('is-open-top-center');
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

  function ArrowTooltip(props: { arrowPadding?: number; triggerWidth?: number }) {
    return (
      <div style={{ position: 'fixed', top: 0, left: 0 }}>
        <Tooltip.Root open>
          <Tooltip.Trigger style={{ width: `${props.triggerWidth ?? 20}px`, height: '20px' }}>
            T
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner side="bottom" arrowPadding={props.arrowPadding}>
              <Tooltip.Popup style={{ width: '200px', height: '40px' }}>
                <Tooltip.Arrow data-testid="arrow" style={{ width: '10px', height: '10px' }} />
              </Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      </div>
    );
  }

  it('is hidden from assistive technology and mirrors the resolved side', async () => {
    render(() => <ArrowTooltip />);

    const arrow = screen.getByTestId('arrow');

    expect(arrow).toHaveAttribute('aria-hidden', 'true');
    expect(arrow).toHaveAttribute('data-side', 'bottom');
    expect(arrow).toHaveAttribute('data-open');
  });
});
