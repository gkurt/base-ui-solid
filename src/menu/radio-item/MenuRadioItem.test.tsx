// Port of packages/react/src/menu/radio-item/MenuRadioItem.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()`, and the fake clock
// (`shouldAdvanceTime`) becomes real timers with `waitFor`. Cases gated `skipIf(isJSDOM)` upstream
// keep the gate and run in a real browser (`VITEST_ENV=chromium`).
//
// Dropped (React-only):
// - perf: does not rerender menu items unnecessarily (React render counts)
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Errored } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { isJSDOM } from '../../base-utils/testUtils';
import { describeConformance } from '../../../test/describeConformance';
import { MenuRadioGroupContext } from '../radio-group/MenuRadioGroupContext';

const testRadioGroupContext = {
  value: '0',
  setValue: () => {},
  disabled: false,
};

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
  return screen.findByRole('menuitemradio');
}

describe('<Menu.RadioItem />', () => {
  describeConformance((props) => <Menu.RadioItem value="0" {...props} />, () => ({
    render: (node) => {
      return render(() => (
        <Menu.Root open>
          <MenuRadioGroupContext value={testRadioGroupContext}>
            {node()}
          </MenuRadioGroupContext>
        </Menu.Root>
      ));
    },
    refInstanceof: window.HTMLDivElement,
  }));

  // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call
  // (`Menu.RadioItem` renders its inner part from JSX, so without a boundary the error also
  // escapes that computation as an uncaught exception).
  it('throws when rendered outside Menu.RadioGroup', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Menu.Root open>
            <Menu.RadioItem value="one" />
          </Menu.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'MenuRadioGroupContext is missing. MenuRadioGroup parts must be placed within <Menu.RadioGroup>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('state management', () => {
    it('adds the state and ARIA attributes when selected', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.RadioGroup defaultValue={0}>
            <Menu.RadioItem value={1}>Item</Menu.RadioItem>
          </Menu.RadioGroup>
        </TestMenu>
      ));

      const item = await openWithClick(user);
      await user.click(item);
      flush();

      expect(item).toHaveAttribute('aria-checked', 'true');
      expect(item).toHaveAttribute('data-checked', '');
    });

    it.each([{ key: 'Space' }, { key: 'Enter' }])(
      'selects the item when $key is pressed',
      async ({ key }) => {
        const user = userEvent.setup();
        render(() => (
          <Menu.Root>
            <Menu.Trigger>Open</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.RadioGroup defaultValue={0}>
                  <Menu.RadioItem value={1}>Item</Menu.RadioItem>
                </Menu.RadioGroup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ));

        const trigger = screen.getByRole('button', { name: 'Open' });
        trigger.focus();
        flush();
        await user.keyboard('[ArrowDown]');
        const item = await screen.findByRole('menuitemradio');

        await waitFor(() => {
          expect(item).toHaveFocus();
        });

        await user.keyboard(`[${key}]`);
        flush();
        expect(item).toHaveAttribute('data-checked', '');
      },
    );

    it.skipIf(isJSDOM)(
      'does not select when Space is pressed during an active typeahead session',
      async () => {
        const onValueChange = vi.fn();
        const user = userEvent.setup();
        render(() => (
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.RadioGroup defaultValue={0} onValueChange={onValueChange}>
                    <Menu.RadioItem value={1}>Item One</Menu.RadioItem>
                    <Menu.RadioItem value={2}>Item Two</Menu.RadioItem>
                  </Menu.RadioGroup>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ));

        const [itemOne, itemTwo] = screen.getAllByRole('menuitemradio');

        itemOne.focus();
        flush();

        await user.keyboard('Item T');

        await waitFor(() => {
          expect(itemTwo).toHaveFocus();
        });

        await user.keyboard('[Space]');
        await user.keyboard('[Space]');
        flush();

        expect(onValueChange.mock.calls.length > 0).toBe(false);
        expect(itemTwo).toHaveAttribute('aria-checked', 'false');
      },
    );

    it('calls `onValueChange` when the item is clicked', async () => {
      const onValueChange = vi.fn();
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.RadioGroup defaultValue={0} onValueChange={onValueChange}>
            <Menu.RadioItem value={1}>Item</Menu.RadioItem>
          </Menu.RadioGroup>
        </TestMenu>
      ));

      const item = await openWithClick(user);
      await user.click(item);

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.lastCall?.[0]).toBe(1);
    });

    it('does not select when `onValueChange` cancels the event', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.RadioGroup
            defaultValue={0}
            onValueChange={(_: unknown, eventDetails: any) => {
              eventDetails.cancel();
            }}
          >
            <Menu.RadioItem value={1}>Item</Menu.RadioItem>
          </Menu.RadioGroup>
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
          <Menu.RadioGroup defaultValue={0}>
            <Menu.RadioItem value={1}>Item</Menu.RadioItem>
          </Menu.RadioGroup>
        </TestMenu>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      const item = await openWithClick(user);
      await user.click(item);

      await user.click(trigger); // close the menu

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });

      await user.click(trigger); // reopen the menu

      const itemAfterReopen = await screen.findByRole('menuitemradio');
      expect(itemAfterReopen).toHaveAttribute('aria-checked', 'true');
      expect(itemAfterReopen).toHaveAttribute('data-checked', '');
    });
  });

  describe('prop: closeOnClick', () => {
    it('when `closeOnClick=true`, closes the menu when the item is clicked', async () => {
      const user = userEvent.setup();
      render(() => (
        <TestMenu>
          <Menu.RadioGroup defaultValue={0}>
            <Menu.RadioItem closeOnClick value={1}>
              Item
            </Menu.RadioItem>
          </Menu.RadioGroup>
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
          <Menu.RadioGroup defaultValue={0}>
            <Menu.RadioItem value={1}>Item</Menu.RadioItem>
          </Menu.RadioGroup>
        </TestMenu>
      ));

      const item = await openWithClick(user);
      await user.click(item);
      flush();

      expect(screen.queryByRole('menu')).not.toBe(null);
    });
  });

  describe('prop: focusableWhenDisabled', () => {
    it('can be focused but not interacted with when a radio group is disabled', async () => {
      const handleClick = vi.fn();
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleValueChange = vi.fn();

      render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.RadioGroup defaultValue={0} disabled onValueChange={handleValueChange}>
                  <Menu.RadioItem
                    value="one"
                    onClick={handleClick}
                    onKeyDown={handleKeyDown}
                    onKeyUp={handleKeyUp}
                  >
                    one
                  </Menu.RadioItem>
                  <Menu.RadioItem
                    value="two"
                    onClick={handleClick}
                    onKeyDown={handleKeyDown}
                    onKeyUp={handleKeyUp}
                  >
                    two
                  </Menu.RadioItem>
                </Menu.RadioGroup>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const [item1, item2] = screen.getAllByRole('menuitemradio');

      expect(item1).toHaveAttribute('data-disabled');
      expect(item2).toHaveAttribute('data-disabled');

      item1.focus();
      flush();
      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'Enter' });
      expect(handleKeyDown.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleValueChange.mock.calls.length).toBe(0);

      fireEvent.keyUp(item1, { key: 'Space' });
      expect(handleKeyDown.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleValueChange.mock.calls.length).toBe(0);

      fireEvent.click(item1);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleValueChange.mock.calls.length).toBe(0);

      fireEvent.keyDown(item1, { key: 'ArrowDown' });
      expect(handleKeyDown.mock.calls.length).toBe(0);
      await waitFor(() => {
        expect(item2).toHaveFocus();
      });

      fireEvent.keyDown(item2, { key: 'Enter' });
      expect(handleKeyDown.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleValueChange.mock.calls.length).toBe(0);

      fireEvent.keyUp(item2, { key: 'Space' });
      expect(handleKeyDown.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleValueChange.mock.calls.length).toBe(0);

      fireEvent.click(item2);
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleValueChange.mock.calls.length).toBe(0);
    });
  });

  it('can be focused but not interacted with when individual items are disabled', async () => {
    const handleClick = vi.fn();
    const handleKeyDown = vi.fn();
    const handleKeyUp = vi.fn();
    const handleValueChange = vi.fn();

    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.RadioGroup defaultValue={0} onValueChange={handleValueChange}>
                <Menu.RadioItem
                  value="one"
                  onClick={handleClick}
                  onKeyDown={handleKeyDown}
                  onKeyUp={handleKeyUp}
                  disabled
                >
                  one
                </Menu.RadioItem>
                <Menu.RadioItem
                  value="two"
                  onClick={handleClick}
                  onKeyDown={handleKeyDown}
                  onKeyUp={handleKeyUp}
                >
                  two
                </Menu.RadioItem>
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const [item1, item2] = screen.getAllByRole('menuitemradio');

    expect(item1).toHaveAttribute('data-disabled');
    expect(item2).not.toHaveAttribute('data-disabled');

    item1.focus();
    flush();
    expect(item1).toHaveFocus();

    fireEvent.keyDown(item1, { key: 'Enter' });
    expect(handleKeyDown.mock.calls.length).toBe(0);
    expect(handleClick.mock.calls.length).toBe(0);
    expect(handleValueChange.mock.calls.length).toBe(0);

    fireEvent.keyUp(item1, { key: 'Space' });
    expect(handleKeyDown.mock.calls.length).toBe(0);
    expect(handleClick.mock.calls.length).toBe(0);
    expect(handleValueChange.mock.calls.length).toBe(0);

    fireEvent.click(item1);
    expect(handleClick.mock.calls.length).toBe(0);
    expect(handleValueChange.mock.calls.length).toBe(0);

    fireEvent.keyDown(item1, { key: 'ArrowDown' });
    expect(handleKeyDown.mock.calls.length).toBe(0);
    await waitFor(() => {
      expect(item2).toHaveFocus();
    });

    fireEvent.keyDown(item2, { key: 'Enter' });
    expect(handleKeyDown.mock.calls.length).toBe(1);
    expect(handleClick.mock.calls.length).toBe(1);
    expect(handleValueChange.mock.calls.length).toBe(1);
    expect(handleValueChange.mock.calls[0][0]).toBe('two');

    fireEvent.keyDown(item2, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(item1).toHaveFocus();
    });
  });
});
