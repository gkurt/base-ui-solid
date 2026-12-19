// Port of packages/react/src/tooltip/popup/TooltipPopup.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from 'test-utils';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Tooltip.Popup />', () => {
  describeConformance((props) => <Tooltip.Popup {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Tooltip.Root open>
          <Tooltip.Portal>
            <Tooltip.Positioner>{node()}</Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
    },
  }));

  it('should render the children', async () => {
    render(() => (
      <Tooltip.Root open>
        <Tooltip.Portal>
          <Tooltip.Positioner>
            <Tooltip.Popup>Content</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    ));

    expect(screen.getByText('Content')).not.toBe(null);
  });

  it('throws a descriptive error when rendered outside <Tooltip.Positioner>', async () => {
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
          <Tooltip.Root open>
            <Tooltip.Portal>
              <Tooltip.Popup />
            </Tooltip.Portal>
          </Tooltip.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'TooltipPositionerContext is missing. TooltipPositioner parts must be placed within <Tooltip.Positioner>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
