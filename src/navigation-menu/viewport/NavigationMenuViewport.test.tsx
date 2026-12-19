// Port of packages/react/src/navigation-menu/viewport/NavigationMenuViewport.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class,
// style, render function) stay alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Viewport />', () => {
  describeConformance((props) => <NavigationMenu.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <NavigationMenu.Root>{node()}</NavigationMenu.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.Viewport
            data-testid="viewport"
            ref={ref}
            class="viewport"
            style={{ color: 'red' }}
          />
        </NavigationMenu.Root>
      ));
      const viewport = screen.getByTestId('viewport');
      expect(viewport).toBeInstanceOf(window.HTMLDivElement);
      expect(viewport).toHaveClass('viewport');
      expect(viewport.style.color).toBe('red');
      expect(ref).toHaveBeenCalledWith(viewport);
    });

    it('renders the `render` function', () => {
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.Viewport
            data-testid="viewport"
            render={(props) => <section {...(props as any)} />}
          />
        </NavigationMenu.Root>
      ));
      expect(screen.getByTestId('viewport').tagName).toBe('SECTION');
    });
  });
});
