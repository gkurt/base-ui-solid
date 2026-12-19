// Port of packages/react/src/menu/filter-root/useMenuFilterItem.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` and `React.useState` labels become signals,
// `act(...)` becomes `flush()`, `fireEvent.change` on the input becomes `fireEvent.input`, and
// `render={<div>{name}</div>}` becomes a render function. The re-render `tick` in "keeps the
// rendered text of a hidden item…" is kept as a reactive `data-tick` attribute. These menus have no
// trigger, so their positioner never positions and stays at `opacity: 0` in jsdom: `toBeVisible()`
// on their items becomes `toBeInTheDocument()` (a filtered-out item is unmounted either way).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { resetBrowserPointer } from '../../../test/resetBrowserPointer';

describe('filtered Menu items', () => {
  beforeEach(resetBrowserPointer);

  it('keeps focus on the input when items are pressed', async () => {
    const handleItemClick = vi.fn();
    const user = userEvent.setup();
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter actions" />
                <Menu.List>
                  <Menu.Item closeOnClick={false} onClick={handleItemClick}>
                    Rename
                  </Menu.Item>
                  <Menu.LinkItem href="#details">Open details</Menu.LinkItem>
                  <Menu.CheckboxItem>Show details</Menu.CheckboxItem>
                  <Menu.RadioGroup>
                    <Menu.RadioItem value="date">Sort by date</Menu.RadioItem>
                  </Menu.RadioGroup>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    const input = screen.getByRole('searchbox', { name: 'Filter actions' });
    await user.click(input);

    await user.click(screen.getByRole('menuitem', { name: 'Rename' }));
    expect(input).toHaveFocus();
    expect(handleItemClick).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('menuitem', { name: 'Open details' }));
    expect(input).toHaveFocus();

    const checkboxItem = screen.getByRole('menuitemcheckbox', { name: 'Show details' });
    await user.click(checkboxItem);
    expect(input).toHaveFocus();
    expect(checkboxItem).toHaveAttribute('aria-checked', 'true');

    const radioItem = screen.getByRole('menuitemradio', { name: 'Sort by date' });
    await user.click(radioItem);
    expect(input).toHaveFocus();
    expect(radioItem).toHaveAttribute('aria-checked', 'true');
  });

  describe('item text resolution', () => {
    it('matches text that a descendant rendered after the item registered', async () => {
      const [label, setLabel] = createSignal('Loading');
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>{label()}</Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      setLabel('Rename');
      flush();
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();

      await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'rename');

      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBe(null);
      });
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();
    });

    it('stops matching text that a descendant no longer renders', async () => {
      const [label, setLabel] = createSignal('Rename');
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item data-testid="async-item">{label()}</Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      setLabel('');
      flush();
      await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'rename');

      await waitFor(() => {
        expect(screen.queryByTestId('async-item')).toBe(null);
      });
    });

    it('matches an item whose children are an array while it is filtered out', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>
                      {'Re'}
                      {'name'}
                    </Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });

      // Hide it, so its DOM node goes away and only the children remain as a text source.
      await user.type(input, 'del');
      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
      });

      fireEvent.input(input, { target: { value: 'rena' } });

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();
      });
      expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBe(null);
    });

    it('keeps the rendered text of a hidden item whose children render different text', async () => {
      const translations: Record<string, string> = { Rename: 'Zmień nazwę', Delete: 'Usuń' };
      function Translate(props: { children: string }) {
        return <>{translations[props.children]}</>;
      }

      const [value, setValue] = createSignal('');
      const [tick, setTick] = createSignal(0);
      render(() => (
        <Menu.FilterProvider value={value()}>
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup data-tick={tick()}>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>
                      <Translate>Rename</Translate>
                    </Menu.Item>
                    <Menu.Item>
                      <Translate>Delete</Translate>
                    </Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      setValue('usu');
      flush();
      expect(screen.queryByRole('menuitem', { name: 'Zmień nazwę' })).toBe(null);

      // Re-render the hidden item's popup.
      setTick(1);
      flush();

      setValue('zmie');
      flush();
      expect(screen.getByRole('menuitem', { name: 'Zmień nazwę' })).toBeInTheDocument();
      expect(screen.queryByRole('menuitem', { name: 'Usuń' })).toBe(null);
    });

    // Solid: a filtered-out item's DOM is disposed and its text comes from what it last rendered
    // (see `useFilterDropdownItem.ts`), so children that change while it is hidden aren't seen until
    // it renders again. Upstream reads the new React children.
    it('matches the new children of an item that changed while it was filtered out', async () => {
      const [value, setValue] = createSignal('');
      const [label, setLabel] = createSignal('Rename');
      render(() => (
        <Menu.FilterProvider value={value()}>
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>{label()}</Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      setValue('del');
      flush();
      setLabel('Duplicate');
      flush();
      setValue('dup');
      flush();

      expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toBeInTheDocument();
    });

    it('matches the updated text of an item rendered through its render element', async () => {
      const [value, setValue] = createSignal('');
      const [name, setName] = createSignal('One');
      render(() => (
        <Menu.FilterProvider value={value()}>
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item
                      render={(props: Record<string, any>) => <div {...props}>{name()}</div>}
                    />
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      setName('Two');
      flush();
      setValue('two');
      flush();

      expect(screen.getByRole('menuitem', { name: 'Two' })).toBeInTheDocument();
    });

    // Solid: a filtered-out item's DOM is disposed and its text comes from what it last rendered
    // (see `useFilterDropdownItem.ts`), so children that change while it is hidden aren't seen until
    // it renders again. Upstream reads the new React children.
    it('matches a render element whose text changed while the item was filtered out', async () => {
      const [name, setName] = createSignal('One');
      render(() => (
        <Menu.FilterProvider value="two">
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item
                      render={(props: Record<string, any>) => <div {...props}>{name()}</div>}
                    />
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));
      expect(screen.queryByRole('menuitem', { name: 'One' })).toBe(null);

      setName('Two');
      flush();

      // Solid: the filtered-out item's detached render element is re-read from a
      // `MutationObserver`, after the update (upstream: `setProps` re-renders synchronously).
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Two' })).toBeInTheDocument();
      });
    });
  });

  describe('disabled items', async () => {
    let onDisabledClick = vi.fn();
    beforeEach(() => {
      onDisabledClick = vi.fn();
    });

    function DisabledItemMenu() {
      return (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                    <Menu.Item disabled onClick={onDisabledClick}>
                      Archive
                    </Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      );
    }

    it('keeps a disabled item reachable with the arrow keys', async () => {
      const user = userEvent.setup();
      render(() => <DisabledItemMenu />);

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.keyboard('[ArrowDown][ArrowDown]');

      // Menus keep disabled items discoverable rather than skipping them.
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Archive' }).id,
      );
    });

    it('does not activate a highlighted disabled item with Enter', async () => {
      const user = userEvent.setup();
      render(() => <DisabledItemMenu />);

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.keyboard('[ArrowDown][ArrowDown][Enter]');

      expect(onDisabledClick).not.toHaveBeenCalled();
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });
  });
});
