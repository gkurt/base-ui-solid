// Port of packages/react/src/menu/filter-root/MenuFilterParts.test.tsx
//
// Solid: rewritten against `test-utils`. Dropped: the shared conformance suites
// (`describeConformance`), which this port doesn't have.
import { describe, expect, it, vi } from 'vitest';
import type { JSX } from '@solidjs/web';
import { render, screen } from 'test-utils';
import { Menu } from '..';

describe('Menu filter parts', () => {
  function renderInPopup(node: () => JSX.Element, filterProps?: Partial<Menu.FilterProvider.Props>) {
    return render(() => (
      <Menu.FilterProvider {...filterProps}>
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter" />
                {node()}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));
  }

  it('excludes Clear from the tab order and accessibility tree', () => {
    renderInPopup(() => <Menu.Clear aria-label="Clear filter" />, { defaultValue: 'query' });

    const clear = screen.getByLabelText('Clear filter');
    expect(clear).toHaveAttribute('tabindex', '-1');
    expect(clear).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('button', { name: 'Clear filter' })).toBe(null);
  });

  it('throws when Trigger is rendered without a root or handle', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Menu.Trigger />)).toThrow(
        '<Menu.Trigger> must be either used within a <Menu.Root> component or provided with a handle.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it.each([
    ['Input', () => <Menu.Input />],
    ['Clear', () => <Menu.Clear />],
    ['Empty', () => <Menu.Empty />],
  ] as const)('throws when <Menu.%s> is rendered without a filter provider', (part, element) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(element)).toThrow(
        `<Menu.${part}> must be placed in a menu wrapped in <Menu.FilterProvider>.`,
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
