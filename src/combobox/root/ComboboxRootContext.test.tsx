// Port of packages/react/src/combobox/root/ComboboxRootContext.test.tsx
// `await expect(render(...)).rejects` becomes a synchronous `toThrow`: Solid renders synchronously.
import { expect, vi, describe, it } from 'vitest';
import { render } from 'test-utils';
import { useComboboxDerivedItemsContext, useComboboxRootContext } from './ComboboxRootContext';

describe('ComboboxRootContext', () => {
  const cases = [
    {
      name: 'useComboboxRootContext',
      useContext: useComboboxRootContext,
      message:
        'ComboboxRootContext is missing. Combobox parts must be placed within <Combobox.Root>.',
    },
    {
      name: 'useComboboxDerivedItemsContext',
      useContext: useComboboxDerivedItemsContext,
      message:
        'ComboboxItemsContext is missing. Combobox parts must be placed within <Combobox.Root>.',
    },
  ];

  it.each(cases)('$name throws when its provider is missing', ({ useContext, message }) => {
    function Consumer() {
      useContext();
      return null;
    }

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Consumer />)).toThrow(message);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
