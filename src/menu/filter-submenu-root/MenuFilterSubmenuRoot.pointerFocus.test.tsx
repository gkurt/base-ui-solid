// Port of packages/react/src/menu/filter-submenu-root/MenuFilterSubmenuRoot.pointerFocus.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()` and `waitSingleFrame` awaits
// one animation frame. The conditional `Menu.FilterProvider` / `React.Fragment` wrapper becomes a
// `<Show>`. Nothing dropped.
import { beforeEach, describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { firePointer } from '../../../test/pointer';
import { Menu } from '..';
import { resetBrowserPointer } from '../../../test/resetBrowserPointer';

function waitSingleFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function Test(props: { filteredParent: boolean; openOnHover?: boolean }) {
  const menu = (): JSX.Element => (
    <Menu.Root defaultOpen modal={false}>
      <Menu.Trigger>Actions</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner>
          <Menu.Popup>
            <Show when={props.filteredParent}>
              <Menu.Input aria-label="Filter actions" />
            </Show>
            <Menu.List data-testid="parent-list">
              <Menu.FilterProvider>
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger openOnHover={props.openOnHover} delay={0}>
                    More
                  </Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup>
                        <Menu.Input aria-label="Filter more actions" />
                        <Menu.List>
                          <Menu.Item>Share</Menu.Item>
                        </Menu.List>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.FilterProvider>
            </Menu.List>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
  return (
    <Show when={props.filteredParent} fallback={menu()}>
      <Menu.FilterProvider>{menu()}</Menu.FilterProvider>
    </Show>
  );
}

async function waitForParentFocus(filteredParent: boolean) {
  const owner = filteredParent
    ? screen.getByRole('searchbox', { name: 'Filter actions' })
    : screen.getByTestId('parent-list');
  await waitFor(() => expect(owner).toHaveFocus());
}

async function press(trigger: HTMLElement, pointerType: string) {
  firePointer.down(trigger, { pointerType, timeStamp: 10, width: 10, height: 10, pressure: 0.5 });
  fireEvent.mouseDown(trigger, { detail: 1 });
  await waitSingleFrame();
  flush();
  firePointer.up(trigger, { pointerType, timeStamp: 20 });
  fireEvent.mouseUp(trigger, { detail: 1 });
  fireEvent.click(trigger, { detail: 1 });
}

describe.each([false, true])('submenu pointer focus with filteredParent=%s', (filteredParent) => {
  beforeEach(resetBrowserPointer);

  it.each(['mouse', 'touch', 'pen'])(
    'handles a %s press without hover opening',
    async (pointerType) => {
      render(() => <Test filteredParent={filteredParent} openOnHover={false} />);
      await waitForParentFocus(filteredParent);
      await press(screen.getByRole('menuitem', { name: 'More' }), pointerType);
      const input = await screen.findByRole('searchbox', { name: 'Filter more actions' });
      await waitSingleFrame();
      await waitFor(() => expect(input.matches(':focus')).toBe(pointerType === 'mouse'));
    },
  );

  it('does not focus the input after a touch press with hover opening enabled', async () => {
    render(() => <Test filteredParent={filteredParent} />);
    await waitForParentFocus(filteredParent);
    await press(screen.getByRole('menuitem', { name: 'More' }), 'touch');
    const input = await screen.findByRole('searchbox', { name: 'Filter more actions' });
    await waitSingleFrame();
    expect(input).not.toHaveFocus();
  });

  it.each(['mouse', 'touch', 'pen'])(
    'does not focus a hover-opened input on a %s press',
    async (pointerType) => {
      const user = userEvent.setup();
      render(() => <Test filteredParent={filteredParent} />);
      await waitForParentFocus(filteredParent);
      const trigger = screen.getByRole('menuitem', { name: 'More' });
      await user.hover(trigger);
      const input = await screen.findByRole('searchbox', { name: 'Filter more actions' });
      await waitSingleFrame();
      expect(input).not.toHaveFocus();
      await press(trigger, pointerType);
      await waitSingleFrame();
      expect(input).not.toHaveFocus();
    },
  );

  it('lets keyboard activation enter a hover-opened submenu', async () => {
    const user = userEvent.setup();
    render(() => <Test filteredParent={filteredParent} />);
    await waitForParentFocus(filteredParent);
    const trigger = screen.getByRole('menuitem', { name: 'More' });
    await user.hover(trigger);
    const input = await screen.findByRole('searchbox', { name: 'Filter more actions' });
    await waitSingleFrame();
    expect(input).not.toHaveFocus();
    fireEvent.click(trigger, { detail: 0 });
    await waitFor(() => expect(input).toHaveFocus());
  });
});
