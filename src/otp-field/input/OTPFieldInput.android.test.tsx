// Port of packages/react/src/otp-field/input/OTPFieldInput.android.test.tsx
// Solid: `@base-ui/utils/platform` is `src/base-utils/platform`; `fireEvent.change` becomes a
// `value` write plus `fireEvent.input`.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { OTPField } from '..';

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

describe('<OTPField.Input /> Android', () => {
  it('commits each change during an IME composition', () => {
    const onValueChange = vi.fn();

    render(() => (
      <OTPField.Root length={3} validationType="alphanumeric" onValueChange={onValueChange}>
        <OTPField.Input />
        <OTPField.Input />
        <OTPField.Input />
      </OTPField.Root>
    ));

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');

    inputs[0].focus();
    flush();

    fireEvent.compositionStart(inputs[0]);
    inputs[0].value = 'a';
    fireEvent.input(inputs[0]);

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith('a', expect.anything());
    expect(document.activeElement).toBe(inputs[1]);

    fireEvent.compositionEnd(inputs[0]);

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(inputs.map((input) => input.value)).toEqual(['a', '', '']);
  });
});
