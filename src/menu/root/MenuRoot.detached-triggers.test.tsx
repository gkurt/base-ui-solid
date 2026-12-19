// Port of packages/react/src/menu/root/MenuRoot.detached-triggers.test.tsx
// `detachedTriggersConformanceTests` runs from test/detachedTriggersConformanceTests.tsx (see its
// header for the Solid deviations).
//
// Solid: `setProps` becomes signals, `act(fn)` becomes `fn(); flush()`, `{cond && <X />}` becomes
// `<Show>`. Payload render functions read `state.payload` where it renders. The `nested menus`
// cases are `skipIf(isJSDOM)` upstream only for real focus timing; they run here.
//
// Dropped:
// - The `multiple detached triggers` hover cases with real CSS transitions (`trigger-change`
//   instant while ending): browser-only (`skipIf(isJSDOM)`, need `getAnimations()` and layout).
// - The `StoreInspector` part of `controlled open and triggerId fed from the change details`:
//   `StoreInspector` is a React dev tool that is not ported. The open/close flow is kept.
// - `selects nested items with click, drag, release`: relies on real pointer timing between the
//   press and the release over a submenu item (`ignoreActWarnings` + `wait(200)` in a browser).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { Popover } from '../../popover';
import { usePopoverRootContext } from '../../popover/root/PopoverRootContext';
import { useMenuRootContext } from './MenuRootContext';
import type { MenuStore } from '../store/MenuStore';
import { detachedTriggersConformanceTests } from '../../../test/detachedTriggersConformanceTests';

type MenuHandle = ReturnType<typeof Menu.createHandle>;

