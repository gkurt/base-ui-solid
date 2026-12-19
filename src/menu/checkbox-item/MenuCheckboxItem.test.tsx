// Port of packages/react/src/menu/checkbox-item/MenuCheckboxItem.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()`, and the fake clock
// (`shouldAdvanceTime`) becomes real timers with `waitFor`. Cases gated on `isJSDOM` upstream keep
// the gate and run in a real browser (`VITEST_ENV=chromium`).
//
// Dropped (React-only):
// - perf: does not rerender menu items unnecessarily (React render counts)
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { isJSDOM } from '../../base-utils/testUtils';
import { describeConformance } from '../../../test/describeConformance';

function TestMenu(props: {
  rootProps?: Record<string, any>;
  portalProps?: Record<string, any>;
  children: JSX.Element;
}) {
  return (
    <Menu.Root {...props.rootProps}>
      <Menu.Trigger>Open</Menu.Trigger>
      <Menu.Portal {...props.portalProps}>
        <Menu.Positioner>
          <Menu.Popup>{props.children}</Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

async function openWithClick(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Open' }));
  return screen.findByRole('menuitemcheckbox');
}

describe('<Menu.CheckboxItem />', () => {
  describeConformance((props) => <Menu.CheckboxItem {...props} />, () => ({
    render: (node) => {
      return render(() => <Menu.Root open>{node()}</Menu.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));

  describe('state management', () => {
    it.each([
      { checked: true, ariaChecked: 'true', dataState: 'checked' },
      { checked: false, ariaChecked: 'false', dataState: 'unchecked' },
    ])(
      'adds the state and ARIA attributes when checked=$checked',
      async ({ checked, ariaChecked, dataState }) => {
        const user = userEvent.setup();
        render(() => (
          <TestMenu>
            <Menu.CheckboxItem checked={checked}>Item</Menu.CheckboxItem>
          </TestMenu>
        ));

        const item = await openWithClick(user);
        expect(item).toHaveAttribute('aria-checked', ariaChecked);
        expect(item).toHaveAttribute(`data-${dataState}`, '');
      },
    );

    it('toggles the checked state when clicked', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.CheckboxItem>Item</Menu.CheckboxItem>
        </TestMenu>
      ));

      const item = await openWithClick(user);
      await user.click(item);
      flush();

      expect(item).toHaveAttribute('aria-checked', 'true');
      expect(item).toHaveAttribute('data-checked', '');

      await user.click(item);
      flush();

      expect(item).toHaveAttribute('aria-checked', 'false');
      expect(item).toHaveAttribute('data-unchecked', '');
    });

    it('toggles the checked state when Space is pressed', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.CheckboxItem>Item</Menu.CheckboxItem>
        </TestMenu>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      trigger.focus();
      flush();
      await user.keyboard('[ArrowDown]');
      const item = await screen.findByRole('menuitemcheckbox');

      await waitFor(() => {
        expect(item).toHaveFocus();
      });

      await user.keyboard('[Space]');
      flush();
      expect(item).toHaveAttribute('data-checked', '');

      await user.keyboard('[Space]');
      flush();
      expect(item).toHaveAttribute('data-unchecked', '');
    });

    it('toggles with Space after closing during typeahead and reopening', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.CheckboxItem>Settings</Menu.CheckboxItem>
        </TestMenu>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      trigger.focus();
      flush();
      await user.keyboard('[Enter]');
      await waitFor(() => {
        expect(screen.getByRole('menuitemcheckbox')).toHaveFocus();
      });

      await user.keyboard('s[Escape]');
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });

      await user.keyboard('[Enter]');
      const item = await screen.findByRole('menuitemcheckbox');
      await waitFor(() => {
        expect(item).toHaveFocus();
      });
      expect(item).toHaveAttribute('aria-checked', 'false');

      await user.keyboard('[Space]');
      flush();
      expect(item).toHaveAttribute('aria-checked', 'true');
    });

    it.skipIf(isJSDOM)(
      'does not toggle when Space is pressed during an active typeahead session',
      async () => {
        const onCheckedChange = vi.fn();
        const user = userEvent.setup();
        render(() => (
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.CheckboxItem onCheckedChange={onCheckedChange}>Item One</Menu.CheckboxItem>
                  <Menu.CheckboxItem onCheckedChange={onCheckedChange}>Item Two</Menu.CheckboxItem>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ));

        const [itemOne, itemTwo] = screen.getAllByRole('menuitemcheckbox');

        itemOne.focus();
        flush();

        await user.keyboard('Item T');

        await waitFor(() => {
          expect(itemTwo).toHaveFocus();
        });

        await user.keyboard('[Space]');
        await user.keyboard('[Space]');
        flush();

        expect(onCheckedChange.mock.calls.length > 0).toBe(false);
        expect(itemTwo).toHaveAttribute('aria-checked', 'false');
      },
    );

    it('toggles the checked state when Enter is pressed', async ({ skip }) => {
      if (isJSDOM) {
        skip();
      }

      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.CheckboxItem>Item</Menu.CheckboxItem>
        </TestMenu>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      trigger.focus();
      flush();

      await user.keyboard('[ArrowDown]');
      const item = await screen.findByRole('menuitemcheckbox');

      await waitFor(() => {
        expect(item).toHaveFocus();
      });

      await user.keyboard('[Enter]');
      flush();
      expect(item).toHaveAttribute('data-checked', '');
    });

    it('calls `onCheckedChange` when the item is clicked', async () => {
      const onCheckedChange = vi.fn();
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.CheckboxItem onCheckedChange={onCheckedChange}>Item</Menu.CheckboxItem>
        </TestMenu>
      ));

      const item = await openWithClick(user);
      await user.click(item);

      expect(onCheckedChange.mock.calls.length).toBe(1);
      expect(onCheckedChange.mock.lastCall?.[0]).toBe(true);

      await user.click(item);

      expect(onCheckedChange.mock.calls.length).toBe(2);
      expect(onCheckedChange.mock.lastCall?.[0]).toBe(false);
    });

    it('does not toggle when `onCheckedChange` cancels the event', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.CheckboxItem
            onCheckedChange={(_: boolean, eventDetails: any) => {
              eventDetails.cancel();
            }}
          >
            Item
          </Menu.CheckboxItem>
        </TestMenu>
      ));

      const item = await openWithClick(user);
      await user.click(item);
      flush();

      expect(item).toHaveAttribute('aria-checked', 'false');
      expect(item).not.toHaveAttribute('data-checked');
    });

    it('keeps the state when closed and reopened', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu rootProps={{ modal: false }} portalProps={{ keepMounted: true }}>
          <Menu.CheckboxItem>Item</Menu.CheckboxItem>
        </TestMenu>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      trigger.focus();
      flush();

      await user.keyboard('{Enter}');

      const item = await screen.findByRole('menuitemcheckbox');
      await user.click(item);

      await user.keyboard('{Enter}');
      await user.keyboard('{Enter}');
      flush();

      const itemAfterReopen = screen.getByRole('menuitemcheckbox', { hidden: true });
      expect(itemAfterReopen).toHaveAttribute('aria-checked', 'true');
      expect(itemAfterReopen).toHaveAttribute('data-checked');
    });
  });

  describe('prop: closeOnClick', () => {
    it('when `closeOnClick=true`, closes the menu when the item is clicked', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.CheckboxItem closeOnClick>Item</Menu.CheckboxItem>
        </TestMenu>
      ));

      const item = await openWithClick(user);
      await user.click(item);

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });
    });

    it('does not close the menu when the item is clicked by default', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.CheckboxItem>Item</Menu.CheckboxItem>
        </TestMenu>
      ));

      const item = await openWithClick(user);
      await user.click(item);
      flush();

      expect(screen.queryByRole('menu')).not.toBe(null);
    });
  });

  describe('prop: focusableWhenDisabled', () => {
    it('can be focused but not interacted with when disabled', () => {
      const handleCheckedChange = vi.fn();
      const handleClick = vi.fn();
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();

      render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.CheckboxItem
                  disabled
                  onCheckedChange={handleCheckedChange}
                  onClick={handleClick}
                  onKeyDown={handleKeyDown}
                  onKeyUp={handleKeyUp}
                >
                  Item
                </Menu.CheckboxItem>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const item = screen.getByRole('menuitemcheckbox');
      item.focus();
      flush();
      expect(item).toHaveFocus();

      fireEvent.keyDown(item, { key: 'Enter' });
      expect(handleKeyDown.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleCheckedChange.mock.calls.length).toBe(0);

      fireEvent.keyUp(item, { key: 'Space' });
      expect(handleKeyUp.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleCheckedChange.mock.calls.length).toBe(0);

      fireEvent.click(item);
      expect(handleKeyDown.mock.calls.length).toBe(0);
      expect(handleKeyUp.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleCheckedChange.mock.calls.length).toBe(0);
    });
  });
});
