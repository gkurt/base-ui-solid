import { fireEvent, render } from 'test-utils';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './index';
import { CheckboxGroup } from '../checkbox-group';

describe('Checkbox', () => {
  it('toggles and mounts the indicator', () => {
    const onChange = vi.fn();
    const { getByRole, queryByTestId, container } = render(() => (
      <Checkbox.Root name="tos" onCheckedChange={onChange}>
        <Checkbox.Indicator data-testid="ind" />
      </Checkbox.Root>
    ));
    const cb = getByRole('checkbox');
    expect(cb).toHaveAttribute('data-unchecked');
    expect(queryByTestId('ind')).toBeNull();
    fireEvent.click(cb);
    expect(onChange).toHaveBeenCalledWith(true, expect.anything());
    expect(cb).toHaveAttribute('aria-checked', 'true');
    expect(queryByTestId('ind')).toHaveAttribute('data-checked');
    const input = container.querySelector('input[type=checkbox]') as HTMLInputElement;
    expect(input.checked).toBe(true);
    expect(input.name).toBe('tos');
  });

  it('keyboard Space toggles; indeterminate is mixed', () => {
    const { getAllByRole } = render(() => (
      <>
        <Checkbox.Root />
        <Checkbox.Root indeterminate />
      </>
    ));
    const [a, b] = getAllByRole('checkbox');
    fireEvent.keyDown(a, { key: ' ' });
    expect(a).toHaveAttribute('aria-checked', 'true');
    expect(b).toHaveAttribute('aria-checked', 'mixed');
    expect(b).toHaveAttribute('data-indeterminate');
    expect(b).not.toHaveAttribute('data-unchecked');
  });

  it('disabled does nothing', () => {
    const { getByRole } = render(() => <Checkbox.Root disabled />);
    fireEvent.click(getByRole('checkbox'));
    expect(getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    expect(getByRole('checkbox')).toHaveAttribute('data-disabled');
  });
});

describe('CheckboxGroup', () => {
  it('tracks values and parent checkbox selects all', () => {
    const onValueChange = vi.fn();
    const { getAllByRole } = render(() => (
      <CheckboxGroup allValues={['a', 'b']} defaultValue={['a']} onValueChange={onValueChange}>
        <Checkbox.Root parent />
        <Checkbox.Root value="a" />
        <Checkbox.Root value="b" />
      </CheckboxGroup>
    ));
    const [parent, a, b] = getAllByRole('checkbox');
    expect(parent).toHaveAttribute('aria-checked', 'mixed');
    expect(a).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(parent);
    expect(onValueChange).toHaveBeenLastCalledWith(['a', 'b'], expect.anything());
    expect(b).toHaveAttribute('aria-checked', 'true');
    expect(parent).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(parent);
    expect(a).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(b);
    expect(onValueChange).toHaveBeenLastCalledWith(['b'], expect.anything());
  });
});

describe('Checkbox inside a label', () => {
  it('toggles exactly once per click on the checkbox or the label text', () => {
    const onChange = vi.fn();
    const { getByRole, getByText } = render(() => (
      <label>
        <Checkbox.Root onCheckedChange={onChange} />
        Accept
      </label>
    ));
    fireEvent.click(getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(getByText('Accept'));
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
  });
});
