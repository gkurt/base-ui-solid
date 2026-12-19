// Port of packages/react/src/tooltip/arrow/TooltipArrow.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe, expect, it } from 'vitest';
import { isJSDOM, render, screen, waitFor } from 'test-utils';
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

  it.skipIf(isJSDOM)('is marked uncentered when it cannot point at the anchor', async () => {
    render(() => <ArrowTooltip arrowPadding={40} />);

    expect(screen.getByTestId('arrow')).toHaveAttribute('data-uncentered');
  });

  it.skipIf(isJSDOM)('is not marked uncentered when it can point at the anchor', async () => {
    render(() => <ArrowTooltip arrowPadding={0} triggerWidth={200} />);

    // Solid: upstream's `await render` settles floating-ui's async first position; `render` here
    // returns before it, while the arrow still reads as uncentered.
    await waitFor(() => {
      expect(screen.getByTestId('arrow')).not.toHaveAttribute('data-uncentered');
    });
  });
});
