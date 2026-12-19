// Port of packages/react/src/navigation-menu/arrow/NavigationMenuArrow.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class,
// style, render function) stay alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Arrow />', () => {
  describeConformance((props) => <NavigationMenu.Arrow {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <NavigationMenu.Root value="test">
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner>{node()}</NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderArrow(props: NavigationMenu.Arrow.Props) {
      return render(() => (
        <NavigationMenu.Root value="test">
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner>
              <NavigationMenu.Arrow data-testid="arrow" {...props} />
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));
    }

    it('renders a hidden div and forwards the ref', () => {
      const ref = vi.fn();
      renderArrow({ ref, class: 'arrow', style: { color: 'red' } });
      const arrow = screen.getByTestId('arrow');
      expect(arrow).toBeInstanceOf(window.HTMLDivElement);
      expect(arrow).toHaveAttribute('aria-hidden', 'true');
      expect(arrow).toHaveClass('arrow');
      expect(arrow.style.color).toBe('red');
      expect(ref).toHaveBeenCalledWith(arrow);
    });

    it('applies the state forms of `class` and renders the `render` function', () => {
      renderArrow({
        class: (state) => (state.open ? `is-open-${state.side}-${state.align}` : 'is-closed'),
        render: (props, state) => <span {...(props as any)} data-state-open={String(state.open)} />,
      });
      const arrow = screen.getByTestId('arrow');
      expect(arrow.tagName).toBe('SPAN');
      expect(arrow).toHaveClass('is-open-bottom-center');
      expect(arrow).toHaveAttribute('data-state-open', 'true');
      expect(arrow).toHaveAttribute('data-side', 'bottom');
    });
  });

  it('throws a descriptive error when rendered outside <NavigationMenu.Positioner>', () => {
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
          <NavigationMenu.Root>
            <NavigationMenu.Arrow />
          </NavigationMenu.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('NavigationMenuPositionerContext is missing. NavigationMenuPositioner parts must be placed within <NavigationMenu.Positioner>.',);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
