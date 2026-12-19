// Port of packages/react/src/combobox/item/ComboboxItemContext.test.tsx
// Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
import { expect, vi, describe, it } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from '../../../test/utils';
import { useComboboxItemContext } from './ComboboxItemContext';

describe('ComboboxItemContext', () => {
  it('throws a descriptive error when used outside <Combobox.Item>', () => {
    function Consumer() {
      useComboboxItemContext();
      return null;
    }

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">
              {String(typeof error === 'function' ? error() : error)}
            </span>
          )}
        >
          <Consumer />
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'ComboboxItemContext is missing. ComboboxItem parts must be placed within <Combobox.Item>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
