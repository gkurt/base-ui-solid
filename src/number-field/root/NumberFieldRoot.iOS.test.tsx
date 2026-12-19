// Port of packages/react/src/number-field/root/NumberFieldRoot.iOS.test.tsx
import { createSignal } from 'solid-js';
import { screen, fireEvent, flush, waitFor } from 'test-utils';
import { render, act, createClock, pasteText } from '../test-utils';
import { NumberField } from '../index';
import { expect, vi, describe, it } from 'vitest';

vi.mock('../../base-utils/platform', async () => {
  const actual =
    await vi.importActual<typeof import('../../base-utils/platform')>('../../base-utils/platform');

  return {
    ...actual,
    platform: {
      ...actual.platform,
      os: { ...actual.platform.os, ios: true, apple: true },
    },
  };
});

describe('<NumberField.Root /> iOS', () => {
  
  // The iOS numeric software keyboard has no decimal key, and no minus key at all, so the input
  // mode is widened just enough to keep every valid character typeable.
  it('uses the decimal keyboard when negative values are impossible', async () => {
    render(() => <NumberField.Root min={0}>
        <NumberField.Input />
      </NumberField.Root>,
    );

    expect(screen.getByRole('textbox')).toHaveAttribute('inputmode', 'decimal');
  });

  it('uses the text keyboard when negative values are allowed', async () => {
    render(() => <NumberField.Root min={-5}>
        <NumberField.Input />
      </NumberField.Root>,
    );

    expect(screen.getByRole('textbox')).toHaveAttribute('inputmode', 'text');
  });

  it('uses the text keyboard when no minimum is set', async () => {
    render(() => <NumberField.Root>
        <NumberField.Input />
      </NumberField.Root>,
    );

    expect(screen.getByRole('textbox')).toHaveAttribute('inputmode', 'text');
  });
});
