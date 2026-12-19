// Port of packages/react/src/navigation-menu/icon/NavigationMenuIcon.test.tsx
//
// Solid: rewritten against `test-utils`.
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
