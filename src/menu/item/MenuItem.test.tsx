// Port of packages/react/src/menu/item/MenuItem.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()`; `render={<button />}`
// becomes a render function. Cases gated `skipIf(isJSDOM)` upstream keep the gate and run in a real
// browser (`VITEST_ENV=chromium`). The two Strict Mode dialog cases keep their titles but run
// without a Strict Mode replay (Solid has none); see the comments on each.
//
// Dropped (React-only):
// - perf: does not rerender menu items unnecessarily (React render counts)
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, Errored, onCleanup, onSettled, Show } from 'solid-js';
import { Dynamic } from '@solidjs/web';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { isJSDOM } from '../../base-utils/testUtils';
import { describeConformance } from '../../../test/describeConformance';
import { resetBrowserPointer } from '../../../test/resetBrowserPointer';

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

  it.skipIf(isJSDOM).each([
    { name: 'default', nativeButton: false },
    { name: 'native button', nativeButton: true },
  ])(
    'native press focuses a $name item before mouseup and click without hover focus',
    async ({ nativeButton }) => {
      // Testing Library's `user.click` calls `focus()` itself, so it can't verify browser focus.
      onTestFinished(resetBrowserPointer);
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      let focusedAtMouseUp: Element | null = null;
      let focusedAtClick: Element | null = null;
      render(() => (
        <Menu.Root open highlightItemOnHover={false}>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <input aria-label="Start" />
                <Menu.Item
                  closeOnClick={false}
                  nativeButton={nativeButton}
                  render={nativeButton ? (props) => <button type="button" {...props} /> : undefined}
                  onMouseUp={(event: MouseEvent) => {
                    focusedAtMouseUp = (event.currentTarget as Element).ownerDocument.activeElement;
                  }}
                  onClick={(event: MouseEvent) => {
                    focusedAtClick = (event.currentTarget as Element).ownerDocument.activeElement;
                  }}
                >
                  Item
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const input = screen.getByRole('textbox', { name: 'Start' });
      const item = screen.getByRole('menuitem', { name: 'Item' });
      await browserUserEvent.click(input);
      expect(input).toHaveFocus();

      await browserUserEvent.click(item);

      expect(focusedAtMouseUp).toBe(item);
      expect(focusedAtClick).toBe(item);
    },
  );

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
    function MenuWithDialog(props: { Dialog: (props: { onClose: () => void }) => JSX.Element }) {
      const [dialogOpen, setDialogOpen] = createSignal(false);
      return (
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
            <Dynamic component={props.Dialog} onClose={() => setDialogOpen(false)} />
          </Show>
        </>
      );
    }

    // Solid: there is no Strict Mode, so the dialog mounts once; the case still checks that focus
    // returns to the item when a modal `<dialog>` opened from it closes.
    it.skipIf(isJSDOM)(
      'returns focus to the item when a dialog opened in Strict Mode closes',
      async () => {
        function ModalDialog() {
          let dialog!: HTMLDialogElement;

          onSettled(() => {
            dialog.showModal();
            return () => dialog.close();
          });

          return (
            <dialog ref={dialog}>
              <form method="dialog">
                <button type="submit">Close</button>
              </form>
            </dialog>
          );
        }

        const user = userEvent.setup();
        render(() => <MenuWithDialog Dialog={ModalDialog} />);
        const trigger = screen.getByRole('button', { name: 'Options' });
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
        await waitFor(() => {
          expect(item).toHaveFocus();
        });

        await user.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.queryByRole('menu')).toBe(null);
        });
        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });
      },
    );

    // Solid: there is no Strict Mode replay. Upstream's replay focuses the dialog root (the cleanup
    // returned focus to the item); here the dialog mounts once and its button keeps the mount
    // focus, so the case checks focus return from the single mount.
    it('returns focus to the item when a Strict Mode replay focuses a different dialog element', async () => {
      // Like the Material UI focus trap: `autoFocus` focuses the button on mount, and the cleanup
      // restores focus to the element focused before the dialog.
      function FocusTrapDialog(props: { onClose: () => void }) {
        let root!: HTMLDivElement;
        let button!: HTMLButtonElement;
        let nodeToRestore: HTMLElement | null = null;

        onSettled(() => {
          button.focus();
          if (!root.contains(document.activeElement)) {
            root.focus();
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

      const user = userEvent.setup();
      render(() => <MenuWithDialog Dialog={FocusTrapDialog} />);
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
