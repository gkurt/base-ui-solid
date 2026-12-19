// Port of packages/react/src/navigation-menu/positioner/NavigationMenuPositioner.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class,
// style, render function) stay alongside `describeConformance`.
// `useAnchorPositioning` parameters are getters here, so the spy reads `shift` from them.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

const useAnchorPositioningSpy = vi.hoisted(() => vi.fn());

vi.mock('../../internals/useAnchorPositioning', async () => {
  const actual = await vi.importActual<typeof import('../../internals/useAnchorPositioning')>(
    '../../internals/useAnchorPositioning',
  );

  return {
    ...actual,
    useAnchorPositioning: ((...args: Parameters<typeof actual.useAnchorPositioning>) => {
      useAnchorPositioningSpy(...args);
      return actual.useAnchorPositioning(...args);
    }) satisfies typeof actual.useAnchorPositioning,
  };
});

describe('<NavigationMenu.Positioner />', () => {
  describeConformance((props) => <NavigationMenu.Positioner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <NavigationMenu.Root value="test">
          <NavigationMenu.Portal>{node()}</NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));
    },
  }));

  beforeEach(() => {
    useAnchorPositioningSpy.mockClear();
  });

  describe('conformance', () => {
    function renderPositioner(props: NavigationMenu.Positioner.Props) {
      return render(() => (
        <NavigationMenu.Root value="test">
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner data-testid="positioner" {...props} />
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderPositioner({ ref, class: 'positioner', style: { color: 'red' } });
      const positioner = screen.getByTestId('positioner');
      expect(positioner).toBeInstanceOf(window.HTMLDivElement);
      expect(positioner).toHaveClass('positioner');
      expect(positioner.style.color).toBe('red');
      expect(ref).toHaveBeenCalledWith(positioner);
    });

    it('applies the state forms of `class` and renders the `render` function', () => {
      renderPositioner({
        class: (state) => (state.open ? `is-open-${state.side}` : 'is-closed'),
        render: (props, state) => (
          <section {...(props as any)} data-state-align={state.align} />
        ),
      });
      const positioner = screen.getByTestId('positioner');
      expect(positioner.tagName).toBe('SECTION');
      expect(positioner).toHaveClass('is-open-bottom');
      expect(positioner).toHaveAttribute('data-state-align', 'center');
    });
  });

  it('uses the layout viewport', () => {
    render(() => (
      <NavigationMenu.Root value="test">
        <NavigationMenu.Portal>
          <NavigationMenu.Positioner />
        </NavigationMenu.Portal>
      </NavigationMenu.Root>
    ));

    expect(useAnchorPositioningSpy.mock.lastCall?.[0].shift).toEqual({
      rootBoundary: 'layoutViewport',
    });
  });

  it('throws a descriptive error when rendered outside <NavigationMenu.Portal>', () => {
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
          <NavigationMenu.Root value="test">
            <NavigationMenu.Positioner />
          </NavigationMenu.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('<NavigationMenu.Portal> is missing.');
    } finally {
      errorSpy.mockRestore();
    }
  });
});
