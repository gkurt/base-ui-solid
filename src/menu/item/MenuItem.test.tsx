// Port of packages/react/src/menu/item/MenuItem.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()`. Dropped: the browser-only
// cases (`it.skipIf(isJSDOM)`: native press focus, the modal `<dialog>` focus return), and the
// React-only cases (render counts, the Strict Mode effect replay of a focus-trap dialog).
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, Errored, onCleanup, onSettled, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.Item />', () => {
  describeConformance((props) => <Menu.Item {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    button: true,
    render: (node) => {
      return render(() => <Menu.Root open>{node()}</Menu.Root>);
    },
  }));

  // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
  // `Menu.Item` renders `MenuItemPlain` from JSX, so without a boundary the error escapes that
  // inner component's computation as an uncaught exception as well as failing `render`.
  it('throws when rendered outside Menu.Root', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">
              {String(typeof error === 'function' ? error() : error)}
            </span>
          )}
        >
          <Menu.Item />
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'MenuRootContext is missing. Menu parts must be placed within <Menu.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('calls the onClick handler when clicked', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Item onClick={onClick} id="item">
                Item
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const item = screen.getByRole('menuitem');
    await user.click(item);

    expect(onClick.mock.calls.length).toBe(1);
  });

  it.each([{ press: 'mouse' }, { press: 'Enter' }])(
    'preserves focus moved by onClick after $press activation',
    async ({ press }) => {
      const user = userEvent.setup();
      render(() => (
        <>
          <Menu.Root>
            <Menu.Trigger>Open</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup finalFocus={false}>
                  <Menu.Item onClick={() => screen.getByRole('textbox').focus()}>
                    Focus editor
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
          <textarea aria-label="Editor" />
        </>
      ));

      await user.click(screen.getByRole('button', { name: 'Open' }));
      const item = await screen.findByRole('menuitem');
      expect(screen.getByRole('textbox')).not.toHaveFocus();

      if (press === 'Enter') {
        item.focus();
        flush();
        await user.keyboard('{Enter}');
      } else {
        await user.click(item);
      }

      await waitFor(() => {
        expect(screen.queryByRole('menuitem')).toBe(null);
      });
      expect(screen.getByRole('textbox')).toHaveFocus();
    },
  );

  it('does not close the menu when onClick prevents Base UI handler', async () => {
    const onClick = vi.fn((event) => event.preventBaseUIHandler());
    const user = userEvent.setup();
    render(() => (
      <Menu.Root>
        <Menu.Trigger>Open</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Item onClick={onClick}>Item</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);

    const item = await screen.findByRole('menuitem');
    await user.click(item);
    flush();

    expect(onClick.mock.calls.length).toBe(1);
    expect(screen.queryByRole('menu')).not.toBe(null);
  });

  it('allows onMouseDown to call preventBaseUIHandler', () => {
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Item onMouseDown={(event: any) => event.preventBaseUIHandler()}>
                Item
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const item = screen.getByRole('menuitem');

    expect(() => fireEvent.mouseDown(item)).not.toThrow();
  });

  describe('prop: closeOnClick', () => {
    // Solid: upstream replays the dialog's effects in Strict Mode, which focuses the dialog root;
    // without the replay the autofocused button keeps focus.
    it('returns focus to the item when a focus-trap dialog opened from it closes', async () => {
      // Like the Material UI focus trap: the button is focused on mount, and the cleanup restores
      // focus to the element focused before the dialog.
      function FocusTrapDialog(props: { onClose: () => void }) {
        let root!: HTMLDivElement;
        let button!: HTMLButtonElement;
        let nodeToRestore: HTMLElement | null = null;

        onSettled(() => {
          if (!root.contains(document.activeElement)) {
            button.focus();
          }
        });
        onCleanup(() => {
          nodeToRestore?.focus();
          nodeToRestore = null;
        });

        return (
          <div
            ref={root}
            role="dialog"
            tabindex={-1}
            onFocusIn={(event: FocusEvent) => {
              nodeToRestore ??= event.relatedTarget as HTMLElement | null;
            }}
          >
            <button ref={button} type="button" onClick={() => props.onClose()}>
              Close
            </button>
          </div>
        );
      }

      const [dialogOpen, setDialogOpen] = createSignal(false);
      const user = userEvent.setup();
      render(() => (
        <>
          <Menu.Root>
            <Menu.Trigger>Options</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Item closeOnClick={false} onClick={() => setDialogOpen(true)}>
                    Properties
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
          <Show when={dialogOpen()}>
            <FocusTrapDialog onClose={() => setDialogOpen(false)} />
          </Show>
        </>
      ));

      await user.tab();
      await user.keyboard('{ArrowDown}');
      const item = await screen.findByRole('menuitem');
      await waitFor(() => {
        expect(item).toHaveFocus();
      });

      await user.keyboard('{Enter}');
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
      });
      expect(item).toBeInTheDocument();

      await user.keyboard('{Enter}');
      flush();
      expect(screen.queryByRole('dialog')).toBe(null);
      await waitFor(() => {
        expect(item).toHaveFocus();
      });
    });

    it('closes the menu when the item is clicked by default', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>Item</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      await user.click(trigger);

      const item = await screen.findByRole('menuitem');
      await user.click(item);

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });
    });

    it('when `closeOnClick=false` does not close the menu when the item is clicked', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item closeOnClick={false}>Item</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      await user.click(trigger);

      const item = await screen.findByRole('menuitem');
      await user.click(item);
      flush();

      expect(screen.queryByRole('menu')).not.toBe(null);
    });
  });

  describe('disabled state', () => {
    it('can be focused but not interacted with when disabled', () => {
      const handleClick = vi.fn();
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();

      render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item
                  disabled
                  onClick={handleClick}
                  onKeyDown={handleKeyDown}
                  onKeyUp={handleKeyUp}
                >
                  Item
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const item = screen.getByRole('menuitem');
      item.focus();
      flush();
      expect(item).toHaveFocus();

      fireEvent.keyDown(item, { key: 'Enter' });
      expect(handleKeyDown.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);

      fireEvent.keyUp(item, { key: 'Space' });
      expect(handleKeyUp.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);

      fireEvent.click(item);
      expect(handleKeyDown.mock.calls.length).toBe(0);
      expect(handleKeyUp.mock.calls.length).toBe(0);
      expect(handleClick.mock.calls.length).toBe(0);
    });

    it('skips a natively disabled item during keyboard navigation', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>1</Menu.Item>
                <Menu.Item
                  nativeButton
                  render={(props: Record<string, any>) => (
                    <button type="button" {...props} disabled />
                  )}
                >
                  2
                </Menu.Item>
                <Menu.Item>3</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const [firstItem, , lastItem] = screen.getAllByRole('menuitem');
      firstItem.focus();
      flush();

      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(lastItem).toHaveFocus();
      });

      await user.keyboard('{ArrowUp}');
      await waitFor(() => {
        expect(firstItem).toHaveFocus();
      });
    });
  });
});
