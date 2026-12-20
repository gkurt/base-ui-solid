// Solid-only: React calls a control's input ref with `null` on unmount, which clears
// `validation.inputRef`. Outside a `<Field.Root>` that ref is the module-level default shared by
// every control, so a control that never clears it keeps its removed DOM tree alive.
import { describe, expect, it } from 'vitest';
import type { JSX } from '@solidjs/web';
import { render } from 'test-utils';
import { DEFAULT_FIELD_ROOT_CONTEXT } from './FieldRootContext';
import { NumberField } from '../../number-field';
import { Slider } from '../../slider';
import { OTPField } from '../../otp-field';
import { Combobox } from '../../combobox';
import { Select } from '../../select';

const controls: Array<[string, () => JSX.Element]> = [
  [
    'NumberField',
    () => (
      <NumberField.Root>
        <NumberField.Input />
      </NumberField.Root>
    ),
  ],
  [
    'Slider',
    () => (
      <Slider.Root>
        <Slider.Control>
          <Slider.Thumb />
        </Slider.Control>
      </Slider.Root>
    ),
  ],
  [
    'OTPField',
    () => (
      <OTPField.Root length={2}>
        <OTPField.Input />
        <OTPField.Input />
      </OTPField.Root>
    ),
  ],
  [
    'Combobox',
    () => (
      <Combobox.Root items={['a']}>
        <Combobox.Input />
      </Combobox.Root>
    ),
  ],
  [
    'Select',
    () => (
      <Select.Root>
        <Select.Trigger />
      </Select.Root>
    ),
  ],
];

describe('validation.inputRef outside a Field', () => {
  it.each(controls)('%s clears it on unmount', (_name, renderControl) => {
    const { unmount } = render(renderControl);
    expect(DEFAULT_FIELD_ROOT_CONTEXT.validation.inputRef.current).toBeInstanceOf(
      HTMLInputElement,
    );

    unmount();
    expect(DEFAULT_FIELD_ROOT_CONTEXT.validation.inputRef.current).toBe(null);
  });
});
