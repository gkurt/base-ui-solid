// Port of packages/react/src/navigation-menu/arrow/NavigationMenuArrow.test.tsx
//
// Solid: rewritten against `test-utils`.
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
