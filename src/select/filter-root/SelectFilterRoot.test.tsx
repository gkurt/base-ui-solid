// Port of packages/react/src/select/filter-root/SelectFilterRoot.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes signals and `act(...)` becomes
// `flush()`.
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { For } from 'solid-js';
import { render, screen, waitFor } from 'test-utils';
import { Select } from '..';

const countries = [
  { value: 'au', label: 'Australia' },
  { value: 'fr', label: 'France' },
  { value: 'de', label: 'Germany' },
  { value: 'jp', label: 'Japan' },
];

function Test(
  props: {
    root?: Partial<Select.Root.Props<string, boolean>>;
    provider?: Partial<Select.FilterProvider.Props>;
    positioner?: Partial<Select.Positioner.Props>;
    items?: typeof countries;
  } = {},
) {
  const items = () => props.items ?? countries;
  return (
    <Select.FilterProvider {...props.provider}>
      <Select.Root items={items()} {...(props.root as Select.Root.Props<string, false>)}>
        <Select.Label>Country</Select.Label>
        <Select.Trigger data-testid="trigger">
          <Select.Value data-testid="value" />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner {...props.positioner}>
            <Select.Popup data-testid="popup">
              <Select.Input aria-label="Filter countries" />
              <Select.Clear aria-label="Clear filter" />
              <Select.Empty>No matches</Select.Empty>
              <Select.List data-testid="list">
                <For each={items()}>
                  {(country) => (
                    <Select.Item value={country.value}>
                      <Select.ItemText>{country.label}</Select.ItemText>
                    </Select.Item>
                  )}
                </For>
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </Select.FilterProvider>
  );
}

describe('<Select.FilterProvider><Select.Root/></Select.FilterProvider>', () => {
  describe('semantics', () => {
    it('renders a combobox trigger that opens a dialog with a searchbox and a listbox', () => {
      render(() => <Test root={{ defaultOpen: true }} />);

      const trigger = screen.getByTestId('trigger');
      const popup = screen.getByTestId('popup');
      const input = screen.getByRole('searchbox', { name: 'Filter countries' });
      const list = screen.getByRole('listbox', { name: 'Country' });

      expect(trigger.tagName).toBe('BUTTON');
      expect(trigger).toHaveAttribute('role', 'combobox');
      expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger).toHaveAttribute('aria-controls', popup.id);
      expect(popup).toHaveAttribute('role', 'dialog');
      expect(popup).toHaveAttribute('aria-labelledby', screen.getByText('Country').id);
      expect(popup).not.toHaveAttribute('aria-activedescendant');
      expect(input).toHaveAttribute('aria-controls', list.id);
      expect(screen.getAllByRole('combobox')).toEqual([trigger]);
      expect(screen.getAllByRole('option')).toHaveLength(4);
      screen.getAllByRole('option').forEach((option) => {
        expect(option).toHaveAttribute('tabindex', '-1');
        expect(option.id).not.toBe('');
      });
    });
  });

  describe('filtering', () => {
    it('filters the options and shows the empty state', async () => {
      const user = userEvent.setup();
      render(() => <Test root={{ defaultOpen: true }} />);
      const input = screen.getByRole('searchbox', { name: 'Filter countries' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.keyboard('an');
      expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
        'France',
        'Germany',
        'Japan',
      ]);
      expect(screen.queryByText('No matches')).toBe(null);

      await user.keyboard('x');
      expect(screen.queryAllByRole('option')).toHaveLength(0);
      expect(await screen.findByText('No matches')).not.toBe(null);

      await user.click(screen.getByLabelText('Clear filter'));
      expect(input).toHaveValue('');
      expect(screen.getAllByRole('option')).toHaveLength(4);
      expect(input).toHaveFocus();
    });
  });
});
