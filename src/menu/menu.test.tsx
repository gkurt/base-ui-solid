import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach } from 'vitest';
import { describe, expect, it, vi } from 'vitest';
import { Menu } from './index';

const flush = () => new Promise((r) => setTimeout(r, 0));
afterEach(cleanup);

function Basic(props: { onSelect?: () => void; onOpenChange?: (o: boolean, d: any) => void }) {
  return (
    <Menu.Root onOpenChange={props.onOpenChange} modal={false}>
      <Menu.Trigger>Open</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner>
          <Menu.Popup>
            <Menu.Item onClick={props.onSelect}>Apple</Menu.Item>
            <Menu.Item disabled>Banana</Menu.Item>
            <Menu.Item>Cherry</Menu.Item>
            <Menu.CheckboxItem>
              <Menu.CheckboxItemIndicator data-testid="check" />
              Grid
            </Menu.CheckboxItem>
            <Menu.RadioGroup defaultValue="a">
              <Menu.RadioItem value="a">Radio A</Menu.RadioItem>
              <Menu.RadioItem value="b">Radio B</Menu.RadioItem>
            </Menu.RadioGroup>
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Item>Nested</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.SubmenuRoot>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

describe('Menu', () => {
  it('opens on click, wires aria, closes on item click and returns focus', async () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    render(() => <Basic onSelect={onSelect} onOpenChange={onOpenChange} />);
    const { getByRole, queryByRole, getByText, getAllByRole, queryAllByRole, queryByTestId } = screen;
    const trigger = getByRole('button', { name: 'Open' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    fireEvent.click(trigger);
    await flush();
    const menu = getByRole('menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('data-popup-open');
    expect(menu).toHaveAttribute('data-open');
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: 'trigger-press' }));
    trigger.focus();
    fireEvent.click(getByText('Apple'));
    expect(onSelect).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: 'item-press' }));
    await waitFor(() => expect(queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('keyboard: ArrowDown opens and highlights first, skips disabled, Home/End, typeahead', async () => {
    render(() => <Basic />);
    const { getByRole, queryByRole, getByText, getAllByRole, queryAllByRole, queryByTestId } = screen;
    const trigger = getByRole('button', { name: 'Open' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    await flush();
    const apple = getByText('Apple');
    expect(apple).toHaveAttribute('data-highlighted');
    expect(document.activeElement).toBe(apple);
    fireEvent.keyDown(apple, { key: 'ArrowDown' });
    expect(getByText('Cherry')).toHaveAttribute('data-highlighted');
    expect(getByText('Banana')).toHaveAttribute('data-disabled');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(getByText('More')).toHaveAttribute('data-highlighted');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(apple).toHaveAttribute('data-highlighted');
    fireEvent.keyDown(document.activeElement!, { key: 'g' });
    expect(document.activeElement?.textContent).toBe('Grid');
    // Loops from first to last with ArrowUp.
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(getByText('More')).toHaveAttribute('data-highlighted');
  });

  it('checkbox and radio items toggle without closing', async () => {
    render(() => <Basic />);
    const { getByRole, queryByRole, getByText, getAllByRole, queryAllByRole, queryByTestId } = screen;
    fireEvent.click(getByRole('button', { name: 'Open' }));
    await flush();
    const checkbox = getByRole('menuitemcheckbox');
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    expect(queryByTestId('check')).toBeNull();
    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
    expect(checkbox).toHaveAttribute('data-checked');
    expect(queryByTestId('check')).not.toBeNull();
    const [a, b] = getAllByRole('menuitemradio');
    expect(a).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(b);
    expect(b).toHaveAttribute('aria-checked', 'true');
    expect(a).toHaveAttribute('aria-checked', 'false');
    expect(getByRole('menu')).toBeInTheDocument();
  });

  it('submenu opens with ArrowRight, Escape closes one level, outside press closes all', async () => {
    render(() => <Basic />);
    const { getByRole, queryByRole, getByText, getAllByRole, queryAllByRole, queryByTestId } = screen;
    fireEvent.click(getByRole('button', { name: 'Open' }));
    await flush();
    const more = getByText('More');
    more.focus();
    fireEvent.keyDown(more, { key: 'ArrowRight' });
    await flush();
    expect(getAllByRole('menu')).toHaveLength(2);
    expect(document.activeElement).toBe(getByText('Nested'));
    expect(more).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(getAllByRole('menu')).toHaveLength(1));
    await flush();
    expect(document.activeElement).toBe(more);
    // Reopen, then press outside.
    fireEvent.keyDown(more, { key: 'ArrowRight' });
    await flush();
    expect(getAllByRole('menu')).toHaveLength(2);
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(queryAllByRole('menu')).toHaveLength(0));
  });

  it('Escape closes the root menu', async () => {
    render(() => <Basic />);
    const { getByRole, queryByRole, getByText, getAllByRole, queryAllByRole, queryByTestId } = screen;
    fireEvent.click(getByRole('button', { name: 'Open' }));
    await flush();
    fireEvent.keyDown(getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(queryByRole('menu')).toBeNull());
  });
});
