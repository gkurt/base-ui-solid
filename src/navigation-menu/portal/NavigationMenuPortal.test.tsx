// Port of packages/react/src/navigation-menu/portal/NavigationMenuPortal.test.tsx
//
// Solid: rewritten against `test-utils`. `describeConformance` is ported as the 'conformance' block
// (element, ref, class); its React element `render` cases are dropped.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { NavigationMenu } from '..';

describe('<NavigationMenu.Portal />', () => {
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
