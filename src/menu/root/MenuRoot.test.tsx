// Port of packages/react/src/menu/root/MenuRoot.test.tsx
//
// Solid: rewritten against `test-utils`. `act(...)` becomes `flush()`; `user-event` drives the
// pointer and keyboard cases, fake timers the hover delays. Dropped: the browser-only cases
// (`it.skipIf(isJSDOM)`: layout, animations, CSS visibility, real pointer paths; the shared
// `popupConformanceTests`, `popupDismissConformanceTests` and `popupListConformanceTests` suites run
// from `test/`), the React-only cases (layout effects
// closing on mount, StrictMode, render counts, React 17 legacy mode), and the cases that need parts
// not ported yet (`Dialog`/`AlertDialog` nesting). The filtering cases are ported with the filter
// parts (`menu/filter-root`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { DirectionProvider } from '../../direction-provider';
import { REASONS } from '../../internals/reasons';
import type { MenuRoot } from './MenuRoot';
import { popupConformanceTests } from '../../../test/popupConformanceTests';
import type { PopupTestConfig } from '../../../test/popupConformanceTests';
import { popupDismissConformanceTests } from '../../../test/popupDismissConformanceTests';
import { popupListConformanceTests } from '../../../test/popupListConformanceTests';

type TestMenuProps = {
  rootProps?: Partial<MenuRoot.Props>;
  portalProps?: Record<string, any>;
  popupProps?: Record<string, any>;
  popupChildren?: () => JSX.Element;
  triggerProps?: Record<string, any>;
  submenuProps?: Record<string, any>;
  submenuTriggerProps?: Record<string, any>;
  children?: JSX.Element;
};

