// Port of packages/react/src/select/item-text/SelectItemText.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from 'test-utils';
import { Select } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.ItemText />', () => {
  describeConformance((props) => <Select.ItemText {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Select.Root open>
          <Select.Positioner>
            <Select.Item value="">{node()}</Select.Item>
          </Select.Positioner>
        </Select.Root>
      ));
    },
  }));

  it('throws a descriptive error when rendered outside <Select.Item>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Solid: the part renders after the root mounts, so the error reaches an `<Errored>`
      // boundary instead of the `render` call.
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Select.Root open>
            <Select.Positioner>
              <Select.ItemText />
            </Select.Positioner>
          </Select.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'SelectItemContext is missing. SelectItem parts must be placed within <Select.Item>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
