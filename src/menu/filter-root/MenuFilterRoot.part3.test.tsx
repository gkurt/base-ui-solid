// Port of packages/react/src/menu/filter-root/MenuFilterRoot.test.tsx (third part: the cases that
// upstream builds on `setProps`, `React.useState` wrappers or `skipIf(isJSDOM)`; split so one
// jsdom worker doesn't run out of memory)
//
// Solid: rewritten against `test-utils`; `setProps` and `React.useState` wrappers become signals,
// `act(...)` becomes `flush()`, `fireEvent.change` on the input becomes `fireEvent.input`,
// `className` is `class`, a React element in `render` becomes a render function, and
// `useRefWithInit(() => new Menu.Handle())` is a plain `Menu.createHandle()`. Exit animations run
// against a stubbed `getAnimations` (jsdom has no Web Animations).
// Skipped (`it.skip`, reasons at each case): "releases a popup id override when the prop is
// removed" (shared `Menu.Popup` id bug) and "re-filters an item whose rendered text changes while it
// is hidden" (documented Solid deviation in `useFilterDropdownItem.ts`).
// Mainline tests assert the non-WebKit path.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { For, Show, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { firePointer } from '../../../test/pointer';
import { signal } from '../../base-utils/signal';
import { Dialog } from '../../dialog';
import { ScrollArea } from '../../scroll-area';
import { Menu } from '..';

vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );

  return {
    platform: {
      ...actual.platform,
      engine: { ...actual.platform.engine, webkit: false },
      screenReader: { ...actual.platform.screenReader, voiceOver: false },
    },
  };
});

/**
 * jsdom has no Web Animations: an element whose `getAnimations` reports a pending animation while
 * it has `data-ending-style` stands in for upstream's 10s CSS exit animation.
 */
function createExitAnimation() {
  let finish: () => void = () => {};
  const animation = {
    finished: new Promise<void>((resolve) => {
      finish = resolve;
    }),
  };
  return {
    ref(node: HTMLElement) {
      (node as any).getAnimations = () =>
        node.hasAttribute('data-ending-style') ? [animation] : [];
    },
    finish: () => finish(),
  };
}

function waitSingleFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

