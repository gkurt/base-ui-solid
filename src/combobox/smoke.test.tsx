import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, flush } from 'test-utils';
import userEvent from '@testing-library/user-event';
import { Combobox } from '.';

describe('combobox smoke', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });
  it('opens, filters, selects', async () => {
    const onValueChange = vi.fn();
    render(() => (
      <Combobox.Root items={['apple', 'banana', 'cherry']} onValueChange={onValueChange}>
        <Combobox.Input data-testid="input" />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                {(item: string) => (
                  <Combobox.Item value={item}>{item}</Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));
    const input = screen.getByTestId('input') as HTMLInputElement;
    expect(input).toHaveAttribute('role', 'combobox');
    const user = userEvent.setup();
    await user.click(input);
    flush();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getAllByRole('option').length).toBe(3);
    await user.type(input, 'an');
    flush();
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['banana']);
    await user.keyboard('{ArrowDown}');
    flush();
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option').id);
    await user.keyboard('{Enter}');
    flush();
    expect(onValueChange).toHaveBeenCalledWith('banana', expect.anything());
    expect(input.value).toBe('banana');
  });
});
