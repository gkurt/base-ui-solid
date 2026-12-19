// Port of packages/react/test/dialogPopupKeyTests.tsx
//
// Solid deviations:
// - No `render` argument: the cases render with `test-utils`' synchronous `render(() => ...)`;
//   `user` is a `userEvent.setup()` followed by `flush()`, and `act(fn)` becomes `fn(); flush()`.
// - `React.Fragment` as the wrapper becomes a pass-through component.
// - `<Toolbar.Button render={<Trigger />}>` becomes a `render` function that renders the Trigger
//   with the button's props.
// - `React.createRef()` becomes a `{ current }` object filled from a ref callback.
// - 'keeps the parent submenu open when ArrowLeft is pressed in the popup' waits for the mount-time
//   initial focus before focusing the editor, as upstream's async `render` does. Otherwise
//   Drawer's initial focus (its popup) lands after the editor was focused.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import type { JSX } from '@solidjs/web';
import { flush, render, screen } from './utils';
import type { Dialog } from '../src/dialog';
import type { Drawer } from '../src/drawer';
import { Menu } from '../src/menu';
import { Toolbar } from '../src/toolbar';

export function dialogPopupKeyTests(parts: typeof Dialog | typeof Drawer) {
  // The namespaces share these parts' props; the casts keep the JSX below generic over both.
  const Root = parts.Root as typeof Dialog.Root;
  const Portal = parts.Portal as typeof Dialog.Portal;
  const Viewport = parts.Viewport as typeof Dialog.Viewport;
  const Popup = parts.Popup as typeof Dialog.Popup;
  const Trigger = parts.Trigger as typeof Dialog.Trigger;

  const userEventUser = userEvent.setup();
  const user = {
    async click(element: Element) {
      await userEventUser.click(element);
      flush();
    },
    async keyboard(keys: string) {
      await userEventUser.keyboard(keys);
      flush();
    },
  };

  async function flushMicrotasks() {
    await Promise.resolve();
    await Promise.resolve();
    flush();
  }

  async function waitMountFocus() {
    await flushMicrotasks();
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
    flush();
  }

  describe('composite key propagation', () => {
    let receivedKeys: string[];
    function recordKey(event: KeyboardEvent) {
      receivedKeys.push(event.key);
    }
    beforeEach(() => {
      receivedKeys = [];
      document.addEventListener('keydown', recordKey);
    });
    afterEach(() => {
      document.removeEventListener('keydown', recordKey);
    });

    function Editor(props: Pick<Dialog.Portal.Props, 'container'>) {
      return (
        <Portal container={props.container}>
          <Viewport>
            <Popup>
              <textarea aria-label="Editor" />
            </Popup>
          </Viewport>
        </Portal>
      );
    }

    function Fragment(props: { children?: JSX.Element }) {
      return <>{props.children}</>;
    }

    it.each([
      { name: 'standalone', Wrapper: Fragment },
      { name: 'under a Menu.Root with no open menu', Wrapper: Menu.Root },
    ])('lets document listeners receive navigation keys when $name', async ({ Wrapper }) => {
      render(() => (
        <Wrapper>
          <Root open>
            <Editor />
          </Root>
        </Wrapper>
      ));
      const editor = screen.getByRole('textbox', { name: 'Editor' });
      await user.click(editor);
      expect(editor).toHaveFocus();

      await user.keyboard('[ArrowUp][ArrowDown][ArrowLeft][ArrowRight][Home][End]');
      expect(receivedKeys).toEqual([
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Home',
        'End',
      ]);
    });

    it.each([
      { name: 'outside', inside: false, expectedKeys: ['ArrowRight', 'a'] },
      { name: 'inside', inside: true, expectedKeys: ['a'] },
    ])('keeps focus in a popup portaled $name the toolbar', async ({ inside, expectedKeys }) => {
      const container: { current: HTMLDivElement | null } = { current: null };
      render(() => (
        <Toolbar.Root>
          <Toolbar.Button>First</Toolbar.Button>
          <Root modal={false}>
            <Toolbar.Button render={(props) => <Trigger {...(props as any)} />}>
              Open
            </Toolbar.Button>
            <Editor container={inside ? container : undefined} />
          </Root>
          <Toolbar.Button>Last</Toolbar.Button>
          <div
            ref={(element) => {
              container.current = element;
            }}
          />
        </Toolbar.Root>
      ));
      await user.click(screen.getByRole('button', { name: 'Open' }));
      const editor = screen.getByRole('textbox', { name: 'Editor' });
      await user.click(editor);
      expect(editor).toHaveFocus();
      expect(screen.getByRole('toolbar').contains(editor)).toBe(inside);

      await user.keyboard('[ArrowRight]a');
      await flushMicrotasks();
      expect(editor).toHaveFocus();
      expect(receivedKeys).toEqual(expectedKeys);
    });

    it('keeps the parent submenu open when ArrowLeft is pressed in the popup', async () => {
      render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.SubmenuRoot defaultOpen>
                  <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup>
                        <Menu.Item>Item</Menu.Item>
                        <Root open modal={false}>
                          <Editor />
                        </Root>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
      // Solid: upstream's `render` is async and lets the mount-time initial focus (a microtask, then
      // a frame) run before the test focuses the editor.
      await waitMountFocus();
      const submenuTrigger = screen.getByRole('menuitem', { name: 'More' });
      const editor = screen.getByRole('textbox', { name: 'Editor' });
      editor.focus();
      flush();
      expect(editor).toHaveFocus();
      expect(submenuTrigger).toHaveAttribute('aria-expanded', 'true');

      await user.keyboard('[ArrowLeft]');
      await flushMicrotasks();
      expect(submenuTrigger).toHaveAttribute('aria-expanded', 'true');
      expect(editor).toHaveFocus();
    });
  });
}