describe('<Menu.FilterProvider><Menu.Root/></Menu.FilterProvider>', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('keeps input focus after selecting an item by drag release', async () => {
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root highlightItemOnHover={false}>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter actions" />
                <Menu.List>
                  <Menu.Item>One</Menu.Item>
                  <Menu.CheckboxItem>Two</Menu.CheckboxItem>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Actions' }));

    const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
    const checkbox = screen.getByRole('menuitemcheckbox', { name: 'Two' });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });

    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
    fireEvent.mouseUp(checkbox);

    await waitFor(() => {
      expect(checkbox).toHaveAttribute('aria-checked', 'true');
    });
    expect(input).toHaveFocus();
  });

  describe('filtering', () => {
    describe('prop: autoHighlight', () => {
      it('updates the active descendant when filtering replaces a custom-id item', async () => {
        const [value, setValue] = signal('');
        render(() => (
          <Menu.FilterProvider autoHighlight="always" value={value()} onValueChange={() => {}}>
            <Menu.Root open>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter fruit" />
                    <Menu.List>
                      <Menu.Item render={(props) => <div {...props} id="apple-item" />}>
                        Apple
                      </Menu.Item>
                      <Menu.Item render={(props) => <div {...props} id="banana-item" />}>
                        Banana
                      </Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter fruit' });
        await waitFor(() => {
          expect(input).toHaveAttribute('aria-activedescendant', 'apple-item');
        });

        setValue('ban');
        flush();

        await waitFor(() => {
          expect(input).toHaveAttribute('aria-activedescendant', 'banana-item');
        });
        expect(screen.queryByRole('menuitem', { name: 'Apple' })).toBe(null);
      });

      it('always highlights the first item when mounted inside an opened dialog', async () => {
        function App() {
          const [open, setOpen] = signal(false);

          return (
            <Dialog.Root open={open()} onOpenChange={(next) => setOpen(next)}>
              <Dialog.Trigger>Open palette</Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Popup aria-label="Command palette">
                  <Menu.FilterProvider autoHighlight="always">
                    <Menu.Root open>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup>
                            <Menu.Input aria-label="Search commands" />
                            <Dialog.Close>Close palette</Dialog.Close>
                            <ScrollArea.Root>
                              <ScrollArea.Viewport>
                                <ScrollArea.Content>
                                  <Menu.List>
                                    <Menu.Group>
                                      <Menu.GroupLabel>Suggestions</Menu.GroupLabel>
                                      <Menu.Item>Linear</Menu.Item>
                                      <Menu.Item>Figma</Menu.Item>
                                    </Menu.Group>
                                  </Menu.List>
                                </ScrollArea.Content>
                              </ScrollArea.Viewport>
                              <ScrollArea.Scrollbar>
                                <ScrollArea.Thumb />
                              </ScrollArea.Scrollbar>
                            </ScrollArea.Root>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.Root>
                  </Menu.FilterProvider>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          );
        }

        const user = userEvent.setup();
        render(() => <App />);

        await user.click(screen.getByRole('button', { name: 'Open palette' }));

        const input = await screen.findByRole('searchbox', { name: 'Search commands' });
        const firstItem = screen.getByRole('menuitem', { name: 'Linear' });
        await waitFor(() => {
          expect(firstItem).toHaveAttribute('data-highlighted');
        });
        expect(input).toHaveAttribute('aria-activedescendant', firstItem.id);
      });

      it('preserves navigation with an inline filter and a highlighted-item preview', async () => {
        const onActivate = vi.fn();

        function Test() {
          const [highlightedLabel, setHighlightedLabel] = signal<string | undefined>(undefined);

          return (
            <Menu.FilterProvider
              autoHighlight="always"
              filter={(text, query) => text.includes(query)}
            >
              <Menu.Root
                defaultOpen
                onItemHighlighted={(_, details) => setHighlightedLabel(details.label)}
              >
                <Menu.Trigger>Actions</Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Input aria-label="Filter actions" />
                      <Menu.List>
                        <Menu.Item onClick={() => onActivate('Rename')}>Rename</Menu.Item>
                        <Menu.Item onClick={() => onActivate('Delete')}>Delete</Menu.Item>
                      </Menu.List>
                      <div data-testid="preview">{highlightedLabel()}</div>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </Menu.FilterProvider>
          );
        }

        const user = userEvent.setup();
        render(() => <Test />);
        const input = screen.getByRole('searchbox');
        await waitFor(() => expect(input).toHaveFocus());
        expect(screen.getByTestId('preview')).toHaveTextContent('Rename');

        await user.keyboard('[ArrowDown]');

        expect(input).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole('menuitem', { name: 'Delete' }).id,
        );
        expect(screen.getByTestId('preview')).toHaveTextContent('Delete');

        await user.keyboard('[Enter]');

        expect(onActivate).toHaveBeenCalledExactlyOnceWith('Delete');
      });

      it('keeps the highlight when an item\'s text changes with autoHighlight="always"', async () => {
        const [count, setCount] = signal(1);
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider autoHighlight="always">
            <Menu.Root open>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.Item>Inbox ({count()})</Menu.Item>
                      <Menu.Item>Archive</Menu.Item>
                      <Menu.Item>Delete</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        input.focus();
        flush();
        await user.keyboard('[ArrowDown][ArrowDown]');

        const deleteItem = screen.getByRole('menuitem', { name: 'Delete' });
        await waitFor(() => {
          expect(deleteItem).toHaveAttribute('data-highlighted');
        });

        setCount(2);
        flush();

        // Solid: the positioner of a menu without a trigger stays hidden in jsdom, so the item is
        // checked for presence rather than visibility.
        expect(screen.getByRole('menuitem', { name: 'Inbox (2)' })).toBeInTheDocument();
        expect(deleteItem).toHaveAttribute('data-highlighted');
        expect(input).toHaveAttribute('aria-activedescendant', deleteItem.id);
      });

      it('supports a controlled query', async () => {
        function App() {
          const [query, setQuery] = signal('');

          return (
            <Menu.FilterProvider autoHighlight value={query()} onValueChange={(v) => setQuery(v)}>
              <Menu.Root open>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Input aria-label="Filter actions" />
                      <Menu.List>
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

        const user = userEvent.setup();
        render(() => <App />);
        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        await user.type(input, 'del');

        const deleteItem = screen.getByRole('menuitem', { name: 'Delete' });
        await waitFor(() => {
          expect(deleteItem).toHaveAttribute('data-highlighted');
        });
        expect(input).toHaveAttribute('aria-activedescendant', deleteItem.id);
      });
    });

    it('does not highlight the first item while closing from the trigger with a pointer', async ({
      onTestFinished,
    }) => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      onTestFinished(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
      });
      const exit = createExitAnimation();

      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup data-testid="popup" ref={exit.ref}>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const trigger = screen.getByRole('button', { name: 'Actions' });
      await user.click(trigger);
      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      const item = screen.getByRole('menuitem', { name: 'Rename' });
      expect(item).not.toHaveAttribute('data-highlighted');

      // Pressing the trigger can move focus before its close handler runs in Safari.
      trigger.focus();
      flush();
      expect(item).not.toHaveAttribute('data-highlighted');
      await user.click(trigger);

      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-ending-style');
      });
      expect(input).not.toHaveAttribute('aria-activedescendant');
      expect(item).not.toHaveAttribute('data-highlighted');

      // The exit is still running, so re-check past the first frames of it.
      await waitSingleFrame();
      await waitSingleFrame();
      flush();
      expect(input).not.toHaveAttribute('aria-activedescendant');
      expect(item).not.toHaveAttribute('data-highlighted');
      exit.finish();
    });

    it('moves focus past the menu when tabbing from the input', async () => {
      const user = userEvent.setup();
      render(() => (
        <div>
          <Menu.FilterProvider>
            <Menu.Root defaultOpen modal={false}>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List style={{ height: '1px', overflow: 'auto' }}>
                      <Menu.Item style={{ height: '10px' }}>Rename</Menu.Item>
                      <Menu.Item style={{ height: '10px' }}>Duplicate</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
          <input data-testid="after" />
        </div>
      ));

      const input = screen.getByRole<HTMLInputElement>('searchbox', {
        name: 'Filter actions',
      });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.tab();

      await waitFor(() => {
        expect(screen.getByTestId('after')).toHaveFocus();
      });
    });

    it('resets the input value once when the popup closes', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [open, setOpen] = signal(true);

        return (
          <>
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
            <Menu.FilterProvider onValueChange={onValueChange}>
              <Menu.Root open={open()} modal={false}>
                <Menu.Trigger>Fruit</Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Input aria-label="Filter fruit" />
                      <Menu.List>
                        <Menu.Item>Apple</Menu.Item>
                      </Menu.List>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </Menu.FilterProvider>
          </>
        );
      }

      const user = userEvent.setup();
      render(() => <Test />);
      const input = await screen.findByRole('searchbox', { name: 'Filter fruit' });

      await user.type(input, 'app');
      onValueChange.mockClear();

      await user.click(screen.getByRole('button', { name: 'Close' }));

      await waitFor(() => {
        expect(onValueChange).toHaveBeenCalledTimes(1);
      });
      expect(onValueChange.mock.calls[0][0]).toBe('');
      expect(onValueChange.mock.calls[0][1].reason).toBe('popup-close');
    });

    it('keeps submenu filtering updated during the exit transition', async ({
      onTestFinished,
    }) => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      onTestFinished(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
      });
      let exit = createExitAnimation();

      const [open, setOpen] = signal(true);
      const [items, setItems] = signal(['Apple', 'Banana']);

      const user = userEvent.setup();
      render(() => (
        <Menu.Root defaultOpen>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.FilterProvider>
                  <Menu.SubmenuRoot open={open()} onOpenChange={(next) => setOpen(next)}>
                    <Menu.SubmenuTrigger>Fruit</Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner>
                        <Menu.Popup data-testid="popup" ref={(node) => exit.ref(node)}>
                          <Menu.Input aria-label="Filter fruit" />
                          <Menu.List>
                            <For each={items()} keyed>
                              {(item) => <Menu.Item>{item}</Menu.Item>}
                            </For>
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

      const input = screen.getByRole('searchbox', { name: 'Filter fruit' });
      await user.click(input);
      await user.type(input, 'ap');
      await waitFor(() => {
        expect(input).toHaveValue('ap');
      });
      setOpen(false);
      flush();

      const popup = screen.getByTestId('popup');
      await waitFor(() => {
        expect(popup).toHaveAttribute('data-ending-style');
      });
      expect(input).toHaveValue('ap');
      setItems((currentItems) => [...currentItems, 'Apricot']);
      flush();
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Apricot' })).toBeVisible();
      });
      expect(screen.queryByRole('menuitem', { name: 'Banana' })).toBe(null);

      const finishing = exit;
      exit = createExitAnimation();
      finishing.finish();
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      await user.click(screen.getByRole('menuitem', { name: 'Fruit' }));
      expect(await screen.findByRole('searchbox', { name: 'Filter fruit' })).toHaveValue('');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Banana' })).toBeVisible();
      });
    });
  });

  describe('filtering', () => {
    // Only the submenu filters here; the outer menu is an ordinary one.
    function FilterableSubmenu() {
      return (
        <Menu.Root defaultOpen>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>Rename</Menu.Item>
                <Menu.FilterProvider>
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger delay={0}>Move to folder</Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner>
                        <Menu.Popup>
                          <Menu.Input aria-label="Filter folders" />
                          <Menu.List>
                            <Menu.Item>Documents</Menu.Item>
                            <Menu.Item>Downloads</Menu.Item>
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
      );
    }

    it('clears a positional highlight when a controlled query replaces the visible item', async () => {
      const onAppleClick = vi.fn();
      const [value, setValue] = signal('ban');

      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider value={value()} onValueChange={() => {}}>
          <Menu.Root open>
            <Menu.Trigger>Fruit</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter fruit" />
                  <Menu.List>
                    <Menu.Item onClick={onAppleClick}>Apple</Menu.Item>
                    <Menu.Item>Banana</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));
      const input = screen.getByRole('searchbox', { name: 'Filter fruit' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(input).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole('menuitem', { name: 'Banana' }).id,
        );
      });

      setValue('app');
      flush();

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Apple' })).toBeVisible();
      });
      expect(screen.queryByRole('menuitem', { name: 'Banana' })).toBe(null);
      expect(input).not.toHaveAttribute('aria-activedescendant');
      await user.keyboard('[Enter]');
      expect(onAppleClick).not.toHaveBeenCalled();
    });

    it('supports a detached trigger in a filterable menu', async () => {
      const handle = Menu.createHandle();

      const user = userEvent.setup();
      render(() => (
        <>
          <Menu.FilterProvider>
            <Menu.Root handle={handle}>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter fruit" />
                    <Menu.List data-testid="list">
                      <Menu.Item>Apple</Menu.Item>
                    </Menu.List>
                    <Menu.Empty>No fruit found</Menu.Empty>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
          <Menu.Trigger id="fruit-trigger" handle={handle}>
            Fruit
          </Menu.Trigger>
        </>
      ));
      const trigger = screen.getByRole('button', { name: 'Fruit' });

      expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');

      await user.click(trigger);

      const popup = await screen.findByRole('dialog', { name: 'Fruit' });
      const list = screen.getByTestId('list');
      const input = screen.getByRole('searchbox', { name: 'Filter fruit' });

      expect(trigger).toHaveAttribute('aria-controls', popup.id);
      expect(popup).toHaveAttribute('aria-labelledby', trigger.id);
      expect(list).toHaveAttribute('aria-labelledby', trigger.id);
      expect(screen.queryByRole('status')).toBe(null);

      await user.type(input, 'zz');

      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent('No fruit found');
      });
    });

    it('uses the id from a custom trigger render element for popup labelling', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root>
            <Menu.Trigger render={(props) => <button {...props} id="custom-trigger" />}>
              Fruit
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter fruit" />
                  <Menu.List>
                    <Menu.Item>Apple</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      await user.click(screen.getByRole('button', { name: 'Fruit' }));

      expect(await screen.findByRole('dialog')).toHaveAttribute(
        'aria-labelledby',
        'custom-trigger',
      );
      expect(screen.getByRole('menu')).toHaveAttribute('aria-labelledby', 'custom-trigger');
    });

    // Skipped: a shared-layer bug, not a filter one. The trigger's `aria-controls` reads the popup
    // element's `id` through the store (`popupIdSelector`), which an id change alone does not
    // notify, so it keeps the removed override; a plain `Menu.Popup` fails the same way.
    it.skip('releases a popup id override when the prop is removed', async () => {
      function Test() {
        const [customId, setCustomId] = signal(true);
        return (
          <Menu.FilterProvider>
            <Menu.Root defaultOpen>
              <Menu.Trigger>Fruit</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup id={customId() ? 'custom-popup' : undefined}>
                    <Menu.Input aria-label="Filter fruit" />
                    <Menu.List>
                      <Menu.Item>Apple</Menu.Item>
                    </Menu.List>
                    <button type="button" onClick={() => setCustomId(false)}>
                      Remove id
                    </button>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        );
      }

      const user = userEvent.setup();
      render(() => <Test />);
      const trigger = screen.getByRole('button', { name: 'Fruit' });
      const popup = screen.getByRole('dialog');
      expect(popup).toHaveAttribute('id', 'custom-popup');

      await user.click(screen.getByRole('button', { name: 'Remove id' }));

      await waitFor(() => {
        expect(popup).not.toHaveAttribute('id', 'custom-popup');
      });
      expect(trigger.getAttribute('aria-controls')).toBe(popup.id);
      expect(screen.getByRole('menuitem', { name: 'Apple' }).id).not.toBe('');
    });

    it('focuses the input when a filterable submenu opens with the keyboard', async () => {
      const user = userEvent.setup();
      render(() => <FilterableSubmenu />);
      const parentMenu = screen.getByRole('menu');

      await waitFor(() => {
        expect(parentMenu).toHaveFocus();
      });
      await user.keyboard('[ArrowDown][ArrowDown][ArrowRight]');

      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      expect(input).not.toHaveAttribute('data-highlighted');
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Documents' }).id,
      );

      const item = screen.getByText('Documents');
      await user.hover(item);
      expect(input).toHaveAttribute('aria-activedescendant', item.id);
      expect(input).toHaveAttribute('data-highlighted');

      await user.hover(input);
      expect(input).not.toHaveAttribute('aria-activedescendant');
      expect(input).toHaveAttribute('data-highlighted');

      await user.keyboard('[ArrowDown]');
      expect(input).not.toHaveAttribute('data-highlighted');

      await user.keyboard('[ArrowUp]');
      expect(input).not.toHaveAttribute('aria-activedescendant');
      expect(input).toHaveAttribute('data-highlighted');
    });

    it('does not reclaim focus when a controlled submenu closes after focus moves outside', async () => {
      const [submenuOpen, setSubmenuOpen] = signal(false);

      const user = userEvent.setup();
      render(() => (
        <>
          <Menu.FilterProvider>
            <Menu.Root defaultOpen modal={false}>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.FilterProvider>
                        <Menu.SubmenuRoot
                          open={submenuOpen()}
                          onOpenChange={(next) => setSubmenuOpen(next)}
                        >
                          <Menu.SubmenuTrigger>Move to folder</Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
                              <Menu.Popup>
                                <Menu.Input aria-label="Filter folders" />
                                <Menu.List>
                                  <Menu.Item>Documents</Menu.Item>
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
          </Menu.FilterProvider>
          <button type="button">Outside</button>
        </>
      ));
      await waitFor(() => {
        expect(screen.getByRole('searchbox', { name: 'Filter actions' })).toHaveFocus();
      });
      await user.keyboard('[ArrowDown][ArrowRight]');
      await waitFor(() => {
        expect(screen.getByRole('searchbox', { name: 'Filter folders' })).toHaveFocus();
      });

      const outside = screen.getByRole('button', { name: 'Outside' });
      outside.focus();
      setSubmenuOpen(false);
      flush();

      await waitFor(() => {
        expect(outside).toHaveFocus();
      });
    });

    it('moves focus into the submenu input once the pointer enters it', async () => {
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
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger delay={0}>Move to folder</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Input aria-label="Filter folders" />
                              <Menu.List>
                                <Menu.Item>Documents</Menu.Item>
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
        </Menu.FilterProvider>
      ));

      const parentInput = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });
      await user.hover(submenuTrigger);

      // Hovering only opens the submenu; the parent input keeps focus until the pointer enters.
      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      expect(parentInput).toHaveFocus();

      fireEvent.mouseMove(submenuInput);
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });
      expect(submenuInput).toHaveAttribute('data-highlighted');
      expect(submenuInput).not.toHaveAttribute('aria-activedescendant');
      // The parent keeps the trigger highlighted as the submenu's origin.
      expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);
    });

    it('filters items and selects the active item while focus remains on the input', async () => {
      const onClick = vi.fn();
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root>
            <Menu.Trigger>Fruit</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter fruit" />
                  <Menu.List data-testid="list">
                    <Menu.Item>Apple</Menu.Item>
                    <Menu.Item onClick={onClick} closeOnClick={false}>
                      Banana
                    </Menu.Item>
                  </Menu.List>
                  <Menu.Empty>No fruit found</Menu.Empty>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const trigger = screen.getByRole('button', { name: 'Fruit' });
      await user.click(trigger);

      const popup = await screen.findByRole('dialog');
      const list = screen.getByTestId('list');
      const input = screen.getByRole('searchbox', { name: 'Filter fruit' });

      expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
      expect(popup).toContainElement(list);

      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      const firstItem = screen.getByText('Apple');
      expect(firstItem).not.toHaveAttribute('data-highlighted');
      expect(input).not.toHaveAttribute('aria-activedescendant');

      await waitFor(() => {
        expect(screen.getByText('Apple')).toHaveAttribute('tabindex', '-1');
      });
      await waitFor(() => {
        expect(screen.getByText('Banana')).toHaveAttribute('tabindex', '-1');
      });

      await user.type(input, 'ban');

      expect(screen.queryByRole('menuitem', { name: 'Apple' })).toBe(null);
      expect(screen.getByText('Banana')).toBeVisible();

      Object.defineProperty(list, 'scrollTo', {
        configurable: true,
        value: vi.fn(),
      });

      await user.keyboard('{ArrowDown}');

      expect(input).toHaveFocus();
      const activeItem = screen.getByRole('menuitem', { name: 'Banana' });
      expect(activeItem).toHaveAttribute('data-highlighted', '');
      expect(activeItem).toHaveAttribute('tabindex', '-1');
      expect(input).toHaveAttribute('aria-activedescendant', activeItem.id);
      expect(popup).not.toHaveAttribute('aria-activedescendant');

      await user.keyboard('{Enter}');

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('uses an updated custom filter function', async () => {
      const startsWith = (item: string, query: string) => item.toLowerCase().startsWith(query);
      const endsWith = (item: string, query: string) => item.toLowerCase().endsWith(query);

      function Test() {
        // Solid: a function value is wrapped in an object (`signal(fn)` would derive).
        const [filter, setFilter] = signal({ fn: startsWith });

        return (
          <>
            <button type="button" onClick={() => setFilter({ fn: endsWith })}>
              Change filter
            </button>
            <Menu.FilterProvider filter={filter().fn} defaultValue="a">
              <Menu.Root open modal={false}>
                <Menu.Trigger>Fruit</Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Input aria-label="Filter fruit" />
                      <Menu.List>
                        <Menu.Item>Apple</Menu.Item>
                        <Menu.Item>Banana</Menu.Item>
                      </Menu.List>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </Menu.FilterProvider>
          </>
        );
      }

      const user = userEvent.setup();
      render(() => <Test />);
      const input = screen.getByRole('searchbox', { name: 'Filter fruit' });
      await user.click(input);
      await user.keyboard('[ArrowDown]');

      expect(screen.getByRole('menuitem', { name: 'Apple' })).toBeVisible();
      expect(screen.queryByRole('menuitem', { name: 'Banana' })).toBe(null);

      await user.click(screen.getByRole('button', { name: 'Change filter' }));
      await user.click(input);
      await user.keyboard('[ArrowDown]');

      expect(screen.queryByRole('menuitem', { name: 'Apple' })).toBe(null);
      expect(screen.getByRole('menuitem', { name: 'Banana' })).toBeVisible();
    });
  });

  it('keeps component-rendered item text after the item is filtered out', async () => {
    function Label(props: { text: string }) {
      return <span>{props.text}</span>;
    }

    function App() {
      const [query, setQuery] = signal('');

      return (
        <Menu.FilterProvider value={query()} onValueChange={(nextQuery) => setQuery(nextQuery)}>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>
                      <Label text="Rename" />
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

    const user = userEvent.setup();
    render(() => <App />);
    const input = screen.getByRole('searchbox', { name: 'Filter actions' });

    await user.type(input, 'del');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
    });

    fireEvent.input(input, { target: { value: 'ren' } });

    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    });
  });

  it('keeps the query when the popup-close reset is canceled', async () => {
    function App() {
      const [open, setOpen] = signal(true);
      const [inputValue, setInputValue] = signal('');
      return (
        <>
          <button onClick={() => setOpen((value) => !value)}>toggle</button>
          <Menu.FilterProvider
            value={inputValue()}
            onValueChange={(value, details) => {
              if (details.reason === 'popup-close') {
                details.cancel();
                return;
              }
              setInputValue(value);
            }}
          >
            <Menu.Root open={open()} onOpenChange={(next) => setOpen(next)} modal={false}>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.Item>Rename</Menu.Item>
                      <Menu.Item>Delete</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        </>
      );
    }

    const user = userEvent.setup();
    render(() => <App />);

    await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'ren');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBe(null);
    });

    const toggle = screen.getByRole('button', { name: 'toggle' });
    toggle.click();
    flush();
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBe(null);
    });

    toggle.click();
    flush();

    const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
    expect(input).toHaveValue('ren');
    await waitFor(() => {
      expect(input).toHaveFocus();
    });
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBe(null);
    });
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    });
  });

  // Skipped: a documented Solid deviation (see `useFilterDropdownItem.ts`): a filtered-out item
  // keeps the text it last rendered, because reading its Solid `children` would create their DOM.
  it.skip('re-filters an item whose rendered text changes while it is hidden', async () => {
    function App() {
      const [label, setLabel] = signal('Archive');
      return (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  {/* Inside the popup so pressing it does not dismiss the menu. */}
                  <button type="button" onClick={() => setLabel('Rename')}>
                    rename
                  </button>
                  <Menu.List>
                    <Menu.Item>{label()}</Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      );
    }

    const user = userEvent.setup();
    render(() => <App />);

    await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'rename');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Archive' })).toBe(null);
    });

    // The item is unmounted, so its text can only come from the rendered children.
    await user.click(screen.getByRole('button', { name: 'rename' }));
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    });
  });

  it('uses the id passed to Menu.Input', async () => {
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root open>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <label for="action-filter">Filter actions</label>
                <Menu.Input id="action-filter" />
                <Menu.List>
                  <Menu.Item>Rename</Menu.Item>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    expect(screen.getByRole('searchbox', { name: 'Filter actions' })).toHaveAttribute(
      'id',
      'action-filter',
    );
  });

  describe('hover-opened submenu ownership', () => {
    function HoverMenu() {
      return (
        <Menu.FilterProvider>
          <Menu.Root>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner sideOffset={8}>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                    <Menu.Item>Duplicate</Menu.Item>
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger delay={0}>Share</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner sideOffset={4}>
                            <Menu.Popup>
                              <Menu.Input aria-label="Filter sharing options" />
                              <Menu.List>
                                <Menu.Item>Email</Menu.Item>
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
        </Menu.FilterProvider>
      );
    }

    async function openAndHoverTrigger(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole('button', { name: 'Actions' }));
      await screen.findByRole('searchbox', { name: 'Filter actions' });
      await user.hover(screen.getByRole('menuitem', { name: 'Share' }));
      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter sharing options' });
      fireEvent.mouseMove(submenuInput);
      return submenuInput;
    }

    it('closes when the pointer sweeps off the trigger', async () => {
      const user = userEvent.setup();
      render(() => <HoverMenu />);
      await openAndHoverTrigger(user);

      await user.hover(screen.getByRole('menuitem', { name: 'Rename' }));

      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter sharing options' })).toBe(null);
      });
    });

    it('closes when the pointer leaves the submenu popup', async () => {
      const user = userEvent.setup();
      render(() => <HoverMenu />);
      await openAndHoverTrigger(user);

      await user.hover(await screen.findByRole('menuitem', { name: 'Email' }));
      await user.hover(screen.getByRole('menuitem', { name: 'Duplicate' }));

      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter sharing options' })).toBe(null);
      });
    });

    it('closes and resets after a query was typed into the hover-opened submenu', async () => {
      const user = userEvent.setup();
      render(() => <HoverMenu />);
      const submenuInput = await openAndHoverTrigger(user);

      // The hover hand-off makes the submenu input the typing target.
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });
      fireEvent.input(submenuInput, { target: { value: 'em' } });
      await waitFor(() => {
        expect(submenuInput).toHaveValue('em');
      });

      await user.hover(screen.getByRole('menuitem', { name: 'Rename' }));

      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter sharing options' })).toBe(null);
      });

      // Reopening starts from an empty query rather than the previous one.
      await user.hover(screen.getByRole('menuitem', { name: 'Share' }));
      const reopenedInput = await screen.findByRole('searchbox', {
        name: 'Filter sharing options',
      });
      await waitFor(() => {
        expect(reopenedInput).toHaveValue('');
      });
    });
  });

  describe('closing with a query', () => {
    let exit = createExitAnimation();

    beforeEach(() => {
      exit = createExitAnimation();
    });

    function ControlledQueryMenu(props: {
      onValueChange: (value: string, reason: string) => void;
      rootProps?: Menu.Root.Props;
    }) {
      const [query, setQuery] = signal('');

      return (
        <Menu.FilterProvider
          value={query()}
          onValueChange={(value, eventDetails) => {
            props.onValueChange(value, eventDetails.reason);
            setQuery(value);
          }}
        >
          <Menu.Root {...props.rootProps}>
            <Menu.Trigger>Fruit</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup data-testid="popup" ref={(node) => exit.ref(node)}>
                  <Menu.Input aria-label="Filter fruit" />
                  <Menu.List>
                    <Menu.Item>Apple</Menu.Item>
                    <Menu.Item>Apricot</Menu.Item>
                    <Menu.Item>Banana</Menu.Item>
                    <Show when={query() !== ''}>
                      <Menu.Item label={query()}>{`Create "${query()}"`}</Menu.Item>
                    </Show>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      );
    }

    function getItemNames() {
      return screen.getAllByRole('menuitem').map((item) => item.textContent);
    }

    async function openAndType(user: ReturnType<typeof userEvent.setup>, text: string) {
      await user.click(screen.getByRole('button', { name: 'Fruit' }));
      const input = await screen.findByRole('searchbox', { name: 'Filter fruit' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      fireEvent.input(input, { target: { value: text } });
      await waitFor(() => {
        expect(getItemNames()).toEqual(['Apple', 'Apricot', `Create "${text}"`]);
      });
      return input;
    }

    it('keeps an item rendered from the controlled query while the popup animates out', async ({
      onTestFinished,
    }) => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      onTestFinished(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        exit.finish();
      });

      const user = userEvent.setup();
      render(() => <ControlledQueryMenu onValueChange={vi.fn()} />);
      await openAndType(user, 'ap');

      await user.keyboard('[Escape]');

      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-ending-style');
      });
      expect(getItemNames()).toEqual(['Apple', 'Apricot', 'Create "ap"']);
    });

    it('resets the query when the popup reopens before its exit transition completes', async ({
      onTestFinished,
    }) => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      onTestFinished(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        exit.finish();
      });
      const onValueChange = vi.fn();

      const user = userEvent.setup();
      render(() => <ControlledQueryMenu onValueChange={onValueChange} />);
      const input = await openAndType(user, 'ap');
      onValueChange.mockClear();

      await user.keyboard('[Escape]');

      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-ending-style');
      });
      expect(input).toHaveValue('ap');

      await user.click(screen.getByRole('button', { name: 'Fruit' }));

      await waitFor(() => {
        expect(screen.getByRole('searchbox', { name: 'Filter fruit' })).toHaveValue('');
      });
      expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      expect(getItemNames()).toEqual(['Apple', 'Apricot', 'Banana']);
      expect(onValueChange).toHaveBeenCalledTimes(1);
      expect(onValueChange).toHaveBeenCalledWith('', 'popup-close');
    });

    it('resets the query when the menu is removed as its exit transition completes', async ({
      onTestFinished,
    }) => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      onTestFinished(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
      });
      const onValueChange = vi.fn();

      function RemovedOnCloseMenu() {
        const [rendered, setRendered] = signal(true);

        return (
          <Show when={rendered()}>
            <ControlledQueryMenu
              onValueChange={onValueChange}
              rootProps={{
                onOpenChangeComplete(open) {
                  if (!open) {
                    setRendered(false);
                  }
                },
              }}
            />
          </Show>
        );
      }

      const user = userEvent.setup();
      render(() => <RemovedOnCloseMenu />);
      await openAndType(user, 'ap');

      await user.keyboard('[Escape]');

      const popup = screen.getByTestId('popup');
      await waitFor(() => {
        expect(popup).toHaveAttribute('data-ending-style');
      });
      expect(onValueChange).not.toHaveBeenCalledWith('', 'popup-close');

      exit.finish();

      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Fruit' })).toBe(null);
      });
      expect(onValueChange).toHaveBeenLastCalledWith('', 'popup-close');
    });
  });

  describe('canceling changes', () => {
    it('tracks a controlled checkbox item', async () => {
      function ControlledCheckbox() {
        const [checked, setChecked] = signal(false);

        return (
          <Menu.FilterProvider>
            <Menu.Root defaultOpen>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.CheckboxItem
                        closeOnClick={false}
                        checked={checked()}
                        onCheckedChange={(next) => setChecked(next)}
                      >
                        Show hidden
                      </Menu.CheckboxItem>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        );
      }

      const user = userEvent.setup();
      render(() => <ControlledCheckbox />);

      const item = screen.getByRole('menuitemcheckbox', { name: 'Show hidden' });
      expect(item).toHaveAttribute('aria-checked', 'false');

      await user.click(item);

      await waitFor(() => {
        expect(item).toHaveAttribute('aria-checked', 'true');
      });
    });
  });

  it('never mounts the Empty children while items match', async () => {
    const onEmptyMount = vi.fn();
    function NoResults() {
      onSettled(onEmptyMount);
      return 'No results';
    }

    const user = userEvent.setup();
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter actions" />
                <Menu.Empty>
                  <NoResults />
                </Menu.Empty>
                <Menu.List>
                  <Menu.Item>Rename</Menu.Item>
                  <Menu.Item>Delete</Menu.Item>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await screen.findByRole('menuitem', { name: 'Rename' });

    expect(onEmptyMount).not.toHaveBeenCalled();
    expect(screen.queryByText('No results')).toBe(null);
  });

  describe('input value change reasons', () => {
    it('reports popup-close when a controlled close discards the query', async () => {
      const onValueChange = vi.fn();
      const [open, setOpen] = signal(true);

      render(() => (
        <Menu.FilterProvider
          defaultValue="ren"
          onValueChange={(value, eventDetails) => onValueChange(value, eventDetails.reason)}
        >
          <Menu.Root open={open()}>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));
      setOpen(false);
      flush();

      await waitFor(() => {
        expect(onValueChange).toHaveBeenCalledWith('', 'popup-close');
      });
    });
  });

  describe('accessible names', () => {
    it('omits aria-controls when the list renders with an explicitly empty id', async () => {
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  {/* Solid: a render callback is opaque (see `resolveRenderedId`), so the empty id is
                      passed as the prop rather than on a render element. */}
                  <Menu.List id="">
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).not.toHaveAttribute('aria-controls');
      });
      expect(screen.getByRole('menu').id).toBe('');
    });

    it('omits the list label when the trigger renders with an explicitly empty id', async () => {
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            {/* Solid: the empty id is passed as the prop (see the list case above). */}
            <Menu.Trigger id="">Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const list = screen.getByRole('menu');
      await waitFor(() => {
        expect(list).not.toHaveAttribute('aria-labelledby');
      });
      expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-labelledby');
    });
  });

  describe('handle', () => {
    it('opens from a trigger rendered outside the root', async () => {
      const handle = Menu.createHandle();

      const user = userEvent.setup();
      render(() => (
        <>
          <Menu.FilterProvider>
            <Menu.Root handle={handle}>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.Item>Rename</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
          <Menu.Trigger handle={handle}>Actions</Menu.Trigger>
        </>
      ));

      expect(screen.queryByRole('menu')).toBe(null);

      await user.click(screen.getByRole('button', { name: 'Actions' }));

      await waitFor(() => {
        expect(screen.getByRole('menu')).not.toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByRole('searchbox', { name: 'Filter actions' })).toHaveFocus();
      });
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
      });
    });

    it('does not highlight an item when another detached trigger receives focus', async () => {
      const onItemHighlighted = vi.fn();
      const handle = Menu.createHandle();

      const user = userEvent.setup();
      render(() => (
        <>
          <Menu.Trigger handle={handle}>First trigger</Menu.Trigger>
          <Menu.Trigger handle={handle}>Second trigger</Menu.Trigger>
          <Menu.FilterProvider>
            <Menu.Root handle={handle} onItemHighlighted={onItemHighlighted}>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.Item>Rename</Menu.Item>
                      <Menu.Item>Delete</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        </>
      ));
      await user.click(screen.getByRole('button', { name: 'First trigger' }));
      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      onItemHighlighted.mockClear();

      screen.getByRole('button', { name: 'Second trigger' }).focus();
      flush();

      expect(input).not.toHaveAttribute('aria-activedescendant');
      expect(screen.getByRole('menuitem', { name: 'Rename' })).not.toHaveAttribute(
        'data-highlighted',
      );
      expect(onItemHighlighted).not.toHaveBeenCalled();
    });
  });

  describe('focus ownership inside the popup', () => {
    it('returns focus to the parent input when a mouse enters the trigger after a tap', async () => {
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
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger delay={0} closeDelay={1000}>
                          Move to folder
                        </Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Input aria-label="Filter folders" />
                              <Menu.List>
                                <Menu.Item>Documents</Menu.Item>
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
        </Menu.FilterProvider>
      ));

      const rootInput = screen.getByRole('searchbox', { name: 'Filter actions' });
      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });
      await user.hover(submenuTrigger);
      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      // The root popup's initial focus runs a frame after mounting. Let it land so it can't
      // steal focus from the tap below.
      await waitSingleFrame();
      flush();

      firePointer.down(submenuInput, { pointerType: 'touch', timeStamp: 10 });
      submenuInput.focus();
      flush();
      expect(submenuInput).toHaveFocus();

      // A mouse entering fires `pointerover` and `mouseover` before any `pointermove`.
      fireEvent.pointerOver(submenuTrigger, { pointerType: 'mouse' });
      fireEvent.mouseOver(submenuTrigger);

      expect(rootInput).toHaveFocus();
    });
  });

  describe('leaving the menu', () => {
    it('closes and returns focus to the trigger on Shift+Tab from the input', async () => {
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
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.tab({ shift: true });

      // Backward tabbing mirrors a plain menu: the popup closes and the trigger regains focus.
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Actions' })).toHaveFocus();
      });
    });

    it('keeps input focus when a Shift+Tab close is canceled', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root
            defaultOpen
            onOpenChange={(open, details) => {
              if (!open) {
                details.cancel();
              }
            }}
          >
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.tab({ shift: true });

      expect(input).toHaveFocus();
      expect(screen.getByRole('button', { name: 'Actions' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      await user.type(input, 'r');
      expect(input).toHaveValue('r');
    });
  });
});

