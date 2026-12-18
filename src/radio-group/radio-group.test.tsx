import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it, vi } from 'vitest';
import { RadioGroup } from './index';
import { Radio } from '../radio';

describe('RadioGroup', () => {
  const setup = (onValueChange = vi.fn()) =>
    render(() => (
      <RadioGroup defaultValue="b" name="fruit" onValueChange={onValueChange}>
        <Radio.Root value="a">
          <Radio.Indicator data-testid="ind-a" />
        </Radio.Root>
        <Radio.Root value="b">
          <Radio.Indicator data-testid="ind-b" />
        </Radio.Root>
        <Radio.Root value="c" disabled />
      </RadioGroup>
    ));

  it('selects on click and moves the tab stop', () => {
    const onValueChange = vi.fn();
    const { getAllByRole, queryByTestId } = setup(onValueChange);
    const [a, b] = getAllByRole('radio');
    expect(b).toHaveAttribute('aria-checked', 'true');
    expect(b).toHaveAttribute('tabindex', '0');
    expect(a).toHaveAttribute('tabindex', '-1');
    expect(queryByTestId('ind-a')).toBeNull();
    fireEvent.click(a);
    expect(onValueChange).toHaveBeenCalledWith('a', expect.anything());
    expect(a).toHaveAttribute('data-checked');
    expect(a).toHaveAttribute('tabindex', '0');
    expect(queryByTestId('ind-a')).toBeInTheDocument();
  });

  it('arrow keys move focus and select, skipping disabled radios', () => {
    const { getAllByRole } = setup();
    const [a, b] = getAllByRole('radio');
    b.focus();
    fireEvent.keyDown(b, { key: 'ArrowDown' });
    // c is disabled → wraps to a
    expect(document.activeElement).toBe(a);
    expect(a).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(a, { key: 'ArrowUp' });
    expect(b).toHaveAttribute('aria-checked', 'true');
  });

  it('hidden inputs share the group name', () => {
    const { container } = setup();
    const inputs = container.querySelectorAll('input[type=radio]');
    expect(inputs).toHaveLength(3);
    inputs.forEach((i) => expect(i).toHaveAttribute('name', 'fruit'));
    expect((inputs[1] as HTMLInputElement).checked).toBe(true);
  });
});
