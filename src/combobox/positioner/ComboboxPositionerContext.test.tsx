// Port of packages/react/src/combobox/positioner/ComboboxPositionerContext.test.tsx
// Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
import { expect, vi, describe, it } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from '../../../test/utils';
import { useComboboxPositionerContext } from './ComboboxPositionerContext';

describe('ComboboxPositionerContext', () => {
  it('throws a descriptive error when a required consumer is outside the positioner', () => {
    function Consumer() {
      useComboboxPositionerContext();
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
        '<Combobox.Popup> and <Combobox.Arrow> must be used within the <Combobox.Positioner> component',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
