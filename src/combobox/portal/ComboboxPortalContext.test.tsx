// Port of packages/react/src/combobox/portal/ComboboxPortalContext.test.tsx
// Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
import { expect, vi, describe, it } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from '../../../test/utils';
import { useComboboxPortalContext } from './ComboboxPortalContext';

describe('ComboboxPortalContext', () => {
  it('throws a descriptive error when used outside <Combobox.Portal>', () => {
    function Consumer() {
      useComboboxPortalContext();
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
        '<Combobox.Portal> is missing.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