function TestMenuContents(props: TestMenuProps) {
  return (
    <Menu.Root {...props.rootProps}>
      {props.children}
      <Menu.Portal {...props.portalProps}>
        <Menu.Positioner data-testid="menu-positioner">
          <Menu.Popup data-testid="menu" {...props.popupProps}>
            {props.popupChildren ? (
              props.popupChildren()
            ) : (
              <>
                <Menu.Item data-testid="item-1">Item 1</Menu.Item>
                <Menu.Item data-testid="item-2">Item 2</Menu.Item>
                <Menu.Item data-testid="item-3" disabled>
                  Item 3
                </Menu.Item>
                <Menu.SubmenuRoot {...props.submenuProps}>
                  <Menu.SubmenuTrigger data-testid="submenu-trigger" {...props.submenuTriggerProps}>
                    Item 4
                  </Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup data-testid="submenu">
                        <Menu.Item data-testid="item-4_1">Item 4.1</Menu.Item>
                        <Menu.Item data-testid="item-4_2">Item 4.2</Menu.Item>
                        <Menu.SubmenuRoot {...props.submenuProps}>
                          <Menu.SubmenuTrigger
                            data-testid="nested-submenu-trigger"
                            {...props.submenuTriggerProps}
                          >
                            Item 4.3
                          </Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
                              <Menu.Popup data-testid="nested-submenu">
                                <Menu.Item data-testid="item-4_3_1">Item 4.3.1</Menu.Item>
                                <Menu.Item data-testid="item-4_3_2">Item 4.3.2</Menu.Item>
                              </Menu.Popup>
                            </Menu.Positioner>
                          </Menu.Portal>
                        </Menu.SubmenuRoot>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
                <Menu.Item data-testid="item-5">Item 5</Menu.Item>
              </>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function ContainedTriggerMenu(props: TestMenuProps) {
  return (
    <TestMenuContents {...props}>
      <Menu.Trigger {...props.triggerProps}>Toggle</Menu.Trigger>
    </TestMenuContents>
  );
}

function DetachedTriggerMenu(props: TestMenuProps) {
  const menuHandle = new Menu.Handle();
  return (
    <>
      <TestMenuContents {...props} rootProps={{ ...props.rootProps, handle: menuHandle }} />
      <Menu.Trigger handle={menuHandle} {...props.triggerProps}>
        Toggle
      </Menu.Trigger>
    </>
  );
}

// Port of packages/react/test/pointer.ts (`enterWithMouse`, `moveMouse`).
function enterWithMouse(element: HTMLElement, init?: MouseEventInit) {
  fireEvent.pointerEnter(element, { pointerType: 'mouse', ...init });
  fireEvent.mouseEnter(element, init);
  fireEvent.mouseMove(element, init);
}

function moveMouse(from: HTMLElement, to: HTMLElement) {
  fireEvent.pointerLeave(from, { pointerType: 'mouse', relatedTarget: to });
  fireEvent.mouseLeave(from, { relatedTarget: to });
  fireEvent.pointerEnter(to, { pointerType: 'mouse', relatedTarget: from });
  fireEvent.mouseEnter(to, { relatedTarget: from });
  fireEvent.mouseMove(to);
}

async function settle() {
  for (let i = 0; i < 3; i += 1) {
    await Promise.resolve();
    flush();
  }
}

async function openWithKeyboard(user: ReturnType<typeof userEvent.setup>, key = '[Enter]') {
  screen.getByRole('button', { name: 'Toggle' }).focus();
  flush();
  await user.keyboard(key);
}

describe('<Menu.Root />', () => {
  const popupConfig: PopupTestConfig = {
    createComponent: (props) => (
      <Menu.Root {...props.root}>
        <Menu.Trigger {...props.trigger}>Open menu</Menu.Trigger>
        <Menu.Portal {...props.portal}>
          <Menu.Positioner>
            <Menu.Popup {...props.popup}>
              <Menu.Item>Item</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ),
    render,
    triggerMouseAction: 'click',
    expectedPopupRole: 'menu',
    modal: true,
  };

  popupConformanceTests(popupConfig);

  popupDismissConformanceTests({
    ...popupConfig,
    outsidePressEvent: { mouse: 'sloppy', touch: 'sloppy' },
    ignoresElementsAddedWhileOpen: true,
  });

  beforeEach(() => {
    (globalThis as any).BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('warns that nested menus ignore the modal prop', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const SubmenuRootWithModal = Menu.SubmenuRoot as any;
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <SubmenuRootWithModal defaultOpen modal={false}>
                <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup />
                  </Menu.Positioner>
                </Menu.Portal>
              </SubmenuRootWithModal>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));
    await settle();
    expect(warn).toHaveBeenCalledWith(
      'Base UI: The `modal` prop is not supported on nested menus. It will be ignored.',
    );
    warn.mockRestore();
  });

  describe.for([
    { name: 'contained triggers', Component: ContainedTriggerMenu },
    { name: 'detached triggers', Component: DetachedTriggerMenu },
  ])('when using $name', ({ Component: TestMenu }) => {
    it('sets aria-orientation on a horizontal popup', async () => {
      render(() => <TestMenu rootProps={{ defaultOpen: true, orientation: 'horizontal' }} />);
      await settle();
      expect(screen.getByRole('menu')).toHaveAttribute('aria-orientation', 'horizontal');
    });

    it('does not render aria-orientation on a vertical popup', async () => {
      render(() => <TestMenu rootProps={{ defaultOpen: true }} />);
      await settle();
      // `menu` is implicitly vertical.
      expect(screen.getByRole('menu')).not.toHaveAttribute('aria-orientation');
    });

    describe('keyboard navigation', () => {
      it('changes the highlighted item using the arrow keys', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openWithKeyboard(user);

        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(screen.getByTestId('item-2')).toHaveFocus();
        });

        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(screen.getByTestId('item-3')).toHaveFocus();
        });

        await user.keyboard('{ArrowUp}');
        await waitFor(() => {
          expect(screen.getByTestId('item-2')).toHaveFocus();
        });
      });

      it('closes with a `detail === 0` click event on keyboard item activation', async () => {
        const user = userEvent.setup();
        const openChangeSpy = vi.fn();
        render(() => <TestMenu rootProps={{ onOpenChange: openChangeSpy }} />);

        await openWithKeyboard(user);

        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        await user.keyboard('[Enter]');

        await waitFor(() => {
          expect(openChangeSpy.mock.lastCall?.[0]).toBe(false);
        });

        expect(openChangeSpy.mock.lastCall?.[1].reason).toBe(REASONS.itemPress);
        // Keyboard activation clicks carry `detail === 0`, which MenuRoot classifies
        // as a keyboard (instant) activation.
        expect((openChangeSpy.mock.lastCall?.[1].event as MouseEvent).detail).toBe(0);
      });

      it('changes the highlighted item using the Home and End keys', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openWithKeyboard(user);

        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        await user.keyboard('{End}');
        await waitFor(() => {
          expect(screen.getByTestId('item-5')).toHaveFocus();
        });

        await user.keyboard('{Home}');
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });
      });

      it('includes disabled items during keyboard navigation', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openWithKeyboard(user);

        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });
        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(screen.getByTestId('item-2')).toHaveFocus();
        });
        await user.keyboard('{ArrowDown}');

        await waitFor(() => {
          expect(screen.getByTestId('item-3')).toHaveFocus();
        });
        expect(screen.getByTestId('item-3')).toHaveAttribute('aria-disabled', 'true');
      });

      it('loops focus from the last item to the first by default', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openWithKeyboard(user);
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        await user.keyboard('{End}');
        await waitFor(() => {
          expect(screen.getByTestId('item-5')).toHaveFocus();
        });
        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });
      });

      it('does not loop focus when `loopFocus` is false', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu rootProps={{ loopFocus: false }} />);

        await openWithKeyboard(user);
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        await user.keyboard('{End}');
        await waitFor(() => {
          expect(screen.getByTestId('item-5')).toHaveFocus();
        });
        await user.keyboard('{ArrowDown}');
        await settle();
        expect(screen.getByTestId('item-5')).toHaveFocus();
      });

      it('navigates with the horizontal arrow keys when `orientation` is horizontal', async () => {
        const user = userEvent.setup();
        render(() => (
          <TestMenu
            rootProps={{ orientation: 'horizontal' }}
            popupChildren={() => (
              <>
                <Menu.Item data-testid="item-1">Item 1</Menu.Item>
                <Menu.Item data-testid="item-2">Item 2</Menu.Item>
              </>
            )}
          />
        ));

        await openWithKeyboard(user);
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        await user.keyboard('{ArrowRight}');
        await waitFor(() => {
          expect(screen.getByTestId('item-2')).toHaveFocus();
        });
        await user.keyboard('{ArrowLeft}');
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });
      });

      describe('text navigation', () => {
        it('changes the highlighted item', async () => {
          const user = userEvent.setup();
          render(() => (
            <TestMenu
              rootProps={{ open: true }}
              popupChildren={() => (
                <>
                  <Menu.Item>Aa</Menu.Item>
                  <Menu.Item>Ba</Menu.Item>
                  <Menu.Item>Bb</Menu.Item>
                  <Menu.Item>Ca</Menu.Item>
                  <Menu.Item>Cb</Menu.Item>
                  <Menu.Item>Cd</Menu.Item>
                </>
              )}
            />
          ));
          await settle();

          const items = screen.getAllByRole('menuitem');
          items[0].focus();
          flush();

          await user.keyboard('c');
          await waitFor(() => {
            expect(screen.getByText('Ca')).toHaveFocus();
          });

          expect(screen.getByText('Ca')).toHaveAttribute('tabindex', '0');

          await user.keyboard('d');
          await waitFor(() => {
            expect(screen.getByText('Cd')).toHaveFocus();
          });

          expect(screen.getByText('Cd')).toHaveAttribute('tabindex', '0');
        });

        it('uses the `label` prop for text navigation', async () => {
          const user = userEvent.setup();
          render(() => (
            <TestMenu
              popupChildren={() => (
                <>
                  <Menu.Item>Aa</Menu.Item>
                  <Menu.Item label="Zebra">Ba</Menu.Item>
                </>
              )}
            />
          ));

          await openWithKeyboard(user);
          await waitFor(() => {
            expect(screen.getByText('Aa')).toHaveFocus();
          });

          await user.keyboard('z');
          await waitFor(() => {
            expect(screen.getByText('Ba')).toHaveFocus();
          });
        });

        it('opens a focused submenu trigger with Space when not typing', async () => {
          const user = userEvent.setup();
          render(() => <TestMenu />);

          await openWithKeyboard(user);
          await waitFor(() => {
            expect(screen.getByTestId('item-1')).toHaveFocus();
          });
          await user.keyboard('{End}{ArrowUp}');
          await waitFor(() => {
            expect(screen.getByTestId('submenu-trigger')).toHaveFocus();
          });
          await user.keyboard(' ');
          await waitFor(() => {
            expect(screen.queryByTestId('submenu')).not.toBe(null);
          });
        });
      });
    });

    describe('nested menus', () => {
      it('closes only a hover-opened submenu on Escape while focus stays on its trigger', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu submenuTriggerProps={{ delay: 0 }} />);

        await user.click(screen.getByRole('button', { name: 'Toggle' }));
        const submenuTrigger = await screen.findByTestId('submenu-trigger');
        await user.hover(submenuTrigger);
        await screen.findByTestId('submenu');
        submenuTrigger.focus();
        flush();
        expect(screen.getByTestId('menu')).toBeVisible();

        await user.keyboard('{Escape}');

        await waitFor(() => {
          expect(screen.queryByTestId('submenu')).toBe(null);
        });
        expect(screen.getByTestId('menu')).toBeVisible();
      });

      it('opens submenu on click when openOnHover is false', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu submenuTriggerProps={{ openOnHover: false }} />);

        await user.click(screen.getByRole('button', { name: 'Toggle' }));

        await screen.findByTestId('menu');
        expect(screen.queryByTestId('submenu')).toBe(null);

        await user.click(await screen.findByTestId('submenu-trigger'));

        expect(await screen.findByTestId('item-4_1')).toHaveTextContent('Item 4.1');
      });

      it('opens a submenu with the cross-axis arrow key and closes it with the opposite one', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openWithKeyboard(user);
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });
        await user.keyboard('{End}{ArrowUp}');
        const submenuTrigger = screen.getByTestId('submenu-trigger');
        await waitFor(() => {
          expect(submenuTrigger).toHaveFocus();
        });

        await user.keyboard('{ArrowRight}');
        await waitFor(() => {
          expect(screen.getByTestId('item-4_1')).toHaveFocus();
        });
        expect(submenuTrigger).toHaveAttribute('aria-expanded', 'true');

        await user.keyboard('{ArrowLeft}');
        await waitFor(() => {
          expect(screen.queryByTestId('submenu')).toBe(null);
        });
        await waitFor(() => {
          expect(submenuTrigger).toHaveFocus();
        });
      });

      it('uses the reversed arrow keys for submenus in RTL', async () => {
        const user = userEvent.setup();
        render(() => (
          <DirectionProvider direction="rtl">
            <TestMenu />
          </DirectionProvider>
        ));

        await openWithKeyboard(user);
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });
        await user.keyboard('{End}{ArrowUp}');
        await waitFor(() => {
          expect(screen.getByTestId('submenu-trigger')).toHaveFocus();
        });

        await user.keyboard('{ArrowRight}');
        await settle();
        expect(screen.queryByTestId('submenu')).toBe(null);

        await user.keyboard('{ArrowLeft}');
        await waitFor(() => {
          expect(screen.getByTestId('item-4_1')).toHaveFocus();
        });

        await user.keyboard('{ArrowRight}');
        await waitFor(() => {
          expect(screen.queryByTestId('submenu')).toBe(null);
        });
      });

      it('closes submenus when focus is lost by shift-tabbing from a nested menu', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await user.click(screen.getByRole('button', { name: 'Toggle' }));

        await screen.findByTestId('menu');
        expect(screen.queryByTestId('submenu')).toBe(null);

        const submenuTrigger = await screen.findByTestId('submenu-trigger');
        await user.hover(submenuTrigger);

        await waitFor(() => {
          expect(screen.queryByTestId('submenu')).not.toBe(null);
        });

        const submenuItem = await screen.findByTestId('item-4_1');
        submenuItem.focus();
        flush();

        await waitFor(() => {
          expect(submenuItem).toHaveFocus();
        });

        // Shift+Tab should close the submenu and focus should return to the submenu trigger
        await user.keyboard('{Shift>}{Tab}{/Shift}');

        await waitFor(() => {
          expect(screen.queryByTestId('submenu')).toBe(null);
        });

        expect(submenuTrigger).toHaveFocus();
        expect(screen.getByTestId('menu')).not.toBe(null);
      });

      it('closes the entire tree when clicking outside the deepest submenu', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <TestMenu />
            <button data-testid="outside">Outside</button>
          </div>
        ));

        await user.click(screen.getByRole('button', { name: 'Toggle' }));

        const menu = await screen.findByTestId('menu');
        // The menu focuses itself a frame after opening; keys sent earlier go to the trigger.
        await waitFor(() => {
          expect(menu).toHaveFocus();
        });

        await user.keyboard('[ArrowDown]');
        await user.keyboard('[ArrowDown]');
        await user.keyboard('[ArrowDown]');
        await user.keyboard('[ArrowDown]');

        const submenuTrigger1 = await screen.findByTestId('submenu-trigger');
        await waitFor(() => {
          expect(submenuTrigger1).toHaveFocus();
        });

        await user.keyboard('[ArrowRight]');
        await screen.findByTestId('submenu');
        await waitFor(() => {
          expect(screen.getByTestId('item-4_1')).toHaveFocus();
        });

        await user.keyboard('[ArrowDown]');
        await user.keyboard('[ArrowDown]');

        const submenuTrigger2 = await screen.findByTestId('nested-submenu-trigger');
        await waitFor(() => {
          expect(submenuTrigger2).toHaveFocus();
        });

        await user.keyboard('[ArrowRight]');
        await screen.findByTestId('nested-submenu');

        await user.click(screen.getByTestId('outside'));

        await waitFor(() => {
          expect(screen.queryByTestId('menu')).toBe(null);
        });
        expect(screen.queryByTestId('submenu')).toBe(null);
        expect(screen.queryByTestId('nested-submenu')).toBe(null);
      });

      it('closes the whole tree when a submenu item is clicked', async () => {
        const user = userEvent.setup();
        const onOpenChange = vi.fn();
        render(() => (
          <TestMenu rootProps={{ onOpenChange }} submenuTriggerProps={{ delay: 0 }} />
        ));

        await user.click(screen.getByRole('button', { name: 'Toggle' }));
        await user.hover(await screen.findByTestId('submenu-trigger'));
        await waitFor(() => {
          expect(screen.queryByTestId('submenu')).not.toBe(null);
        });
        // As upstream, click without moving the pointer: JSDOM has no layout for the safe polygon.
        fireEvent.click(screen.getByTestId('item-4_1'));

        await waitFor(() => {
          expect(screen.queryByTestId('menu')).toBe(null);
        });
        expect(screen.queryByTestId('submenu')).toBe(null);
        expect(onOpenChange.mock.lastCall?.[0]).toBe(false);
        expect(onOpenChange.mock.lastCall?.[1].reason).toBe(REASONS.itemPress);
      });
    });

    describe('focus management', () => {
      it('focuses the first item after the menu is opened by keyboard', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openWithKeyboard(user);

        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });
      });

      it('focuses the first item when down arrow key opens the menu', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openWithKeyboard(user, '[ArrowDown]');

        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });
      });

      it('focuses the last item when up arrow key opens the menu', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openWithKeyboard(user, '[ArrowUp]');

        await waitFor(() => {
          expect(screen.getByTestId('item-5')).toHaveFocus();
        });
      });

      it('focuses the trigger after the menu is closed', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <input type="text" />
            <TestMenu />
            <input type="text" />
          </div>
        ));

        const button = screen.getByRole('button', { name: 'Toggle' });
        await user.click(button);

        const menuItem = await screen.findByTestId('item-1');
        await user.click(menuItem);

        await waitFor(() => {
          expect(button).toHaveFocus();
        });
      });

      // Solid-only regression: opening a menu focuses an item a frame later. A focus that may
      // scroll the page must only happen once the positioner has been positioned (it renders
      // hidden with `opacity: 0` until then), or the page jumps to the unpositioned popup.
      it('does not focus a menu item that can scroll the page before the menu is positioned', async () => {
        const user = userEvent.setup();
        const calls: Array<{ options: FocusOptions | undefined; positioned: boolean }> = [];
        const originalFocus = HTMLElement.prototype.focus;
        const focusSpy = vi
          .spyOn(HTMLElement.prototype, 'focus')
          .mockImplementation(function focus(this: HTMLElement, options?: FocusOptions) {
            const role = this.getAttribute('role');
            if (role === 'menuitem' || role === 'menu') {
              const positioner = screen.queryByTestId('menu-positioner');
              calls.push({ options, positioned: positioner?.style.opacity !== '0' });
            }
            return originalFocus.call(this, options);
          });
        render(() => <TestMenu />);

        await openWithKeyboard(user);

        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        expect(calls.length).toBeGreaterThan(0);
        for (const call of calls) {
          if (!call.options?.preventScroll) {
            expect(call.positioned).toBe(true);
          }
        }
        focusSpy.mockRestore();
      });
    });

    describe('focus guards', () => {
      it('closes the menu and moves focus to the next element when tabbing forward from the open menu', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <input />
            <TestMenu rootProps={{ modal: false }} />
            <input data-testid="after" />
          </div>
        ));

        await user.click(screen.getByRole('button', { name: 'Toggle' }));

        await screen.findByTestId('menu');

        const menuItem = screen.getByTestId('item-1');
        menuItem.focus();
        flush();

        await user.tab();

        await waitFor(() => {
          expect(screen.getByTestId('after')).toHaveFocus();
        });
        await waitFor(() => {
          expect(screen.queryByTestId('menu')).toBe(null);
        });
      });

      it('closes the menu and moves focus to the trigger when shift-tabbing from the open menu', async () => {
        const user = userEvent.setup();
        render(() => (
          <div>
            <button data-testid="before">Before</button>
            <TestMenu />
          </div>
        ));

        const trigger = screen.getByRole('button', { name: 'Toggle' });
        await openWithKeyboard(user);
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        await user.keyboard('{Shift>}{Tab}{/Shift}');

        await waitFor(() => {
          expect(screen.queryByTestId('menu')).toBe(null);
        });
        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });
      });
    });

    describe('prop: closeParentOnEsc', () => {
      async function openSubmenuWithKeyboard(user: ReturnType<typeof userEvent.setup>) {
        await openWithKeyboard(user, '[ArrowDown]');
        await waitFor(() => {
          expect(screen.getByTestId('item-1')).toHaveFocus();
        });

        await user.keyboard('[ArrowDown]');
        await waitFor(() => {
          expect(screen.getByTestId('item-2')).toHaveFocus();
        });

        await user.keyboard('[ArrowDown]');
        await waitFor(() => {
          expect(screen.getByTestId('item-3')).toHaveFocus();
        });

        await user.keyboard('[ArrowDown]');
        await waitFor(() => {
          expect(screen.getByTestId('submenu-trigger')).toHaveFocus();
        });

        await user.keyboard('[ArrowRight]');
        await waitFor(() => {
          expect(screen.getByTestId('item-4_1')).toHaveFocus();
        });
      }

      it('does not close the parent menu when the Escape key is pressed by default', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu />);

        await openSubmenuWithKeyboard(user);

        await user.keyboard('[Escape]');

        await waitFor(() => {
          expect(screen.queryByTestId('submenu')).toBe(null);
        });
        expect(screen.getByTestId('menu')).not.toBe(null);
      });

      it('closes the parent menu when the Escape key is pressed if `closeParentOnEsc=true`', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu submenuProps={{ closeParentOnEsc: true }} />);

        await openSubmenuWithKeyboard(user);

        await user.keyboard('[Escape]');

        await waitFor(() => {
          expect(screen.queryByTestId('menu')).toBe(null);
        });
      });
    });

    describe('prop: modal', () => {
      it('should render an internal backdrop when `true`', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu rootProps={{ modal: true }} />);

        await user.click(screen.getByRole('button', { name: 'Toggle' }));
        await screen.findByTestId('menu');

        const positioner = screen.getByTestId('menu-positioner');
        expect(positioner.previousElementSibling).toHaveAttribute('role', 'presentation');
      });

      it('should not render an internal backdrop when `false`', async () => {
        const user = userEvent.setup();
        render(() => <TestMenu rootProps={{ modal: false }} />);

        await user.click(screen.getByRole('button', { name: 'Toggle' }));
        await screen.findByTestId('menu');

        const positioner = screen.getByTestId('menu-positioner');
        expect(positioner.previousElementSibling).toBe(null);
      });
    });

    describe('prop: actionsRef', () => {
      it('closes the menu when the `close` method is called', async () => {
        const actionsRef = { current: null as MenuRoot.Actions | null };
        const onOpenChange = vi.fn();
        render(() => <TestMenu rootProps={{ defaultOpen: true, actionsRef, onOpenChange }} />);
        await settle();
        expect(screen.queryByTestId('menu')).not.toBe(null);

        actionsRef.current!.close();
        await settle();

        await waitFor(() => {
          expect(screen.queryByTestId('menu')).toBe(null);
        });
        expect(onOpenChange.mock.lastCall?.[1].reason).toBe(REASONS.imperativeAction);
      });
    });
  });

  describe('prop: openOnHover', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('opens when the trigger is hovered and closes when it is no longer hovered', async () => {
      render(() => <ContainedTriggerMenu triggerProps={{ openOnHover: true, delay: 0 }} />);

      const trigger = screen.getByRole('button', { name: 'Toggle' });
      trigger.focus();
      flush();

      enterWithMouse(trigger);

      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBe(null);
      });

      moveMouse(trigger, document.body);

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });
    });

    it('does not focus the trigger when it closes because the pointer left', async () => {
      render(() => <ContainedTriggerMenu triggerProps={{ openOnHover: true, delay: 0 }} />);
      const trigger = screen.getByRole('button', { name: 'Toggle' });

      enterWithMouse(trigger);
      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBe(null);
      });
      expect(trigger).not.toHaveFocus();

      moveMouse(trigger, document.body);
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });

      expect(trigger).not.toHaveFocus();
    });

    it('cancels a pending hover open when the `close` action is called', async () => {
      vi.useFakeTimers();
      const handleOpenChange = vi.fn();
      const actionsRef = { current: null as MenuRoot.Actions | null };
      render(() => (
        <ContainedTriggerMenu
          rootProps={{ actionsRef, onOpenChange: handleOpenChange }}
          triggerProps={{ openOnHover: true, delay: 100 }}
        />
      ));

      enterWithMouse(screen.getByRole('button', { name: 'Toggle' }));
      actionsRef.current!.close();
      vi.advanceTimersByTime(200);
      await settle();

      expect(handleOpenChange).not.toHaveBeenCalled();
      expect(screen.queryByRole('menu')).toBe(null);
    });

    it('opens the submenu on hover with zero delay', async () => {
      const user = userEvent.setup();
      render(() => <ContainedTriggerMenu submenuTriggerProps={{ delay: 0 }} />);

      await user.click(screen.getByRole('button', { name: 'Toggle' }));
      await screen.findByTestId('menu');

      await user.hover(screen.getByTestId('submenu-trigger'));
      expect(await screen.findByTestId('submenu')).not.toBe(null);
    });

    it('closes the submenu when a sibling item of the parent menu is hovered', async () => {
      const user = userEvent.setup();
      render(() => <ContainedTriggerMenu submenuTriggerProps={{ delay: 0 }} />);

      await user.click(screen.getByRole('button', { name: 'Toggle' }));
      await screen.findByTestId('menu');

      await user.hover(screen.getByTestId('submenu-trigger'));
      await screen.findByTestId('submenu');

      await user.hover(screen.getByTestId('item-1'));
      await waitFor(() => {
        expect(screen.queryByTestId('submenu')).toBe(null);
      });
      expect(screen.queryByTestId('menu')).not.toBe(null);
    });
  });

  describe('prop: closeDelay', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('should close after delay', async () => {
      vi.useFakeTimers();
      render(() => (
        <ContainedTriggerMenu triggerProps={{ openOnHover: true, delay: 0, closeDelay: 100 }} />
      ));

      const anchor = screen.getByRole('button');

      fireEvent.mouseEnter(anchor);
      fireEvent.mouseMove(anchor);

      await settle();

      expect(screen.getByText('Item 1')).not.toBe(null);

      fireEvent.mouseLeave(anchor);

      vi.advanceTimersByTime(50);
      await settle();

      expect(screen.getByText('Item 1')).not.toBe(null);

      vi.advanceTimersByTime(50);
      await settle();

      expect(screen.queryByText('Item 1')).toBe(null);
    });
  });

  describe('prop: highlightItemOnHover', () => {
    it('highlights an item on mouse move by default', async () => {
      render(() => <ContainedTriggerMenu rootProps={{ open: true }} />);
      await settle();

      const item = screen.getByTestId('item-2');
      fireEvent.mouseMove(item);
      await settle();

      await waitFor(() => {
        expect(item).toHaveAttribute('data-highlighted');
      });
    });

    it('does not highlight items from mouse movement when disabled', async () => {
      render(() => <ContainedTriggerMenu rootProps={{ open: true, highlightItemOnHover: false }} />);
      await settle();

      const item = screen.getByTestId('item-2');
      fireEvent.mouseMove(item);
      await settle();

      expect(item).not.toHaveAttribute('data-highlighted');
    });

    it('does not highlight submenu triggers from mouse enter when disabled', async () => {
      render(() => <ContainedTriggerMenu rootProps={{ open: true, highlightItemOnHover: false }} />);
      await settle();

      const submenuTrigger = screen.getByTestId('submenu-trigger');
      fireEvent.mouseEnter(submenuTrigger);
      fireEvent.mouseMove(submenuTrigger);
      await settle();

      expect(submenuTrigger).not.toHaveAttribute('data-highlighted');
    });
  });

  describe('prop: disabled', () => {
    it('marks items as disabled when controlled open', async () => {
      render(() => <ContainedTriggerMenu rootProps={{ open: true, disabled: true }} />);
      await settle();

      expect(screen.getByTestId('item-1')).toHaveAttribute('data-disabled');
      expect(screen.getByTestId('item-1')).toHaveAttribute('aria-disabled', 'true');
    });

    it('disables submenu triggers when controlled open', async () => {
      render(() => <ContainedTriggerMenu rootProps={{ open: true, disabled: true }} />);
      await settle();

      const submenuTrigger = screen.getByTestId('submenu-trigger');
      expect(submenuTrigger).toHaveAttribute('data-disabled');
      fireEvent.click(submenuTrigger);
      await settle();
      expect(screen.queryByTestId('submenu')).toBe(null);
    });

    it('does not open the menu from the trigger', async () => {
      const user = userEvent.setup();
      render(() => <ContainedTriggerMenu rootProps={{ disabled: true }} />);
      await user.click(screen.getByRole('button', { name: 'Toggle' }));
      await settle();
      expect(screen.queryByTestId('menu')).toBe(null);
    });
  });

  describe('controlled open', () => {
    it('opens and closes with the `open` prop', async () => {
      const [open, setOpen] = createSignal(false);
      render(() => (
        <ContainedTriggerMenu
          rootProps={{
            get open() {
              return open();
            },
          }}
        />
      ));
      expect(screen.queryByTestId('menu')).toBe(null);

      setOpen(true);
      await settle();
      expect(screen.queryByTestId('menu')).not.toBe(null);

      setOpen(false);
      await settle();
      await waitFor(() => {
        expect(screen.queryByTestId('menu')).toBe(null);
      });
    });

    it('requests a change through `onOpenChange` without changing the open state itself', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      render(() => <ContainedTriggerMenu rootProps={{ open: false, onOpenChange }} />);

      await user.click(screen.getByRole('button', { name: 'Toggle' }));
      // A mouse press opens a frame later, once the trigger has focus.
      await waitFor(() => {
        expect(onOpenChange).toHaveBeenCalledTimes(1);
      });
      expect(onOpenChange.mock.calls[0][0]).toBe(true);
      expect(onOpenChange.mock.calls[0][1].reason).toBe(REASONS.triggerPress);
      expect(screen.queryByTestId('menu')).toBe(null);
    });
  });

  describe('prop: onItemHighlighted', () => {
    it('passes the keydown event for keyboard highlights', async () => {
      const user = userEvent.setup();
      const onItemHighlighted = vi.fn();
      render(() => <ContainedTriggerMenu rootProps={{ onItemHighlighted }} />);

      await openWithKeyboard(user, '[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByTestId('item-1')).toHaveFocus();
      });
      onItemHighlighted.mockClear();

      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(onItemHighlighted).toHaveBeenCalled();
      });
      const [item, details] = onItemHighlighted.mock.lastCall!;
      expect(item).toBe(screen.getByTestId('item-2'));
      expect(details.reason).toBe(REASONS.keyboard);
      expect(details.label).toBe('Item 2');
      expect((details.event as KeyboardEvent).type).toBe('keydown');
    });

    it('reports pointer highlights', async () => {
      const onItemHighlighted = vi.fn();
      render(() => <ContainedTriggerMenu rootProps={{ open: true, onItemHighlighted }} />);
      await settle();

      fireEvent.mouseMove(screen.getByTestId('item-2'));
      await settle();

      await waitFor(() => {
        expect(onItemHighlighted.mock.lastCall?.[0]).toBe(screen.getByTestId('item-2'));
      });
      expect(onItemHighlighted.mock.lastCall?.[1].reason).toBe(REASONS.pointer);
    });
  });

  // `popupListConformanceTests` runs from `test/` (see its header).
  popupListConformanceTests({
    createComponent: (props) => (
      <Menu.Root {...props.root}>
        <Menu.Trigger data-testid="trigger">Open menu</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup data-testid="popup">
              <Menu.List data-testid="scroller" style={props.scrollerStyle}>
                <For each={props.items}>
                  {(item) => (
                    <Menu.Item
                      disabled={props.disabledItems.includes(item)}
                      style={props.itemStyle}
                      onClick={props.onItemClick}
                    >
                      <span>{item}</span>
                    </Menu.Item>
                  )}
                </For>
              </Menu.List>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ),
    itemRole: 'menuitem',
    listEnd: 'wrap',
  });
});