describe('<MenuRoot />', () => {
  const user = userEvent.setup();
  async function click(element: Element) {
    await user.click(element);
    flush();
  }
  async function keyboard(keys: string) {
    await user.keyboard(keys);
    flush();
  }
  function act(fn: () => void) {
    fn();
    flush();
  }

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('nested menus', () => {
    describe.each([{ mode: 'contained' as const }, { mode: 'detached' as const }])(
      'with $mode triggers',
      ({ mode }) => {
        /**
         * Renders two triggers for one menu: as Root children (`contained`) or outside the Root,
         * connected with a handle (`detached`).
         */
        function TwoTriggerMenu(props: { children: JSX.Element }) {
          const handle = Menu.createHandle();

          if (mode === 'contained') {
            return (
              <Menu.Root>
                <Menu.Trigger>Trigger 1</Menu.Trigger>
                <Menu.Trigger>Trigger 2</Menu.Trigger>
                {props.children}
              </Menu.Root>
            );
          }

          return (
            <>
              <Menu.Trigger handle={handle}>Trigger 1</Menu.Trigger>
              <Menu.Trigger handle={handle}>Trigger 2</Menu.Trigger>
              <Menu.Root handle={handle}>{props.children}</Menu.Root>
            </>
          );
        }

        it('supports keyboard navigation regardless of which trigger opened the menu', async () => {
          render(() => (
            <TwoTriggerMenu>
              <Menu.Portal>
                <Menu.Positioner data-testid="menu">
                  <Menu.Popup>
                    <Menu.Item>Standalone</Menu.Item>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger data-testid="submenu-trigger">More</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner data-testid="submenu">
                          <Menu.Popup>
                            <Menu.Item data-testid="submenu-item">Nested</Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </TwoTriggerMenu>
          ));

          const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
          const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

          await click(trigger1);
          await screen.findByTestId('menu');
          // The menu focuses itself a frame after opening; keys sent earlier go to the trigger.
          await waitFor(() => {
            expect(screen.getByRole('menu')).toHaveFocus();
          });

          await keyboard('[ArrowDown]');
          await keyboard('[ArrowDown]');

          const submenuTrigger = await screen.findByTestId('submenu-trigger');
          await waitFor(() => {
            expect(submenuTrigger).toHaveFocus();
          });

          await keyboard('[ArrowRight]');

          const submenuItem = await screen.findByTestId('submenu-item');
          await waitFor(() => {
            expect(submenuItem).toHaveFocus();
          });

          await keyboard('[ArrowLeft]');
          await waitFor(() => {
            expect(screen.queryByTestId('submenu')).toBe(null);
          });
          expect(submenuTrigger).toHaveFocus();

          await keyboard('[Escape]');
          await waitFor(() => {
            expect(screen.queryByTestId('menu')).toBe(null);
          });

          await click(trigger2);
          await screen.findByTestId('menu');
        });

        it('opens a submenu on click when hover is disabled', async () => {
          render(() => (
            <TwoTriggerMenu>
              <Menu.Portal>
                <Menu.Positioner data-testid="menu">
                  <Menu.Popup>
                    <Menu.Item>Standalone</Menu.Item>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger data-testid="submenu-trigger" openOnHover={false}>
                        More
                      </Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner data-testid="submenu">
                          <Menu.Popup>
                            <Menu.Item data-testid="submenu-item">Nested</Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </TwoTriggerMenu>
          ));

          const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
          const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });

          await click(trigger1);
          await screen.findByTestId('menu');
          expect(screen.queryByTestId('submenu')).toBe(null);

          const submenuTrigger = screen.getByTestId('submenu-trigger');
          await click(submenuTrigger);

          const submenuItem = await screen.findByTestId('submenu-item');
          expect(submenuItem.textContent).toBe('Nested');

          await click(submenuItem);
          await waitFor(() => {
            expect(screen.queryByTestId('menu')).toBe(null);
          });

          await click(trigger2);
          await screen.findByTestId('menu');
          expect(screen.queryByTestId('submenu')).toBe(null);
        });

        it('closes every level when clicking outside the deepest submenu', async () => {
          render(() => (
            <div>
              <TwoTriggerMenu>
                <Menu.Portal>
                  <Menu.Positioner data-testid="level-1">
                    <Menu.Popup>
                      <Menu.Item>Item 1</Menu.Item>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger data-testid="submenu-trigger-1">
                          Level 2
                        </Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner data-testid="level-2">
                            <Menu.Popup>
                              <Menu.Item>Item 2</Menu.Item>
                              <Menu.SubmenuRoot>
                                <Menu.SubmenuTrigger data-testid="submenu-trigger-2">
                                  Level 3
                                </Menu.SubmenuTrigger>
                                <Menu.Portal>
                                  <Menu.Positioner data-testid="level-3">
                                    <Menu.Popup>
                                      <Menu.Item>Deep Item</Menu.Item>
                                    </Menu.Popup>
                                  </Menu.Positioner>
                                </Menu.Portal>
                              </Menu.SubmenuRoot>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.SubmenuRoot>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </TwoTriggerMenu>
              <button data-testid="outside">Outside</button>
            </div>
          ));

          const trigger = screen.getByRole('button', { name: 'Trigger 1' });
          await click(trigger);
          await screen.findByTestId('level-1');
          // The menu focuses itself a frame after opening; keys sent earlier go to the trigger.
          await waitFor(() => {
            expect(screen.getByRole('menu')).toHaveFocus();
          });

          await keyboard('[ArrowDown]');
          await keyboard('[ArrowDown]');

          const submenuTrigger1 = await screen.findByTestId('submenu-trigger-1');
          await waitFor(() => {
            expect(submenuTrigger1).toHaveFocus();
          });

          await keyboard('[ArrowRight]');
          await screen.findByTestId('level-2');
          await waitFor(() => {
            expect(screen.getByRole('menuitem', { name: 'Item 2' })).toHaveFocus();
          });

          await keyboard('[ArrowDown]');
          const submenuTrigger2 = await screen.findByTestId('submenu-trigger-2');
          await waitFor(() => {
            expect(submenuTrigger2).toHaveFocus();
          });

          await keyboard('[ArrowRight]');
          await screen.findByTestId('level-3');

          await click(screen.getByTestId('outside'));
          await waitFor(() => {
            expect(screen.queryByTestId('level-1')).toBe(null);
          });
          expect(screen.queryByTestId('level-2')).toBe(null);
          expect(screen.queryByTestId('level-3')).toBe(null);
        });
      },
    );
  });

  describe('controlled open and triggerId fed from the change details', () => {
    function App(props: { handle: ReturnType<typeof Menu.createHandle<string>> }) {
      const [open, setOpen] = createSignal(false);
      const [triggerId, setTriggerId] = createSignal<string | null>(null);
      const handle = untrack(() => props.handle);

      return (
        <>
          <Menu.Root
            handle={handle}
            open={open()}
            triggerId={triggerId()}
            onOpenChange={(nextOpen, eventDetails) => {
              setOpen(nextOpen);
              setTriggerId(eventDetails.trigger?.id ?? null);
            }}
          >
            {(state: { payload: string | undefined }) => (
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup data-testid="popup">
                    <Menu.Item>{state.payload}</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            )}
          </Menu.Root>
          <Menu.Trigger handle={handle} payload="Library">
            Library
          </Menu.Trigger>
          <Menu.Trigger handle={handle} payload="Playback" id="second-trigger">
            Playback
          </Menu.Trigger>
          <Menu.Trigger handle={handle} payload="Sharing">
            Sharing
          </Menu.Trigger>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setTriggerId('second-trigger');
            }}
          >
            Open externally
          </button>
          <button type="button" onClick={() => handle.open('second-trigger')}>
            Open via handle
          </button>
        </>
      );
    }

    async function expectOpenWith(item: string) {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByRole('menuitem')).toHaveTextContent(item);
      });
    }

    async function expectClosed() {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
    }

    it('opens from each trigger, an item, and both external buttons', async () => {
      const handle = Menu.createHandle<string>();
      render(() => <App handle={handle} />);

      for (const name of ['Library', 'Playback', 'Sharing']) {
        const trigger = screen.getByRole('button', { name });
        // eslint-disable-next-line no-await-in-loop
        await click(trigger);
        // eslint-disable-next-line no-await-in-loop
        await expectOpenWith(name);
        expect(trigger).toHaveAttribute('aria-expanded', 'true');

        // eslint-disable-next-line no-await-in-loop
        await click(screen.getByRole('menuitem'));
        // eslint-disable-next-line no-await-in-loop
        await expectClosed();
      }

      await click(screen.getByRole('button', { name: 'Library' }));
      await expectOpenWith('Library');
      await click(screen.getByRole('button', { name: 'Sharing' }));
      await expectOpenWith('Sharing');
      await click(screen.getByRole('button', { name: 'Sharing' }));
      await expectClosed();

      await click(screen.getByRole('button', { name: 'Open externally' }));
      await expectOpenWith('Playback');
      await keyboard('[Escape]');
      await expectClosed();

      await click(screen.getByRole('button', { name: 'Open via handle' }));
      await expectOpenWith('Playback');
      await click(screen.getByRole('menuitem'));
      await expectClosed();
    });
  });

  describe('prop: disabled', () => {
    it('reads its own root, not an enclosing Menu.Root', () => {
      const handle = Menu.createHandle();
      const [outerDisabled, setOuterDisabled] = createSignal(true);

      render(() => (
        <>
          <Menu.Root disabled={outerDisabled()}>
            <Menu.Trigger>Outer</Menu.Trigger>
            <Menu.Trigger handle={handle}>Detached</Menu.Trigger>
          </Menu.Root>
          <Menu.Root handle={handle} disabled={!outerDisabled()} />
        </>
      ));
      expect(screen.getByRole('button', { name: 'Outer' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Detached' })).not.toBeDisabled();

      setOuterDisabled(false);
      flush();
      expect(screen.getByRole('button', { name: 'Outer' })).not.toBeDisabled();
      expect(screen.getByRole('button', { name: 'Detached' })).toBeDisabled();
    });
  });

  describe('triggers in different popovers', () => {
    function renderMenuAcrossPopovers() {
      const handle = Menu.createHandle();
      render(() => (
        <>
          <Popover.Root defaultOpen>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popover-1">
                  <Menu.Trigger handle={handle} id="menu-trigger-1">
                    Menu 1
                  </Menu.Trigger>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Popover.Root defaultOpen>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup data-testid="popover-2">
                  <Menu.Trigger handle={handle} id="menu-trigger-2">
                    Menu 2
                  </Menu.Trigger>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Menu.Root handle={handle}>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup data-testid="menu">
                  <Menu.Item>Item</Menu.Item>
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger delay={0}>More</Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner>
                        <Menu.Popup data-testid="submenu">
                          <Menu.Item>Nested item</Menu.Item>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.SubmenuRoot>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </>
      ));
      return { handle };
    }

    function switchToSecondTrigger(handle: MenuHandle) {
      act(() => handle.open('menu-trigger-1'));
      expect(screen.getByRole('button', { name: 'Menu 1' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      act(() => handle.open('menu-trigger-2'));
      expect(screen.getByRole('button', { name: 'Menu 2' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    }

    it('places the menu under the node of the popover that holds its active trigger', () => {
      const handle = Menu.createHandle();
      const popoverNodeIds: Record<string, string | undefined> = {};
      let menuStore: MenuStore<unknown> | undefined;
      function CapturePopoverNodeId(props: { name: string }) {
        popoverNodeIds[untrack(() => props.name)] = usePopoverRootContext().select(
          'popupNodeId',
        ) as string | undefined;
        return null;
      }
      function CaptureMenuStore() {
        menuStore = useMenuRootContext().store as MenuStore<unknown>;
        return null;
      }
      render(() => (
        <>
          <For each={['first', 'second']}>
            {(name) => (
              <Popover.Root defaultOpen>
                <CapturePopoverNodeId name={name} />
                <Popover.Portal>
                  <Popover.Positioner>
                    <Popover.Popup>
                      <Menu.Trigger handle={handle} id={`menu-trigger-${name}`}>
                        {name}
                      </Menu.Trigger>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            )}
          </For>
          <Menu.Root handle={handle}>
            <CaptureMenuStore />
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Item>Item</Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </>
      ));
      expect(menuStore!.select('popupParentNodeId')).toBe(null);

      act(() => handle.open('menu-trigger-first'));
      expect(menuStore!.select('popupParentNodeId')).toBe(popoverNodeIds.first);

      act(() => handle.open('menu-trigger-second'));
      expect(menuStore!.select('popupParentNodeId')).toBe(popoverNodeIds.second);
      const tree = menuStore!.select('popupTree');
      expect(tree.getNode(menuStore!.select('popupNodeId'))?.parentId).toBe(
        popoverNodeIds.second,
      );
    });

    it('closes the whole menu from a submenu item after the menu moved to another popover', async () => {
      const { handle } = renderMenuAcrossPopovers();
      switchToSecondTrigger(handle);

      act(() => screen.getByRole('menuitem', { name: 'More' }).focus());
      await keyboard('{ArrowRight}');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Nested item' })).toHaveFocus();
      });

      await keyboard('{Enter}');

      await waitFor(() => {
        expect(screen.queryByTestId('menu')).toBe(null);
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  detachedTriggersConformanceTests({
    createHandle: Menu.createHandle,
    Root: Menu.Root,
    Trigger: Menu.Trigger,
    Portal: Menu.Portal,
    Positioner: Menu.Positioner,
    Popup: Menu.Popup,
    Viewport: Menu.Viewport,
    openInteractions: ['click'],
    ariaExpanded: true,
    throwOnMissingTrigger: true,
  });
});
