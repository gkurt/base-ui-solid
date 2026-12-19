// Port of packages/react/src/combobox/input/ComboboxInput.android.test.tsx
// Solid: React's `onChange` is `onInput`, so the change is dispatched as an `input` event.
import { expect, vi, describe, it } from 'vitest';
import { fireEvent, render, screen } from 'test-utils';
import { Combobox } from '..';

vi.mock('../../base-utils/platform', async () => {
  const actual =
    await vi.importActual<typeof import('../../base-utils/platform')>('../../base-utils/platform');
  return {
    ...actual,
    platform: {
      ...actual.platform,
      os: { ...actual.platform.os, android: true },
    },
  };
});

describe('<Combobox.Input /> on Android', () => {
  it('propagates changes during Android composition', async () => {
    const onInputValueChange = vi.fn();
    render(() => (
      <Combobox.Root onInputValueChange={onInputValueChange}>
        <Combobox.Input />
      </Combobox.Root>
    ));

    const input = screen.getByRole('combobox');
    fireEvent.compositionStart(input);
    fireEvent.input(input, { target: { value: 'a' } });

    expect(onInputValueChange).toHaveBeenCalledWith('a', expect.anything());
  });
});
