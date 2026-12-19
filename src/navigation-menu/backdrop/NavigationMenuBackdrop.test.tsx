// Port of packages/react/src/navigation-menu/backdrop/NavigationMenuBackdrop.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class,
// style, render function) stay alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Backdrop />', () => {
  describeConformance((props) => <NavigationMenu.Backdrop {...props} />, () => ({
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
          <NavigationMenu.Backdrop
            data-testid="backdrop"
            ref={ref}
            class="backdrop"
            style={{ color: 'red' }}
          />
        </NavigationMenu.Root>
      ));
      const backdrop = screen.getByTestId('backdrop');
      expect(backdrop).toBeInstanceOf(window.HTMLDivElement);
      expect(backdrop).toHaveAttribute('role', 'presentation');
      expect(backdrop).toHaveAttribute('hidden');
      expect(backdrop).toHaveClass('backdrop');
      expect(backdrop.style.color).toBe('red');
      expect(ref).toHaveBeenCalledWith(backdrop);
    });

    it('applies the state forms of `class` and renders the `render` function', () => {
      render(() => (
        <NavigationMenu.Root value="item">
          <NavigationMenu.Backdrop
            data-testid="backdrop"
            class={(state) => (state.open ? 'is-open' : 'is-closed')}
            render={(props, state) => (
              <section {...(props as any)} data-state-open={String(state.open)} />
            )}
          />
        </NavigationMenu.Root>
      ));
      const backdrop = screen.getByTestId('backdrop');
      expect(backdrop.tagName).toBe('SECTION');
      expect(backdrop).toHaveClass('is-open');
      expect(backdrop).toHaveAttribute('data-state-open', 'true');
      expect(backdrop).not.toHaveAttribute('hidden');
    });
  });
});