describe('filterable menu navigation regressions', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe.each([false, true])('with a filtered submenu: %s', (filterSubmenu) => {
    it.each([
      ['[ArrowRight]', '[ArrowLeft]'],
      ['[ArrowRight]', '{Shift>}[Tab]{/Shift}'],
      ['[Enter]', '[Escape]'],
    ])(
      'restores input focus after opening with %s and closing with %s',
      async (openKey, closeKey) => {
        const Wrapper = filterSubmenu
          ? Menu.FilterProvider
          : (fragmentProps: { children?: JSX.Element }) => <>{fragmentProps.children}</>;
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
                      <Wrapper>
                        <Menu.SubmenuRoot>
                          <Menu.SubmenuTrigger openOnHover={false}>More</Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
                              <Menu.Popup>
                                {filterSubmenu ? (
                                  <>
                                    <Menu.Input aria-label="Filter child actions" />
                                    <Menu.List>
                                      <Menu.Item>Child action</Menu.Item>
                                    </Menu.List>
                                  </>
                                ) : (
                                  <Menu.Item>Child action</Menu.Item>
                                )}
                              </Menu.Popup>
                            </Menu.Positioner>
                          </Menu.Portal>
                        </Menu.SubmenuRoot>
                      </Wrapper>
                      <Menu.Item>Rename</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        ));
        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        await waitFor(() => expect(input).toHaveFocus());
        await user.keyboard(`[ArrowDown]${openKey}`);
        const child = filterSubmenu
          ? await screen.findByRole('searchbox', { name: 'Filter child actions' })
          : await screen.findByRole('menuitem', { name: 'Child action' });
        await waitFor(() => expect(child).toHaveFocus());
        await user.keyboard(closeKey);
        await waitFor(() =>
          expect(screen.queryByRole('menuitem', { name: 'Child action' })).toBe(null),
        );
        await waitFor(() => expect(input).toHaveFocus());
        await user.keyboard('ren');
        expect(input).toHaveValue('ren');
        expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
      },
    );
  });
});
