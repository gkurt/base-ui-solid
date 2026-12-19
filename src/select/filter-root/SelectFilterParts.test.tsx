// Port of packages/react/src/select/filter-root/SelectFilterParts.test.tsx
//
// Solid: rewritten against `test-utils`; the rejected async `render` becomes a synchronous throw,
// or, inside the popup, an `<Errored>` boundary around the throwing part (see PORTING.md).
// Dropped: the shared conformance suites (`describeConformance`) for Trigger, Input, Clear, Empty,
// Popup, List, Group and Item, which this port doesn't have.
import { describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from 'test-utils';
import { Select } from '..';

describe('Select filter parts conformance', () => {
  it.each([
    ['Input', () => <Select.Input />],
    ['Clear', () => <Select.Clear />],
    ['Empty', () => <Select.Empty />],
  ] as const)('throws when <Select.%s> is rendered without a filter provider', (part, element) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(element)).toThrow(
        `<Select.${part}> must be placed in a select wrapped in <Select.FilterProvider>.`,
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('throws when a filter part renders in a plain select', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Select.Root open>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Errored
                  fallback={(error) => (
                    <span data-testid="error">
                      {String(typeof error === 'function' ? error() : error)}
                    </span>
                  )}
                >
                  <Select.Input aria-label="Filter" />
                </Errored>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        '<Select.Input> must be placed in a select wrapped in <Select.FilterProvider>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
