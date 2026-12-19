// Port of packages/react/src/navigation-menu/icon/NavigationMenuIcon.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class,
// style, render function) stay alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Icon />', () => {
  describeConformance((props) => <NavigationMenu.Icon {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.Item>{node()}</NavigationMenu.Item>
        </NavigationMenu.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderIcon(props: NavigationMenu.Icon.Props, rootValue?: string) {
      return render(() => (
        <NavigationMenu.Root value={rootValue}>
          <NavigationMenu.Item value="item">
            <NavigationMenu.Icon data-testid="icon" {...props} />
          </NavigationMenu.Item>
        </NavigationMenu.Root>
      ));
    }

    it('renders a hidden span and forwards the ref', () => {
      const ref = vi.fn();
      renderIcon({ ref, class: 'icon', style: { color: 'red' } });
      const icon = screen.getByTestId('icon');
      expect(icon).toBeInstanceOf(window.HTMLSpanElement);
      expect(icon).toHaveAttribute('aria-hidden', 'true');
      expect(icon).toHaveTextContent('▼');
      expect(icon).toHaveClass('icon');
      expect(icon.style.color).toBe('red');
      expect(ref).toHaveBeenCalledWith(icon);
    });

    it('applies the state forms of `class` and renders the `render` function', () => {
      renderIcon(
        {
          class: (state) => (state.open ? 'is-open' : 'is-closed'),
          render: (props, state) => <i {...(props as any)} data-state-open={String(state.open)} />,
        },
        'item',
      );
      const icon = screen.getByTestId('icon');
      expect(icon.tagName).toBe('I');
      expect(icon).toHaveClass('is-open');
      expect(icon).toHaveAttribute('data-state-open', 'true');
      expect(icon).toHaveAttribute('data-popup-open');
    });
  });

  it('throws a descriptive error when rendered outside <NavigationMenu.Item>', () => {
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
            <NavigationMenu.Icon />
          </NavigationMenu.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('NavigationMenuItem parts must be used within a <NavigationMenu.Item>.');
    } finally {
      errorSpy.mockRestore();
    }
  });
});
