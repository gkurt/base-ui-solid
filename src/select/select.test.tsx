import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Select } from './index';

afterEach(cleanup);
const flush = () => new Promise((r) => setTimeout(r, 0));

const fruits = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'blueberry', label: 'Blueberry' },
  { value: 'cherry', label: 'Cherry' },
];

function Fruit(props: { multiple?: boolean; defaultValue?: any; onValueChange?: (v: any, d: any) => void }) {
  return (
    <form data-testid="form">
      <Select.Root
        name="fruit"
        items={fruits}
        multiple={props.multiple}
        defaultValue={props.defaultValue}
        onValueChange={props.onValueChange}
        modal={false}
      >
        <Select.Trigger>
          <Select.Value placeholder="Pick a fruit" />
          <Select.Icon />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              {fruits.map((f) => (
                <Select.Item value={f.value} disabled={f.value === 'banana'}>
                  <Select.ItemIndicator data-testid={`ind-${f.value}`}>✓</Select.ItemIndicator>
                  <Select.ItemText>{f.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </form>
  );
}

describe('Select', () => {
  it('shows placeholder, opens, selects with click, closes, updates value and hidden input', async () => {
    const onValueChange = vi.fn();
    render(() => <Fruit onValueChange={onValueChange} />);
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent('Pick a fruit');
    expect(trigger).toHaveAttribute('data-placeholder');
    fireEvent.click(trigger);
    await flush();
    expect(screen.getByRole('listbox')).toHaveAttribute('data-open');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // First enabled option is highlighted when nothing is selected.
    expect(screen.getByRole('option', { name: /Apple/ })).toHaveAttribute('data-highlighted');
    fireEvent.click(screen.getByRole('option', { name: /Cherry/ }));
    expect(onValueChange).toHaveBeenCalledWith('cherry', expect.objectContaining({ reason: 'item-press' }));
    expect(trigger).toHaveTextContent('Cherry');
    expect(trigger).not.toHaveAttribute('data-placeholder');
    expect((screen.getByTestId('form') as HTMLFormElement).querySelector('input[name="fruit"]')).toHaveValue('cherry');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    await flush();
    expect(document.activeElement).toBe(trigger);
  });

  it('keyboard: ArrowDown opens on the selected item, skips disabled, typeahead, Enter selects', async () => {
    render(() => <Fruit defaultValue="apple" />);
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent('Apple');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    await flush();
    const apple = screen.getByRole('option', { name: /Apple/ });
    expect(apple).toHaveAttribute('data-selected');
    expect(document.activeElement).toBe(apple);
    expect(screen.getByTestId('ind-apple')).toBeInTheDocument();
    expect(screen.queryByTestId('ind-cherry')).toBeNull();
    fireEvent.keyDown(apple, { key: 'ArrowDown' });
    expect(document.activeElement).toHaveTextContent('Blueberry');
    fireEvent.keyDown(document.activeElement!, { key: 'c' });
    expect(document.activeElement).toHaveTextContent('Cherry');
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(trigger).toHaveTextContent('Cherry');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  });

  it('multiple selection keeps the popup open', async () => {
    render(() => <Fruit multiple />);
    fireEvent.click(screen.getByRole('combobox'));
    await flush();
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');
    fireEvent.click(screen.getByRole('option', { name: /Apple/ }));
    fireEvent.click(screen.getByRole('option', { name: /Cherry/ }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveTextContent('Apple, Cherry');
    expect(screen.getByTestId('form').querySelectorAll('input[name="fruit"]')).toHaveLength(2);
    fireEvent.click(screen.getByRole('option', { name: /Apple/ }));
    expect(screen.getByRole('combobox')).toHaveTextContent('Cherry');
  });

  it('Escape closes without changing the value', async () => {
    render(() => <Fruit defaultValue="apple" />);
    fireEvent.click(screen.getByRole('combobox'));
    await flush();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(screen.getByRole('combobox')).toHaveTextContent('Apple');
  });
});
