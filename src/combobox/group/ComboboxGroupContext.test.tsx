// Port of packages/react/src/combobox/group/ComboboxGroupContext.test.tsx
// Adapted: `await expect(render(...)).rejects` becomes a synchronous `toThrow`: Solid renders
// synchronously.
import { describe, expect, it, vi } from 'vitest';
import { render } from 'test-utils';
import { useComboboxGroupContext } from './ComboboxGroupContext';

describe('ComboboxGroupContext', () => {
  it('throws a descriptive error when used outside <Combobox.Group>', async () => {
    function Consumer() {
      useComboboxGroupContext();
      return null;
    }

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Consumer />)).toThrow(
        'ComboboxGroupContext is missing. ComboboxGroup parts must be placed within <Combobox.Group>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
