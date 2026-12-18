import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it, vi } from 'vitest';
import { NumberField } from './index';

const setup = (props: Record<string, any> = {}) =>
  render(() => (
    <NumberField.Root {...props}>
      <NumberField.Group>
        <NumberField.Decrement>-</NumberField.Decrement>
        <NumberField.Input />
        <NumberField.Increment>+</NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  ));

describe('NumberField', () => {
  it('increments/decrements with buttons and respects max', () => {
    const onValueChange = vi.fn();
    const { getByRole, getByLabelText } = setup({ defaultValue: 8, max: 10, onValueChange });
    const input = getByRole('textbox') as HTMLInputElement;
    fireEvent.pointerDown(getByLabelText('Increase'), { button: 0 });
    fireEvent.pointerUp(window);
    expect(onValueChange).toHaveBeenCalledWith(9, expect.objectContaining({ reason: 'increment-press' }));
    expect(input.value).toBe('9');
    fireEvent.pointerDown(getByLabelText('Increase'), { button: 0 });
    fireEvent.pointerUp(window);
    expect(input.value).toBe('10');
    expect(getByLabelText('Increase')).toBeDisabled();
    fireEvent.pointerDown(getByLabelText('Decrease'), { button: 0 });
    fireEvent.pointerUp(window);
    expect(input.value).toBe('9');
  });

  it('keyboard stepping with modifiers', () => {
    const { getByRole } = setup({ defaultValue: 5 });
    const input = getByRole('textbox') as HTMLInputElement;
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input.value).toBe('6');
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });
    expect(input.value).toBe('16');
    fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
    expect(input.value).toBe('15.9');
  });

  it('parses typed text and formats on blur', () => {
    const onValueChange = vi.fn();
    const { getByRole } = setup({ format: { style: 'currency', currency: 'USD' }, locale: 'en-US', onValueChange });
    const input = getByRole('textbox') as HTMLInputElement;
    input.focus();
    fireEvent.input(input, { target: { value: '1,234.5' } });
    expect(onValueChange).toHaveBeenLastCalledWith(1234.5, expect.anything());
    fireEvent.blur(input);
    expect(input.value).toBe('$1,234.50');
    fireEvent.input(input, { target: { value: '' } });
    expect(onValueChange).toHaveBeenLastCalledWith(null, expect.anything());
  });

  it('clamps to min when typing below it', () => {
    const { getByRole } = setup({ min: 0 });
    const input = getByRole('textbox') as HTMLInputElement;
    input.focus();
    fireEvent.input(input, { target: { value: '-5' } });
    fireEvent.blur(input);
    expect(input.value).toBe('0');
  });
});
