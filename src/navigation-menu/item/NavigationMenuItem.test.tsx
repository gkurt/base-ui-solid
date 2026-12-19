// Port of packages/react/src/navigation-menu/item/NavigationMenuItem.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class,
// style, render function) stay alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Item />', () => {
  describeConformance((props) => <NavigationMenu.Item {...props} />, () => ({
    refInstanceof: window.HTMLLIElement,
    render(node) {
      return render(() => <NavigationMenu.Root>{node()}</NavigationMenu.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders an li and forwards the ref', () => {
      const ref = vi.fn();
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.Item data-testid="item" ref={ref} class="item" style={{ color: 'red' }} />
        </NavigationMenu.Root>
      ));
      const item = screen.getByTestId('item');
      expect(item).toBeInstanceOf(window.HTMLLIElement);
      expect(item).toHaveClass('item');
      expect(item.style.color).toBe('red');
      expect(ref).toHaveBeenCalledWith(item);
    });

    it('renders the `render` function', () => {
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.Item
            data-testid="item"
            render={(props) => <div {...(props as any)} data-custom="" />}
          />
        </NavigationMenu.Root>
      ));
      const item = screen.getByTestId('item');
      expect(item.tagName).toBe('DIV');
      expect(item).toHaveAttribute('data-custom');
    });
  });
});
