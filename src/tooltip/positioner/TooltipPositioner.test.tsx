// Port of packages/react/src/tooltip/positioner/TooltipPositioner.test.tsx
//
// Solid: rewritten against `test-utils`. `positionerConformanceTests` (viewport: true,
// defaultSide: 'top', defaultCollisionAvoidance: 'popup') runs from
// `test/positionerConformanceTests.tsx`.
import { describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from 'test-utils';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { positionerConformanceTests } from '../../../test/positionerConformanceTests';

function Trigger(props: Tooltip.Trigger.Props) {
  return <Tooltip.Trigger {...props} render="div" />;
}

describe('<Tooltip.Positioner />', () => {
  describeConformance((props) => <Tooltip.Positioner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Tooltip.Root open>
          <Tooltip.Portal>{node()}</Tooltip.Portal>
        </Tooltip.Root>
      ));
    },
  }));

  describe('prop: side', () => {
    it('uses the side prop over the default', async () => {
      render(() => (
        <Tooltip.Root open>
          <Trigger>Trigger</Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner data-testid="positioner" side="bottom" />
          </Tooltip.Portal>
        </Tooltip.Root>
      ));

      expect(screen.getByTestId('positioner')).toHaveAttribute('data-side', 'bottom');
    });
  });

  it('throws a descriptive error when rendered outside <Tooltip.Root>', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Tooltip.Positioner />)).toThrow(
        'TooltipRootContext is missing. Tooltip parts must be placed within <Tooltip.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('throws a descriptive error when rendered outside <Tooltip.Portal>', async () => {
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
            <Tooltip.Positioner />
          </Tooltip.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('<Tooltip.Portal> is missing.');
    } finally {
      errorSpy.mockRestore();
    }
  });

  positionerConformanceTests({
    render,
    viewport: true,
    defaultSide: 'top',
    defaultCollisionAvoidance: 'popup',
    createComponent: (props) => (
      <Tooltip.Root {...props.root}>
        <Trigger {...props.trigger}>Trigger</Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner {...props.positioner}>
            <Tooltip.Popup {...props.popup}>
              {props.viewport ? <Tooltip.Viewport>Popup</Tooltip.Viewport> : 'Popup'}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    ),
  });
});
