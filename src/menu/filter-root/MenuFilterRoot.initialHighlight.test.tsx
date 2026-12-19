// Port of packages/react/src/menu/filter-root/MenuFilterRoot.initialHighlight.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()` and `waitSingleFrame`
// awaits one animation frame. The two `skipIf(isJSDOM)` cases run here with synthetic pointer
// sequences; the screen reader press turns off the platform's jsdom flag for its duration, since
// `isVirtualPointerEvent` short-circuits under jsdom. Nothing dropped.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { firePointer } from '../../../test/pointer';
import { platform } from '../../base-utils/platform';
import { Menu } from '..';

// A mutable copy of `env`, so a case can turn the jsdom flag off.
vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );
  return { platform: { ...actual.platform, env: { ...actual.platform.env } } };
});

function waitSingleFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function Test(props: { openOnHover?: boolean; onInputFocus?: () => void }) {
  return (
    <Menu.FilterProvider>
      <Menu.Root>
        <Menu.Trigger openOnHover={props.openOnHover} delay={0}>
          Actions
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Input aria-label="Filter actions" onFocus={() => props.onInputFocus?.()} />
              <Menu.Empty>No actions found.</Menu.Empty>
              <Menu.List>
                <Menu.Item disabled>Unavailable</Menu.Item>
                <Menu.Item>Rename</Menu.Item>
                <Menu.Item>Delete</Menu.Item>
              </Menu.List>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </Menu.FilterProvider>
  );
}

describe('filterable menu initial highlight', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('highlights the first enabled action and keeps the input in the arrow loop', async () => {
    const user = userEvent.setup();
    render(() => <Test />);
    const trigger = screen.getByRole('button', { name: 'Actions' });
    trigger.focus();
    flush();
    await user.keyboard('[Enter]');

    const input = screen.getByRole('searchbox', { name: 'Filter actions' });
    const rename = screen.getByRole('menuitem', { name: 'Rename' });
    const deleteItem = screen.getByRole('menuitem', { name: 'Delete' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveAttribute('aria-activedescendant', rename.id);

    await user.keyboard('[ArrowDown]');
    expect(input).toHaveAttribute('aria-activedescendant', deleteItem.id);
    await user.keyboard('[ArrowDown]');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(input).toHaveAttribute('data-highlighted');

    await user.keyboard('[ArrowUp]');
    expect(input).toHaveAttribute('aria-activedescendant', deleteItem.id);
    await user.keyboard('[ArrowUp][ArrowUp][ArrowUp]');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(input).toHaveFocus();
  });

  it.each([
    { key: 'ArrowDown', position: 'first', name: 'Rename' },
    { key: 'ArrowUp', position: 'last', name: 'Delete' },
  ])('highlights the $position enabled action when $key opens the menu', async ({ key, name }) => {
    const user = userEvent.setup();
    render(() => <Test />);
    const trigger = screen.getByRole('button', { name: 'Actions' });
    trigger.focus();
    flush();
    await user.keyboard(`[${key}]`);

    const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
    const item = screen.getByRole('menuitem', { name });
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveAttribute('aria-activedescendant', item.id);
  });

  it('clears the initial highlight when typing and permits an empty result', async () => {
    const user = userEvent.setup();
    render(() => <Test />);
    screen.getByRole('button', { name: 'Actions' }).focus();
    flush();
    await user.keyboard('[Enter]');
    const input = screen.getByRole('searchbox', { name: 'Filter actions' });
    await waitFor(() => expect(input).toHaveFocus());

    await user.keyboard('Del');
    expect(input).toHaveValue('Del');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);

    await user.keyboard('[ArrowDown]');
    expect(input).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('menuitem', { name: 'Delete' }).id,
    );

    await user.keyboard('x');
    expect(input).toHaveValue('Delx');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(await screen.findByText('No actions found.')).toBeVisible();
    expect(input).toHaveFocus();
  });

  // iOS VoiceOver presses with a touch whose contact is under a pixel and carries no pressure.
  function pressLikeIOSVoiceOver(element: HTMLElement) {
    const init = { pointerType: 'touch', width: 0.333, height: 0.333, pressure: 0 };
    firePointer.down(element, { ...init, timeStamp: 10 });
    fireEvent.mouseDown(element, { detail: 1 });
    firePointer.up(element, { ...init, timeStamp: 20 });
    fireEvent.mouseUp(element, { detail: 1 });
    fireEvent.click(element, { detail: 1 });
  }

  it('focuses a submenu input when a screen reader press opens the submenu', async ({
    onTestFinished,
  }) => {
    (platform.env as { jsdom: boolean }).jsdom = false;
    onTestFinished(() => {
      (platform.env as { jsdom: boolean }).jsdom = true;
    });
    render(() => (
      <Menu.Root defaultOpen>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.FilterProvider>
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger openOnHover={false}>Move to</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup>
                        <Menu.Input aria-label="Filter destinations" />
                        <Menu.List>
                          <Menu.Item>Documents</Menu.Item>
                        </Menu.List>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.FilterProvider>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    pressLikeIOSVoiceOver(screen.getByRole('menuitem', { name: 'Move to' }));

    const input = await screen.findByRole('searchbox', { name: 'Filter destinations' });
    await waitFor(() => expect(input).toHaveFocus());
  });

  it('does not focus the input when an item is tapped after a touch open', async () => {
    const onInputFocus = vi.fn();
    render(() => <Test onInputFocus={onInputFocus} />);
    const trigger = screen.getByRole('button', { name: 'Actions' });
    const touch = { pointerType: 'touch' };
    firePointer.down(trigger, { ...touch, timeStamp: 10 });
    fireEvent.mouseDown(trigger, { detail: 1 });
    firePointer.up(trigger, { ...touch, timeStamp: 20 });
    fireEvent.mouseUp(trigger, { detail: 1 });
    fireEvent.click(trigger, { detail: 1 });

    const item = await screen.findByRole('menuitem', { name: 'Rename' });
    await waitSingleFrame();
    flush();

    // A tap fires compatibility mouse events, including a `mousemove`, before its `mousedown`.
    firePointer.down(item, { ...touch, timeStamp: 30 });
    firePointer.up(item, { ...touch, timeStamp: 40 });
    fireEvent.mouseOver(item);
    fireEvent.mouseMove(item);
    await waitSingleFrame();
    flush();

    expect(screen.getByRole('searchbox', { name: 'Filter actions' })).not.toHaveFocus();
    expect(onInputFocus).not.toHaveBeenCalled();
  });

  it('does not focus the input when opened on hover', async () => {
    const onInputFocus = vi.fn();
    const user = userEvent.setup();
    render(() => <Test openOnHover onInputFocus={onInputFocus} />);

    await user.hover(screen.getByRole('button', { name: 'Actions' }));

    const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
    await waitSingleFrame();
    flush();
    expect(input).not.toHaveFocus();
    expect(onInputFocus).not.toHaveBeenCalled();
  });

  it('highlights the first action again when reopening', async () => {
    const user = userEvent.setup();
    render(() => <Test />);
    const trigger = screen.getByRole('button', { name: 'Actions' });
    trigger.focus();
    flush();
    await user.keyboard('[Enter]');
    const input = screen.getByRole('searchbox', { name: 'Filter actions' });
    await waitFor(() => expect(input).toHaveFocus());
    await user.keyboard('[ArrowDown][Escape]');
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.keyboard('[Enter]');

    const reopenedInput = screen.getByRole('searchbox', { name: 'Filter actions' });
    await waitFor(() => expect(reopenedInput).toHaveFocus());
    expect(reopenedInput).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('menuitem', { name: 'Rename' }).id,
    );
  });
});
