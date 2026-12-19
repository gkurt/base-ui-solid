// Port of packages/react/src/navigation-menu/portal/NavigationMenuPortal.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class) stay
// alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Portal />', () => {
  describeConformance((props) => <NavigationMenu.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <NavigationMenu.Root value="item">{node()}</NavigationMenu.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      render(() => (
        <NavigationMenu.Root value="item">
          <NavigationMenu.Portal data-testid="portal" ref={ref} class="portal" />
        </NavigationMenu.Root>
      ));
      const portal = screen.getByTestId('portal');
      expect(portal).toBeInstanceOf(window.HTMLDivElement);
      expect(portal).toHaveClass('portal');
      expect(ref).toHaveBeenCalledWith(portal);
    });
  });
});
