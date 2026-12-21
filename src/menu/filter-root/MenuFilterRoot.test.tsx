// Port of packages/react/src/menu/filter-root/MenuFilterRoot.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` and `React.useState` wrappers become signals,
// `act(...)` becomes `flush()`, `fireEvent.change` on the input becomes `fireEvent.input`,
// `className` is `class`, a React element in `render` becomes a render function, and
// `useRefWithInit(() => new Menu.Handle())` is a plain `Menu.createHandle()`.
//
// "shows the empty state after hydration when no items are rendered" renders
// MenuFilterRoot.fixtures.tsx on the server.
//
// Dropped:
// - React render counts: "does not rerender unaffected items when the highlight moves" and
//   "renders the trigger as often as a plain menu on mount".
// - React Server Components: "points aria-controls at the id of a server-created render element"
//   (a `react.lazy` render element, `reactMajor < 19` gate).
// - `MenuFilterRoot.react17.test.tsx` (the React 17 `useId` fallback) is not ported: Solid has no
//   React-version id branches.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { For, Show, createSignal, onCleanup, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, renderToString, screen, waitFor } from 'test-utils';
import { OpenFilterMenuWithoutItems } from './MenuFilterRoot.fixtures';
import { firePointer } from '../../../test/pointer';
import { filterablePopupConformanceTests } from '../../../test/filterablePopupConformanceTests';
import { resetBrowserPointer } from '../../../test/resetBrowserPointer';
import { wait, waitSingleFrame } from '../../../test/wait';
import { isJSDOM } from '../../base-utils/testUtils';
import { signal } from '../../base-utils/signal';
import { DirectionProvider } from '../../direction-provider';
import { Dialog } from '../../dialog';
import { ScrollArea } from '../../scroll-area';
import { Menu } from '..';

// Mainline tests assert the non-WebKit path; MenuFilterRoot.webkit.test.tsx covers its compatibility state.
vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );

  return {
    platform: {
      ...actual.platform,
      engine: { ...actual.platform.engine, webkit: false },
      screenReader: { ...actual.platform.screenReader, voiceOver: false },
      // Writable, so the shared filterable popup suite can turn the jsdom flag off.
      env: { ...actual.platform.env },
    },
  };
});

describe('<Menu.FilterProvider><Menu.Root/></Menu.FilterProvider>', () => {
  beforeEach(resetBrowserPointer);

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it.skipIf(isJSDOM)('keeps input focus after selecting an item by drag release', async () => {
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

    await wait(200);
    fireEvent.mouseUp(checkbox);

    await waitFor(() => {
      expect(checkbox).toHaveAttribute('aria-checked', 'true');
    });
    expect(input).toHaveFocus();
  });

  filterablePopupConformanceTests({
    itemRole: 'menuitem',
    createComponent: (props) => (
      <Menu.FilterProvider {...props.providerProps}>
        <Menu.Root {...props.rootProps}>
          <Menu.Trigger data-testid="trigger">Letters</Menu.Trigger>
          <Menu.Portal container={props.portalContainer}>
            <Menu.Positioner>
              <Menu.Popup {...props.popupProps}>
                <Menu.Input aria-label="Filter" onFocus={props.onInputFocus} />
                <Menu.List {...props.listProps}>
                  <Menu.Item onClick={props.onAlphaClick}>Alpha</Menu.Item>
                  <Menu.Item>Beta</Menu.Item>
                  <Menu.Item>Gamma</Menu.Item>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ),
  });

  describe('opening with a query', () => {
    it('keeps the matching items mounted', async () => {
      // DOM nodes survive Strict Mode's replayed effects; only a real remount creates new ones.
      const nodes = { Rename: new Set<Element>(), Copy: new Set<Element>() };
      function Tracked(props: { label: 'Rename' | 'Copy' }) {
        return (
          <span
            ref={(node) => {
              if (node) {
                nodes[props.label].add(node);
              }
            }}
          >
            {props.label}
          </span>
        );
      }

      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider defaultValue="e">
          <Menu.Root>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>
                      <Tracked label="Rename" />
                    </Menu.Item>
                    <Menu.Item>
                      <Tracked label="Copy" />
                    </Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const trigger = screen.getByRole('button', { name: 'Actions' });
      await user.click(trigger);

      const rename = await screen.findByRole('menuitem', { name: 'Rename' });
      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Copy' })).toBe(null);
      });
      // A non-matching item renders once so its text can be read; a match is never remounted.
      expect(nodes.Copy.size).toBe(1);
      expect(nodes.Rename.size).toBe(1);
      expect(rename).toContainElement([...nodes.Rename][0] as HTMLElement);
    });
  });

  describe('filtering', () => {
    it('highlights the first item while keeping input focus when opened with the keyboard', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root>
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

      const trigger = screen.getByRole('button', { name: 'Actions' });
      trigger.focus();
      flush();
      await user.keyboard('[Enter]');

      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      expect(input).not.toHaveAttribute('data-highlighted');
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Rename' }).id,
      );
    });

    it('marks the input focus-visible when the menu is opened with a pointer', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root>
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

      await user.click(screen.getByRole('button', { name: 'Actions' }));

      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      expect(input).toHaveAttribute('data-highlighted');
    });

    it('keeps the input highlighted on a pointer open after keyboard interaction', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider autoHighlight="always">
          <Menu.Root>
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
      ));

      const trigger = screen.getByRole('button', { name: 'Actions' });

      await user.click(trigger);
      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      await waitFor(() => {
        expect(input).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole('menuitem', { name: 'Rename' }).id,
        );
      });
      expect(input).toHaveAttribute('data-highlighted');

      await user.keyboard('[ArrowDown]');
      expect(input).not.toHaveAttribute('data-highlighted');

      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });

      await user.click(trigger);
      const reopenedInput = await screen.findByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(reopenedInput).toHaveFocus();
      });
      await waitFor(() => {
        expect(reopenedInput).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole('menuitem', { name: 'Rename' }).id,
        );
      });
      expect(reopenedInput).toHaveAttribute('data-highlighted');
    });

    describe('prop: autoHighlight', () => {
      it('automatically highlights the first match after the user types', async () => {
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider autoHighlight>
            <Menu.Root defaultOpen>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.Item>Rename</Menu.Item>
                      <Menu.Item>Duplicate</Menu.Item>
                      <Menu.Item>Delete</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        expect(input).not.toHaveAttribute('aria-activedescendant');

        await user.type(input, 'd');

        const duplicate = screen.getByRole('menuitem', { name: 'Duplicate' });
        await waitFor(() => {
          expect(duplicate).toHaveAttribute('data-highlighted');
        });
        expect(input).toHaveAttribute('aria-activedescendant', duplicate.id);

        await user.type(input, 'el');

        const deleteItem = screen.getByRole('menuitem', { name: 'Delete' });
        await waitFor(() => {
          expect(deleteItem).toHaveAttribute('data-highlighted');
        });
        expect(input).toHaveAttribute('aria-activedescendant', deleteItem.id);
      });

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

      it('always highlights the first item when autoHighlight is "always"', async () => {
        render(() => (
          <Menu.FilterProvider autoHighlight="always">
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
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        const rename = screen.getByRole('menuitem', { name: 'Rename' });

        await waitFor(() => {
          expect(rename).toHaveAttribute('data-highlighted');
        });
        expect(input).toHaveAttribute('aria-activedescendant', rename.id);
      });

      it.each([true, 'always'] as const)(
        'keeps a highlight when typing does not change the trimmed query with autoHighlight=%s',
        async (autoHighlight) => {
          const user = userEvent.setup();
          render(() => (
            <Menu.FilterProvider autoHighlight={autoHighlight}>
              <Menu.Root open>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Input aria-label="Filter actions" />
                      <Menu.List>
                        <Menu.Item>Google Calendar</Menu.Item>
                        <Menu.Item>Google Chrome</Menu.Item>
                      </Menu.List>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </Menu.FilterProvider>
          ));

          const input = screen.getByRole('searchbox', { name: 'Filter actions' });
          await user.type(input, 'Google');

          const firstItem = screen.getByRole('menuitem', { name: 'Google Calendar' });
          await waitFor(() => {
            expect(firstItem).toHaveAttribute('data-highlighted');
          });

          await user.type(input, ' ');

          await waitFor(() => {
            expect(firstItem).toHaveAttribute('data-highlighted');
          });
          expect(input).toHaveAttribute('aria-activedescendant', firstItem.id);
        },
      );

      it.each([true, 'always'] as const)(
        'does not allow arrow navigation to escape when autoHighlight is %s',
        async (autoHighlight) => {
          const user = userEvent.setup();
          render(() => (
            <Menu.FilterProvider autoHighlight={autoHighlight}>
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
          ));

          const input = screen.getByRole('searchbox', { name: 'Filter actions' });
          if (autoHighlight === true) {
            await user.type(input, 'e');
          } else {
            input.focus();
            flush();
          }

          const firstItem = screen.getByRole('menuitem', { name: 'Rename' });
          await waitFor(() => {
            expect(firstItem).toHaveAttribute('data-highlighted');
          });

          await user.keyboard('[ArrowUp]');

          const lastItem = screen.getByRole('menuitem', { name: 'Delete' });
          await waitFor(() => {
            expect(lastItem).toHaveAttribute('data-highlighted');
          });
          expect(input).toHaveAttribute('aria-activedescendant', lastItem.id);

          await user.keyboard('[ArrowDown]');

          await waitFor(() => {
            expect(firstItem).toHaveAttribute('data-highlighted');
          });
          expect(input).toHaveAttribute('aria-activedescendant', firstItem.id);
        },
      );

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

      it('clears the automatic highlight when a typed query is cleared', async () => {
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider autoHighlight>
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
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        await user.type(input, 'del');
        await waitFor(() => {
          expect(input).toHaveAttribute('aria-activedescendant');
        });

        await user.clear(input);

        await waitFor(() => {
          expect(input).not.toHaveAttribute('aria-activedescendant');
        });
        expect(screen.getByRole('menuitem', { name: 'Rename' })).not.toHaveAttribute(
          'data-highlighted',
        );
      });

      it('clears a navigated highlight when Clear is pressed', async () => {
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider autoHighlight>
            <Menu.Root open>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.Clear aria-label="Clear filter" />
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

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        await user.type(input, 'e');
        await user.keyboard('[ArrowDown]');
        const deleteItem = screen.getByRole('menuitem', { name: 'Delete' });
        await waitFor(() => {
          expect(deleteItem).toHaveAttribute('data-highlighted');
        });

        await user.click(screen.getByLabelText('Clear filter'));

        await waitFor(() => {
          expect(input).not.toHaveAttribute('aria-activedescendant');
        });
        expect(deleteItem).not.toHaveAttribute('data-highlighted');
      });

      it('restores the first item when an always-highlighted query is cleared', async () => {
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider autoHighlight="always">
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
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        await user.type(input, 'del');
        const deleteItem = screen.getByRole('menuitem', { name: 'Delete' });
        await waitFor(() => {
          expect(deleteItem).toHaveAttribute('data-highlighted');
        });

        await user.clear(input);

        const rename = screen.getByRole('menuitem', { name: 'Rename' });
        await waitFor(() => {
          expect(rename).toHaveAttribute('data-highlighted');
        });
        expect(input).toHaveAttribute('aria-activedescendant', rename.id);
      });

      it('clears the highlight when no items match', async () => {
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider autoHighlight>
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
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        await user.type(input, 'missing');

        await waitFor(() => {
          expect(input).not.toHaveAttribute('aria-activedescendant');
        });
        expect(screen.queryAllByRole('menuitem')).toHaveLength(0);
      });

      it('continues keyboard navigation from the automatic highlight and activates it', async () => {
        const onDelete = vi.fn();
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider autoHighlight>
            <Menu.Root open>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.Item>Duplicate</Menu.Item>
                      <Menu.Item onClick={onDelete}>Delete</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </Menu.FilterProvider>
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        await user.type(input, 'd');
        await waitFor(() => {
          expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveAttribute(
            'data-highlighted',
          );
        });

        await user.keyboard('[ArrowDown][Enter]');

        expect(onDelete).toHaveBeenCalledTimes(1);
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

      it('preserves a pointer highlight when autoHighlight is "always"', async () => {
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider autoHighlight="always">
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
        ));

        const deleteItem = screen.getByRole('menuitem', { name: 'Delete' });
        await user.hover(deleteItem);

        await waitFor(() => {
          expect(deleteItem).toHaveAttribute('data-highlighted');
        });

        await user.unhover(deleteItem);

        expect(deleteItem).toHaveAttribute('data-highlighted');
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

      it('supports persistent always highlighting inside a filterable submenu', async () => {
        const user = userEvent.setup();
        render(() => (
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.FilterProvider autoHighlight="always">
                    <Menu.SubmenuRoot defaultOpen>
                      <Menu.SubmenuTrigger>Move to</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup>
                            <Menu.Input aria-label="Filter destinations" />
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
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter destinations' });
        const firstItem = screen.getByRole('menuitem', { name: 'Documents' });
        await waitFor(() => {
          expect(firstItem).toHaveAttribute('data-highlighted');
        });
        expect(input).toHaveAttribute('aria-activedescendant', firstItem.id);

        input.focus();
        flush();
        await user.keyboard('[ArrowUp]');

        const lastItem = screen.getByRole('menuitem', { name: 'Downloads' });
        await waitFor(() => {
          expect(lastItem).toHaveAttribute('data-highlighted');
        });
        expect(input).toHaveAttribute('aria-activedescendant', lastItem.id);
      });
    });

    it.skipIf(isJSDOM)(
      'does not highlight the first item while closing from the trigger with a pointer',
      async ({ onTestFinished }) => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
        onTestFinished(() => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        });

        const user = userEvent.setup();
        render(() => (
          <>
            <style>{`
              @keyframes filter-menu-pointer-close-test {
                to { opacity: 0; }
              }
              .filter-menu-pointer-close-test[data-ending-style] {
                animation: filter-menu-pointer-close-test 10s linear;
              }
            `}</style>
            <Menu.FilterProvider>
              <Menu.Root>
                <Menu.Trigger>Actions</Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup data-testid="popup" class="filter-menu-pointer-close-test">
                      <Menu.Input aria-label="Filter actions" />
                      <Menu.List>
                        <Menu.Item>Rename</Menu.Item>
                      </Menu.List>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </Menu.FilterProvider>
          </>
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

        // The exit runs for 10s, so re-check past the first frames of it.
        await waitSingleFrame();
        await waitSingleFrame();
        expect(input).not.toHaveAttribute('aria-activedescendant');
        expect(item).not.toHaveAttribute('data-highlighted');
      },
    );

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

      if (isJSDOM) {
        await user.tab();
      } else {
        const { userEvent: browserUser } = await import('vitest/browser');
        await browserUser.keyboard('[Tab]');
        flush();
      }

      await waitFor(() => {
        expect(screen.getByTestId('after')).toHaveFocus();
      });
    });

    it('uses the configured locale for default matching', async () => {
      render(() => (
        <Menu.FilterProvider defaultValue="ı" locale="tr">
          <Menu.Root open>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Istanbul</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Istanbul' })).toBeVisible();
      });
    });

    it('keeps Home and End as caret keys until an item is highlighted', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider defaultValue="rename">
          <Menu.Root open>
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

      const input = screen.getByRole<HTMLInputElement>('searchbox', {
        name: 'Filter actions',
      });
      await user.click(input);
      input.setSelectionRange(3, 3);

      await user.keyboard('[Home]');
      expect(input.selectionStart).toBe(0);
      expect(input).not.toHaveAttribute('aria-activedescendant');

      await user.keyboard('[End]');
      expect(input.selectionStart).toBe(input.value.length);
      expect(input).not.toHaveAttribute('aria-activedescendant');
    });

    it('keeps Home and End as caret keys while the input is empty', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root open>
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
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await user.click(input);

      await user.keyboard('[End]');
      expect(input).not.toHaveAttribute('aria-activedescendant');

      await user.keyboard('[Home]');
      expect(input).not.toHaveAttribute('aria-activedescendant');
    });

    it('keeps the caret keys while a query is highlighted automatically', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider autoHighlight>
          <Menu.Root open>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                    <Menu.Item>Remove</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Filter actions' });
      await user.click(input);
      await user.keyboard('rem');
      const remove = screen.getByRole('menuitem', { name: 'Remove' });
      await waitFor(() => {
        expect(input).toHaveAttribute('aria-activedescendant', remove.id);
      });

      await user.keyboard('[ArrowLeft]');
      expect(input.selectionStart).toBe(2);
      await user.keyboard('[Home]');
      expect(input.selectionStart).toBe(0);
      await user.keyboard('[ArrowRight]');
      expect(input.selectionStart).toBe(1);
      expect(input).toHaveAttribute('aria-activedescendant', remove.id);
    });

    it('keeps the caret keys after navigating to an item while the query is not empty', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root open>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                    <Menu.Item>Remove</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Filter actions' });
      await user.click(input);
      await user.keyboard('re[ArrowDown]');
      const rename = screen.getByRole('menuitem', { name: 'Rename' });
      expect(input).toHaveAttribute('aria-activedescendant', rename.id);

      await user.keyboard('[ArrowLeft]');
      expect(input.selectionStart).toBe(1);
      await user.keyboard('[End]');
      expect(input.selectionStart).toBe(2);
      expect(input).toHaveAttribute('aria-activedescendant', rename.id);
    });

    describe('cross-axis arrow keys with a query', () => {
      function SubmenuTest() {
        return (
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
                          <Menu.SubmenuTrigger>Move to folder</Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
                              <Menu.Popup>
                                <Menu.Input aria-label="Filter folders" />
                                <Menu.List>
                                  <Menu.Item>Archive</Menu.Item>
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

      it('opens the highlighted submenu with ArrowRight only from the end of the text', async () => {
        const user = userEvent.setup();
        render(() => <SubmenuTest />);

        const input = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Filter actions' });
        await user.click(input);
        await user.keyboard('mo[ArrowDown]');
        const trigger = screen.getByRole('menuitem', { name: 'Move to folder' });
        expect(input).toHaveAttribute('aria-activedescendant', trigger.id);
        input.setSelectionRange(1, 1);

        await user.keyboard('[ArrowRight]');
        expect(input.selectionStart).toBe(2);
        expect(trigger).toHaveAttribute('aria-expanded', 'false');

        await user.keyboard('[ArrowRight]');
        const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
        await waitFor(() => {
          expect(submenuInput).toHaveFocus();
        });
      });

      it('closes the submenu with ArrowLeft only from the start of the text', async () => {
        const user = userEvent.setup();
        render(() => <SubmenuTest />);

        const parentInput = screen.getByRole('searchbox', { name: 'Filter actions' });
        await user.click(parentInput);
        await user.keyboard('[ArrowDown][ArrowRight]');
        const submenuInput = await screen.findByRole<HTMLInputElement>('searchbox', {
          name: 'Filter folders',
        });
        await waitFor(() => {
          expect(submenuInput).toHaveFocus();
        });
        await user.keyboard('ar');

        await user.keyboard('[ArrowLeft][ArrowLeft]');
        expect(submenuInput.selectionStart).toBe(0);
        expect(submenuInput).toHaveFocus();

        await user.keyboard('[ArrowLeft]');
        await waitFor(() => {
          expect(screen.queryByRole('searchbox', { name: 'Filter folders' })).toBe(null);
        });
        expect(parentInput).toHaveFocus();
      });
    });

    it('uses Home and End for list navigation after an item is highlighted', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root open>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                    <Menu.Item>Duplicate</Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      const items = screen.getAllByRole('menuitem');
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      await user.keyboard('[ArrowDown][ArrowDown]');

      await user.keyboard('[Home]');
      expect(input).toHaveAttribute('aria-activedescendant', items[0]?.id);

      await user.keyboard('[End]');
      expect(input).toHaveAttribute('aria-activedescendant', items[2]?.id);
    });

    it('hides a group, label included, when the query filters out all of its items', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root open>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Group data-testid="file-group">
                      <Menu.GroupLabel>File</Menu.GroupLabel>
                      <Menu.Item>Save</Menu.Item>
                    </Menu.Group>
                    <Menu.Group data-testid="manage-group">
                      <Menu.GroupLabel>Manage</Menu.GroupLabel>
                      <Menu.Item>Rename</Menu.Item>
                    </Menu.Group>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      await user.type(input, 'ren');
      await user.keyboard('[ArrowDown]');

      await waitFor(() => {
        expect(screen.getByTestId('file-group')).not.toBeVisible();
      });
      expect(screen.getByTestId('manage-group')).toBeVisible();
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();

      await user.clear(input);

      await waitFor(() => {
        expect(screen.getByTestId('file-group')).toBeVisible();
      });
    });

    it('closes a filterable submenu and moves focus to the next element when tabbing forward', async () => {
      const user = userEvent.setup();
      render(() => (
        <div>
          <input />
          <Menu.FilterProvider>
            <Menu.Root defaultOpen modal={false}>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.FilterProvider>
                        <Menu.SubmenuRoot>
                          <Menu.SubmenuTrigger>Share</Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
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
          <input data-testid="after" />
        </div>
      ));

      const parentInput = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });

      await user.keyboard('[ArrowDown][ArrowRight]');

      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter sharing options' });
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      await user.tab();

      await waitFor(() => {
        expect(screen.getByTestId('after')).toHaveFocus();
      });
      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter actions' })).toBe(null);
      });
    });

    it('closes a pointer-opened filterable submenu and moves focus forward when tabbing', async ({
      onTestFinished,
    }) => {
      // Exit transitions keep the closing popups mounted while focus relocates.
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      onTestFinished(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
      });

      const user = userEvent.setup();
      render(() => (
        <div>
          <style>{`
            .filter-popup { transition: opacity 50ms; opacity: 1; }
            .filter-popup[data-ending-style] { opacity: 0; }
          `}</style>
          <input />
          <Menu.FilterProvider>
            <Menu.Root modal={false}>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup class="filter-popup">
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.FilterProvider>
                        <Menu.SubmenuRoot>
                          <Menu.SubmenuTrigger openOnHover={false}>Share</Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
                              <Menu.Popup class="filter-popup">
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
          <input data-testid="after" />
        </div>
      ));

      await user.click(screen.getByRole('button', { name: 'Actions' }));

      const submenuTrigger = await screen.findByRole('menuitem', { name: 'Share' });
      await user.click(submenuTrigger);

      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter sharing options' });
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      await user.tab();

      await waitFor(() => {
        expect(screen.getByTestId('after')).toHaveFocus();
      });
      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter actions' })).toBe(null);
      });
    });

    it('focuses a click-opened filterable submenu input so typing filters the submenu', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger openOnHover={false}>Share</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Input aria-label="Filter sharing options" />
                              <Menu.List>
                                <Menu.Item>Email</Menu.Item>
                                <Menu.Item>Link</Menu.Item>
                              </Menu.List>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.SubmenuRoot>
                    </Menu.FilterProvider>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      await user.click(screen.getByRole('button', { name: 'Actions' }));

      const submenuTrigger = await screen.findByRole('menuitem', { name: 'Share' });
      await user.click(submenuTrigger);

      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter sharing options' });
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      await user.keyboard('em');

      expect(submenuInput).toHaveValue('em');
      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Link' })).toBe(null);
      });
      expect(screen.getByRole('menuitem', { name: 'Email' })).toBeVisible();
      // The parent list did not filter: its own items are all still present.
      expect(screen.getByRole('menuitem', { name: 'Share' })).toBeVisible();
      expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
    });

    // Only the submenu filters here; the outer menu is an ordinary one.
    function FilterableSubmenu({ portalled = true }: { portalled?: boolean }) {
      const SubmenuPortal = portalled
        ? Menu.Portal
        : (fragmentProps: { children?: JSX.Element }) => <>{fragmentProps.children}</>;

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
                    <SubmenuPortal>
                      <Menu.Positioner>
                        <Menu.Popup>
                          <Menu.Input aria-label="Filter folders" />
                          <Menu.List>
                            <Menu.Item>Documents</Menu.Item>
                            <Menu.Item>Downloads</Menu.Item>
                          </Menu.List>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </SubmenuPortal>
                  </Menu.SubmenuRoot>
                </Menu.FilterProvider>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      );
    }

    function ParentNavigationMenu(props: { loopFocus: boolean; triggerLast?: boolean }) {
      const submenu = () => (
        <Menu.FilterProvider>
          <Menu.SubmenuRoot>
            <Menu.SubmenuTrigger>Move to folder</Menu.SubmenuTrigger>
          </Menu.SubmenuRoot>
        </Menu.FilterProvider>
      );

      return (
        <Menu.Root defaultOpen loopFocus={props.loopFocus}>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                {!props.triggerLast && submenu()}
                <Menu.Item disabled>Disabled</Menu.Item>
                <Menu.Item>Next</Menu.Item>
                {props.triggerLast && submenu()}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      );
    }

    it('uses dialog semantics for a filterable submenu', async () => {
      const user = userEvent.setup();
      render(() => <FilterableSubmenu />);
      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });

      expect(submenuTrigger).toHaveAttribute('aria-haspopup', 'dialog');

      await user.hover(submenuTrigger);

      const popup = await screen.findByRole('dialog');
      expect(submenuTrigger).toHaveAttribute('aria-controls', popup.id);
      expect(popup).toHaveAttribute('aria-labelledby', submenuTrigger.id);
    });

    it('lets the ordinary parent menu own its main-axis navigation keys', async () => {
      const user = userEvent.setup();
      render(() => <FilterableSubmenu />);
      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });

      submenuTrigger.focus();
      flush();
      await user.keyboard('[ArrowUp]');

      expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
      expect(screen.queryByRole('dialog')).toBe(null);
    });

    it('keeps disabled parent items reachable during main-axis navigation', async () => {
      const user = userEvent.setup();
      render(() => <ParentNavigationMenu loopFocus />);
      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });

      submenuTrigger.focus();
      flush();
      await user.keyboard('[ArrowDown]');

      // The parent menu passes `disabledIndices: EMPTY_ARRAY` to `useListNavigation`, so its own
      // items land on `aria-disabled` neighbours. Arrowing off this trigger must match.
      expect(screen.getByRole('menuitem', { name: 'Disabled' })).toHaveFocus();
    });

    it('wraps parent navigation when loopFocus is enabled', async () => {
      const user = userEvent.setup();
      render(() => <ParentNavigationMenu loopFocus triggerLast />);
      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });

      submenuTrigger.focus();
      flush();
      await user.keyboard('[ArrowDown]');

      // The trigger is last, so this wraps to the first item, which is the disabled one.
      expect(screen.getByRole('menuitem', { name: 'Disabled' })).toHaveFocus();
    });

    it('stops parent navigation at the boundary when loopFocus is disabled', async () => {
      const user = userEvent.setup();
      render(() => <ParentNavigationMenu loopFocus={false} triggerLast />);
      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });

      submenuTrigger.focus();
      flush();
      await user.keyboard('[ArrowDown]');

      expect(submenuTrigger).toHaveFocus();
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

    it.skipIf(isJSDOM)(
      'keeps submenu filtering updated during the exit transition',
      async ({ onTestFinished }) => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
        onTestFinished(() => {
          globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
        });

        const [open, setOpen] = signal(true);
        const [items, setItems] = signal(['Apple', 'Banana']);
        const addApricot = () => setItems((currentItems) => [...currentItems, 'Apricot']);
        const closeSubmenu = () => setOpen(false);

        const user = userEvent.setup();
        render(() => (
          <>
            <style>{`
              @keyframes filter-menu-close-test {
                to { opacity: 0; }
              }
              .filter-menu-close-test[data-ending-style] {
                animation: filter-menu-close-test 10s linear;
              }
            `}</style>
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
                            <Menu.Popup data-testid="popup" class="filter-menu-close-test">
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
          </>
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter fruit' });
        await user.click(input);
        await user.type(input, 'ap');
        await waitFor(() => {
          expect(input).toHaveValue('ap');
        });
        closeSubmenu();
        flush();

        const popup = screen.getByTestId('popup');
        await waitFor(() => {
          expect(popup).toHaveAttribute('data-ending-style');
        });
        expect(input).toHaveValue('ap');
        addApricot();
        flush();
        await waitFor(() => {
          expect(screen.getByRole('menuitem', { name: 'Apricot' })).toBeVisible();
        });
        expect(screen.queryByRole('menuitem', { name: 'Banana' })).toBe(null);

        popup.getAnimations().forEach((animation) => animation.finish());
        await waitFor(() => {
          expect(screen.queryByTestId('popup')).toBe(null);
        });

        await user.click(screen.getByRole('menuitem', { name: 'Fruit' }));
        expect(await screen.findByRole('searchbox', { name: 'Filter fruit' })).toHaveValue('');
        // Solid: the item can render before the reopened positioner is positioned (it stays at
        // `opacity: 0` until then); React's `act` around the click settles both.
        const banana = await screen.findByRole('menuitem', { name: 'Banana' });
        await waitFor(() => {
          expect(banana).toBeVisible();
        });
      },
    );

    it('leaves the uncontrolled query and visible items unchanged when a change is canceled', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider
          defaultValue="app"
          onValueChange={(_, eventDetails) => eventDetails.cancel()}
        >
          <Menu.Root open>
            <Menu.Trigger>Fruit</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter fruit" />
                  <Menu.Clear aria-label="Clear filter" />
                  <Menu.List>
                    <Menu.Item>Apple</Menu.Item>
                    <Menu.Item>Banana</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = await screen.findByRole('searchbox', { name: 'Filter fruit' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(input).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole('menuitem', { name: 'Apple' }).id,
        );
      });

      expect(input).toHaveValue('app');
      expect(screen.getByRole('menuitem', { name: 'Apple' })).toBeVisible();
      expect(screen.queryByRole('menuitem', { name: 'Banana' })).toBe(null);

      // Typing is rejected.
      await user.type(input, 'x', { skipClick: true });

      expect(input).toHaveValue('app');
      expect(screen.getByRole('menuitem', { name: 'Apple' })).toBeVisible();
      expect(screen.queryByRole('menuitem', { name: 'Banana' })).toBe(null);
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Apple' }).id,
      );

      // Clearing is rejected.
      await user.click(screen.getByLabelText('Clear filter'));

      expect(input).toHaveValue('app');
      expect(screen.getByRole('menuitem', { name: 'Apple' })).toBeVisible();
      expect(screen.queryByRole('menuitem', { name: 'Banana' })).toBe(null);
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Apple' }).id,
      );
    });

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

    it('releases a popup id override when the prop is removed', async () => {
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

    it.skipIf(isJSDOM)('focuses the input when a filterable submenu opens with the keyboard', async () => {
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

    it('opens a virtually focused submenu with the keyboard', async () => {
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
                    <Menu.Item>Delete</Menu.Item>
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
      expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);

      await user.keyboard('[ArrowRight]');

      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });
      expect(submenuInput).not.toHaveAttribute('data-highlighted');
      expect(submenuInput).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Documents' }).id,
      );
      expect(parentInput).not.toHaveAttribute('aria-activedescendant');

      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });
      expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);

      await user.keyboard('[ArrowDown]');

      const nextItem = screen.getByRole('menuitem', { name: 'Delete' });
      expect(parentInput).toHaveAttribute('aria-activedescendant', nextItem.id);
    });

    it.each([false, true])(
      'keeps cross-axis keys as caret keys while the submenu query is not empty (autoHighlight: %s)',
      async (autoHighlight) => {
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
                      <Menu.FilterProvider autoHighlight={autoHighlight}>
                        <Menu.SubmenuRoot>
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
        ));

        const parentInput = screen.getByRole('searchbox', { name: 'Filter actions' });
        await waitFor(() => {
          expect(parentInput).toHaveFocus();
        });

        await user.keyboard('[ArrowDown][ArrowRight]');

        const submenuInput = await screen.findByRole<HTMLInputElement>('searchbox', {
          name: 'Filter folders',
        });
        await waitFor(() => {
          expect(submenuInput).toHaveFocus();
        });

        await user.keyboard('doc');
        expect(submenuInput).toHaveValue('doc');

        // Editing the query must not leave the submenu; the caret moves instead.
        await user.keyboard('[ArrowLeft]');

        expect(submenuInput).toHaveFocus();
        expect(submenuInput.selectionStart).toBe(2);
        expect(submenuInput).toHaveValue('doc');
      },
    );

    it('uses RTL cross-axis keys to enter and leave a filterable submenu', async () => {
      const user = userEvent.setup();
      render(() => (
        <DirectionProvider direction="rtl">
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
        </DirectionProvider>
      ));

      const parentInput = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });

      await user.keyboard('[ArrowDown][ArrowLeft]');

      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      fireEvent.mouseMove(submenuInput);
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      await user.keyboard('[ArrowRight]');

      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter folders' })).toBe(null);
      });
      expect(parentInput).toHaveFocus();
      expect(parentInput).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Move to folder' }).id,
      );
    });

    it('returns virtual focus to the parent input on Escape and resumes filtering', async () => {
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
                    <Menu.Item>Rename</Menu.Item>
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

      await user.keyboard('[ArrowDown][ArrowRight]');

      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      fireEvent.mouseMove(submenuInput);
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      await user.keyboard('[Escape]');

      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });
      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });
      expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);

      await user.type(parentInput, 'ren');

      expect(parentInput).toHaveValue('ren');
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
      expect(screen.queryByRole('menuitem', { name: 'Move to folder' })).toBe(null);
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

    it('opens a submenu from a filterable submenu input', async () => {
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
                        <Menu.SubmenuTrigger>Move to folder</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Input aria-label="Filter folders" />
                              <Menu.List>
                                <Menu.SubmenuRoot>
                                  <Menu.SubmenuTrigger>More folders</Menu.SubmenuTrigger>
                                  <Menu.Portal>
                                    <Menu.Positioner>
                                      <Menu.Popup>
                                        <Menu.Item>Archive</Menu.Item>
                                      </Menu.Popup>
                                    </Menu.Positioner>
                                  </Menu.Portal>
                                </Menu.SubmenuRoot>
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

      await user.keyboard('[ArrowDown][ArrowRight]');

      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });
      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      fireEvent.mouseMove(submenuInput);
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      const nestedTrigger = screen.getByRole('menuitem', { name: 'More folders' });
      expect(submenuInput).toHaveAttribute('aria-activedescendant', nestedTrigger.id);

      await user.keyboard('[ArrowRight]');

      const nestedItem = await screen.findByRole('menuitem', { name: 'Archive' });
      await waitFor(() => {
        expect(nestedItem).toHaveFocus();
      });

      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });
      await waitFor(() => {
        expect(submenuInput).toHaveAttribute('aria-activedescendant', nestedTrigger.id);
      });

      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });
      await waitFor(() => {
        expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);
      });
    });

    it('opens a virtually focused submenu with Enter from the input', async () => {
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
                        <Menu.SubmenuTrigger>Share</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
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
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const parentInput = screen.getByRole('searchbox', { name: 'Filter actions' });
      const submenuTrigger = screen.getByRole('menuitem', { name: 'Share' });
      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);
      });

      await user.keyboard('[Enter]');

      const submenuInput = screen.getByRole('searchbox', { name: 'Filter sharing options' });
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });
      expect(parentInput).not.toHaveAttribute('aria-activedescendant');

      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });
      expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);

      await user.keyboard('[ArrowDown]');

      const nextItem = screen.getByRole('menuitem', { name: 'Delete' });
      expect(parentInput).toHaveAttribute('aria-activedescendant', nextItem.id);
    });

    it('does not reopen a stale submenu with a cross-axis key', async () => {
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
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger>Share</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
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
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger>Export</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Input aria-label="Filter export options" />
                              <Menu.List>
                                <Menu.Item>PDF</Menu.Item>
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

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.keyboard('[ArrowDown][ArrowDown][ArrowRight]');
      await waitFor(() => {
        expect(screen.getByRole('searchbox', { name: 'Filter sharing options' })).toHaveFocus();
      });

      await user.keyboard('[Escape]');
      const shareTrigger = screen.getByRole('menuitem', { name: 'Share' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      expect(input).toHaveAttribute('aria-activedescendant', shareTrigger.id);

      await user.keyboard('[ArrowUp]');
      const item = screen.getByRole('menuitem', { name: 'Rename' });
      expect(input).toHaveFocus();
      expect(input).toHaveAttribute('aria-activedescendant', item.id);

      await user.keyboard('[ArrowRight]');
      expect(screen.queryByRole('searchbox', { name: 'Filter sharing options' })).toBe(null);

      await user.keyboard('[ArrowDown][ArrowDown][ArrowRight]');
      expect(screen.queryByRole('searchbox', { name: 'Filter sharing options' })).toBe(null);
      await waitFor(() => {
        expect(screen.getByRole('searchbox', { name: 'Filter export options' })).toHaveFocus();
      });
    });

    it.skipIf(isJSDOM)('moves focus into the submenu input once the pointer enters it', async () => {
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

    it('closes a hover-opened submenu from a virtually focused parent', async () => {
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

      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      fireEvent.mouseMove(submenuInput);
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });
      expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);

      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter folders' })).toBe(null);
      });
      await waitFor(() => {
        expect(parentInput).toHaveFocus();
      });
      expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);
    });

    it('focuses the first item when entering a hover-opened submenu from a filterable menu', async () => {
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
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger delay={0}>Move to folder</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup>
                            <Menu.Item>Documents</Menu.Item>
                            <Menu.Item>Downloads</Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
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

      const firstItem = await screen.findByRole('menuitem', { name: 'Documents' });
      // Focus moves are scheduled in a frame, so let one pass before asserting it never happens.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      flush();
      expect(parentInput).toHaveFocus();

      await user.keyboard('[ArrowRight]');

      await waitFor(() => {
        expect(firstItem).toHaveFocus();
      });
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

      if (isJSDOM) {
        Object.defineProperty(list, 'scrollTo', {
          configurable: true,
          value: vi.fn(),
        });
      }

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

    it('does not activate the highlighted item when Enter commits an IME composition', async () => {
      const onClick = vi.fn();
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
                    <Menu.Item onClick={onClick}>Rename</Menu.Item>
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
      await user.keyboard('[ArrowDown]');
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Rename' }).id,
      );

      fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, which: 229 });

      expect(onClick).not.toHaveBeenCalled();
    });

    it('does not forward submenu navigation keys while composing text', async () => {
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
                        <Menu.SubmenuTrigger openOnHover={false}>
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

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');

      fireEvent.keyDown(input, {
        key: 'ArrowRight',
        // React derives SyntheticEvent.which from the native keyCode.
        keyCode: 229,
        which: 229,
      });

      expect(screen.queryByRole('searchbox', { name: 'Filter folders' })).toBe(null);
    });

    it('disables filter controls when the root is disabled', async () => {
      render(() => (
        <Menu.FilterProvider defaultValue="a">
          <Menu.Root open disabled>
            <Menu.Trigger>Fruit</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter fruit" />
                  <Menu.Clear aria-label="Clear filter" />
                  <Menu.List>
                    <Menu.Item>Apple</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      expect(screen.getByRole('searchbox', { name: 'Filter fruit' })).toBeDisabled();
      expect(screen.getByLabelText('Clear filter')).toBeDisabled();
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

    it('filters a non-filterable submenu trigger from a filterable parent', async () => {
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
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger>Move to folder</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Item>Documents</Menu.Item>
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

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await user.type(input, 'rename');
      await user.keyboard('[ArrowDown]');

      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
      expect(screen.queryByRole('menuitem', { name: 'Move to folder' })).toBe(null);
    });

    it('keeps a submenu trigger visible when the query matches its label', async () => {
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
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger>Move to folder</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Item>Documents</Menu.Item>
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

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await user.type(input, 'move');

      expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
      expect(screen.getByRole('menuitem', { name: 'Move to folder' })).toBeVisible();
    });

    it('matches a submenu trigger on its label', async () => {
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
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger label="Move to directory">
                          Move to folder
                        </Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup>
                              <Menu.Item>Documents</Menu.Item>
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

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await user.type(input, 'directory');

      expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
      expect(screen.getByRole('menuitem', { name: 'Move to folder' })).toBeVisible();
    });

    it('filters a Menu.SubmenuTrigger used inside a plain submenu root', async () => {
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
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger>Move to folder</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup>
                            <Menu.Item>Documents</Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await user.type(input, 'rename');

      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
      expect(screen.queryByRole('menuitem', { name: 'Move to folder' })).toBe(null);

      await user.clear(input);
      await user.type(input, 'move');

      expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
      expect(screen.getByRole('menuitem', { name: 'Move to folder' })).toBeVisible();
    });

    it('keeps plain menu items and submenu triggers out of the tab order in a filterable list', async () => {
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
                    <Menu.Item>Plain item</Menu.Item>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger delay={0}>More folders</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup>
                            <Menu.Item>Archive</Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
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

      // Virtual navigation keeps DOM focus on the input even for highlighted plain items.
      const plainItem = screen.getByRole('menuitem', { name: 'Plain item' });
      expect(plainItem).toHaveAttribute('tabindex', '-1');
      // `aria-expanded` is only valid on an item that owns a popup.
      expect(plainItem).not.toHaveAttribute('aria-expanded');
      const submenuTrigger = screen.getByRole('menuitem', { name: 'More folders' });
      expect(submenuTrigger).toHaveAttribute('tabindex', '-1');
      expect(submenuTrigger).toHaveAttribute('aria-expanded', 'false');
      expect(input).toHaveFocus();
    });

    it('retains the parent highlight when a submenu opens from a pointer', async () => {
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

      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });
      await user.hover(submenuTrigger);

      await screen.findByRole('searchbox', { name: 'Filter folders' });
      expect(parentInput).toHaveAttribute('aria-activedescendant', submenuTrigger.id);
    });

    it('closes the submenu when the query filters out its trigger', async () => {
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

      await user.hover(screen.getByRole('menuitem', { name: 'Move to folder' }));
      await screen.findByRole('searchbox', { name: 'Filter folders' });

      // The parent input still holds DOM focus, so the query can change while the submenu is open.
      await user.type(parentInput, 'rename');

      expect(screen.queryByRole('menuitem', { name: 'Move to folder' })).toBe(null);
      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter folders' })).toBe(null);
      });
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    });

    it('keeps an open submenu trigger mounted when its filter close is canceled', async () => {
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
                    <Menu.Group>
                      <Menu.FilterProvider>
                        <Menu.SubmenuRoot
                          open
                          onOpenChange={(open, details) => {
                            if (!open) {
                              details.cancel();
                            }
                          }}
                        >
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
                    </Menu.Group>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const parentInput = screen.getByRole('searchbox', { name: 'Filter actions' });
      await screen.findByRole('searchbox', { name: 'Filter folders' });

      await user.type(parentInput, 'zzz');

      // The query really ran: it matches nothing, so only the canceled submenu trigger survives.
      expect(parentInput).toHaveValue('zzz');
      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
      });

      expect(screen.getByRole('menuitem', { name: 'Move to folder' })).toBeVisible();
      expect(screen.getByRole('searchbox', { name: 'Filter folders' })).toBeVisible();
    });

    it('filters each menu item variant without changing its role', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider defaultValue="banana">
          <Menu.Root open>
            <Menu.Trigger>Fruit</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter fruit" />
                  <Menu.List>
                    <Menu.Item>Apple</Menu.Item>
                    <Menu.CheckboxItem>Banana</Menu.CheckboxItem>
                    <Menu.RadioGroup>
                      <Menu.RadioItem value="cherry">Cherry</Menu.RadioItem>
                    </Menu.RadioGroup>
                    <Menu.LinkItem href="#date">Date</Menu.LinkItem>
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

      expect(screen.getByRole('menuitemcheckbox', { name: 'Banana' })).not.toHaveAttribute(
        'aria-expanded',
      );
      expect(screen.queryByRole('menuitem', { name: 'Apple' })).toBe(null);

      await user.clear(input);
      await user.type(input, 'cherry');
      await user.keyboard('[ArrowDown]');

      expect(screen.getByRole('menuitemradio', { name: 'Cherry' })).not.toHaveAttribute(
        'aria-expanded',
      );
      expect(screen.queryByRole('menuitemcheckbox', { name: 'Banana' })).toBe(null);

      await user.clear(input);
      await user.type(input, 'date');
      await user.keyboard('[ArrowDown]');

      expect(screen.getByRole('menuitem', { name: 'Date' })).not.toHaveAttribute('aria-expanded');
      expect(screen.queryByRole('menuitemradio', { name: 'Cherry' })).toBe(null);
    });

    it('preserves uncontrolled checkbox state while the item is filtered out', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter settings" />
                  <Menu.List>
                    <Menu.CheckboxItem defaultChecked>Show details</Menu.CheckboxItem>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter settings' });
      const checkbox = screen.getByRole('menuitemcheckbox', { name: 'Show details' });
      await user.click(checkbox);
      expect(checkbox).toHaveAttribute('aria-checked', 'false');

      await user.type(input, 'rename');
      expect(screen.queryByRole('menuitemcheckbox', { name: 'Show details' })).toBe(null);

      await user.clear(input);
      expect(screen.getByRole('menuitemcheckbox', { name: 'Show details' })).toHaveAttribute(
        'aria-checked',
        'false',
      );
    });
  });

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('keyboard navigation', () => {
    function KeyboardNavigationMenu() {
      return (
        <Menu.FilterProvider>
          <Menu.Root>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                    <Menu.Item>Duplicate</Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      );
    }

    async function openWithKeyboard(user: ReturnType<typeof userEvent.setup>) {
      const trigger = screen.getByRole('button', { name: 'Actions' });
      trigger.focus();
      flush();
      await user.keyboard('[Enter]');
      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      // The popup hands focus to the input asynchronously, so keys pressed before it lands
      // reach the body instead.
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      return input;
    }

    it('walks the list with the arrow keys and releases the highlight at the end', async () => {
      const user = userEvent.setup();
      render(() => <KeyboardNavigationMenu />);
      const input = await openWithKeyboard(user);

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveAttribute(
          'data-highlighted',
        );
      });
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Rename' }).id,
      );

      await user.keyboard('[ArrowDown][ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute(
          'data-highlighted',
        );
      });

      // Past the last item the highlight is released back to the input, matching Combobox.
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(input).not.toHaveAttribute('aria-activedescendant');
      });

      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveAttribute(
          'data-highlighted',
        );
      });
    });

    it('starts navigation from the top again after closing and reopening', async () => {
      const user = userEvent.setup();
      render(() => <KeyboardNavigationMenu />);
      await openWithKeyboard(user);

      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveAttribute(
          'data-highlighted',
        );
      });

      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });

      const reopenedInput = await openWithKeyboard(user);
      expect(reopenedInput).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Rename' }).id,
      );
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveAttribute(
          'data-highlighted',
        );
      });
      expect(screen.getByRole('menuitem', { name: 'Duplicate' })).not.toHaveAttribute(
        'data-highlighted',
      );
    });

    it('keeps the highlight index in step with the highlighted item after the input is refocused', async () => {
      const user = userEvent.setup();
      render(() => <KeyboardNavigationMenu />);
      const input = await openWithKeyboard(user);

      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveAttribute(
          'data-highlighted',
        );
      });

      // Refocusing the input keeps the highlight, and list navigation must keep its cursor on
      // the same item. If the two drift apart, the next arrow key moves from the wrong position.
      input.blur();
        input.focus();
      flush();

      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Duplicate' }).id,
      );

      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute(
          'data-highlighted',
        );
      });
    });

    it('resets the highlight when the query changes and rebuilds it from the first match', async () => {
      const user = userEvent.setup();
      render(() => <KeyboardNavigationMenu />);
      const input = await openWithKeyboard(user);

      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveAttribute(
          'data-highlighted',
        );
      });

      await user.type(input, 'e');
      await waitFor(() => {
        expect(input).not.toHaveAttribute('aria-activedescendant');
      });

      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveAttribute(
          'data-highlighted',
        );
      });
    });
  });

  describe('typeahead', () => {
    it('does not move the highlight while typing into the input', async () => {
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
                    <Menu.Item>Duplicate</Menu.Item>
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

      await user.keyboard('d');
      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
      });
      expect(input).not.toHaveAttribute('aria-activedescendant');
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

  it('preserves input focus on item presses', async () => {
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

    const item = screen.getByRole('menuitem', { name: 'Rename' });
    const itemMouseDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    item.dispatchEvent(itemMouseDown);
    flush();

    expect(itemMouseDown.defaultPrevented).toBe(true);
  });

  it('returns focus to the input with the RTL submenu close key', async () => {
    render(() => (
      <DirectionProvider direction="rtl">
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <button type="button">Auxiliary action</button>
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      </DirectionProvider>
    ));

    const input = screen.getByRole('searchbox', { name: 'Filter actions' });
    const auxiliaryAction = screen.getByRole('button', { name: 'Auxiliary action' });
    auxiliaryAction.focus();
    flush();

    fireEvent.keyDown(auxiliaryAction, { key: 'ArrowRight' });

    expect(input).toHaveFocus();
  });

  it('releases the highlight when the query is cleared', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root defaultOpen>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter actions" />
                <Menu.Clear aria-label="Clear filter" />
                <Menu.List>
                  <Menu.Item onClick={onClick}>Apple</Menu.Item>
                  <Menu.Item>Banana</Menu.Item>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    const input = screen.getByRole('searchbox', { name: 'Filter actions' });
    await user.type(input, 'ban');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Apple' })).toBe(null);
    });

    // Banana is now index 0.
    await user.keyboard('[ArrowDown]');
    expect(input).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('menuitem', { name: 'Banana' }).id,
    );

    await user.click(screen.getByLabelText('Clear filter'));

    // Apple takes index 0 back, so a kept highlight would activate the wrong item.
    await waitFor(() => {
      expect(input).not.toHaveAttribute('aria-activedescendant');
    });
    await user.keyboard('[Enter]');
    expect(onClick).toHaveBeenCalledTimes(0);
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

  it('renders Empty when no items are registered at all', async () => {
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root defaultOpen>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter actions" />
                <Menu.Empty>No actions found</Menu.Empty>
                <Menu.List />
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    await waitFor(() => {
      expect(screen.getByText('No actions found')).toBeInTheDocument();
    });
  });

  it('keeps a group with no registered items visible while filtering', async () => {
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
                  <Menu.Group>
                    <Menu.GroupLabel>Empty section</Menu.GroupLabel>
                  </Menu.Group>
                  <Menu.Item>Rename</Menu.Item>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'ren');

    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    });
    expect(screen.getByText('Empty section')).toBeVisible();
  });

  // Skipped: a documented Solid deviation (see `useFilterDropdownItem.ts`): a filtered-out item
  // keeps the text it last rendered, because reading its Solid `children` would create their DOM.
  it('re-filters an item whose rendered text changes while it is hidden', async () => {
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

  it('preserves modifiers when the input activates a link item', async () => {
    const onClick = vi.fn((event: MouseEvent) => event.preventDefault());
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
                  <Menu.LinkItem href="#docs" onClick={onClick}>
                    Docs
                  </Menu.LinkItem>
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
    await user.keyboard('[ArrowDown]{Control>}[Enter]{/Control}');

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0]).toHaveProperty('ctrlKey', true);
  });

  it('leaves modified editing keys to the input while an item is highlighted', async () => {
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
                  <Menu.Item>Duplicate</Menu.Item>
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

    await user.keyboard('[ArrowDown]');
    const rename = screen.getByRole('menuitem', { name: 'Rename' });
    await waitFor(() => {
      expect(input).toHaveAttribute('aria-activedescendant', rename.id);
    });

    // `fireEvent` returns `false` when a handler called `preventDefault`, which would break the
    // browser-native selection and word/boundary movement these shortcuts perform.
    expect(fireEvent.keyDown(input, { key: 'ArrowDown', shiftKey: true })).toBe(true);
    expect(input).toHaveAttribute('aria-activedescendant', rename.id);

    expect(fireEvent.keyDown(input, { key: 'ArrowLeft', shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'ArrowRight', altKey: true })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'Home', metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'End', shiftKey: true })).toBe(true);
    expect(input).toHaveAttribute('aria-activedescendant', rename.id);
  });

  it('does not open a highlighted submenu with a modified cross-axis key from the input', async () => {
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
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger delay={0}>Share</Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner>
                        <Menu.Popup data-testid="submenu-list">
                          <Menu.Item>Email</Menu.Item>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.SubmenuRoot>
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

    await user.keyboard('[ArrowDown]');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Share' })).toHaveAttribute('data-highlighted');
    });

    fireEvent.keyDown(input, { key: 'ArrowRight', metaKey: true });
    expect(screen.queryByTestId('submenu-list')).toBe(null);

    await user.keyboard('[ArrowRight]');
    await screen.findByTestId('submenu-list');
  });

  it('calls onOpenChangeComplete when the menu opens and closes', async () => {
    const onOpenChangeComplete = vi.fn();
    const user = userEvent.setup();
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root onOpenChangeComplete={onOpenChangeComplete}>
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

    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await waitFor(() => {
      expect(onOpenChangeComplete).toHaveBeenCalledWith(true);
    });

    await user.keyboard('[Escape]');
    await waitFor(() => {
      expect(onOpenChangeComplete).toHaveBeenCalledWith(false);
    });
  });

  it('does not seed a highlight when the trigger regains focus while open', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root>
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

    const trigger = screen.getByRole('button', { name: 'Actions' });
    await user.click(trigger);
    const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });

    // Safari focuses the trigger on mousedown before the closing click lands.
    trigger.focus();
    flush();

    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(trigger).not.toHaveAttribute('aria-activedescendant');
    expect(screen.getByRole('menuitem', { name: 'Rename' })).not.toHaveAttribute(
      'data-highlighted',
    );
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

  it('prefers the label prop over rendered text for matching', async () => {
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
                  <Menu.Item label="Apple">Fruit one</Menu.Item>
                  <Menu.Item>Banana</Menu.Item>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    const input = screen.getByRole('searchbox', { name: 'Filter actions' });
    await user.type(input, 'app');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Banana' })).toBe(null);
    });
    expect(screen.getByRole('menuitem', { name: 'Fruit one' })).toBeVisible();

    await user.clear(input);
    await user.type(input, 'fruit');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Fruit one' })).toBe(null);
    });
  });

  it('removes Empty once the query matches again', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root defaultOpen>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter actions" />
                <Menu.Empty>No actions found</Menu.Empty>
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
    expect(screen.queryByText('No actions found')).toBe(null);

    await user.type(input, 'zzz');
    await waitFor(() => {
      expect(screen.getByText('No actions found')).toBeInTheDocument();
    });

    await user.clear(input);
    await user.type(input, 'ren');
    await waitFor(() => {
      expect(screen.queryByText('No actions found')).toBe(null);
    });
    expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
  });

  describe('server-side rendering', () => {
    it('shows the empty state after hydration when no items are rendered', async () => {
      const { hydrate } = await renderToString(OpenFilterMenuWithoutItems);

      expect(screen.queryByTestId('empty')).toBe(null);

      hydrate();

      await waitFor(() => {
        expect(screen.getByTestId('empty')).toHaveTextContent('No actions found');
      });
    });
  });

  it('does not set aria-selected on highlighted items outside WebKit', async () => {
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
    await user.keyboard('[ArrowDown]');

    const item = screen.getByRole('menuitem', { name: 'Rename' });
    await waitFor(() => {
      expect(item).toHaveAttribute('data-highlighted');
    });
    expect(item).not.toHaveAttribute('aria-selected');
  });

  describe.skipIf(isJSDOM)('hover-opened submenu ownership', () => {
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

  describe('prop: filter', () => {
    function CustomFilterMenu(props: { filter?: Menu.FilterProvider.Props['filter'] }) {
      return (
        <Menu.FilterProvider filter={props.filter}>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>Delete</Menu.Item>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      );
    }

    it('applies a custom filter to item text', async () => {
      const filter = vi.fn((text: string, query: string) => text.toLowerCase().startsWith(query));

      const user = userEvent.setup();
      render(() => <CustomFilterMenu filter={filter} />);

      await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'de');

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
      });
      expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
      expect(filter).toHaveBeenCalledWith('Delete', 'de');
      expect(filter).toHaveBeenCalledWith('Rename', 'de');
      expect(filter.mock.calls.every((args) => args.length === 2)).toBe(true);
    });

    it('keeps every item visible when filtering is turned off with null', async () => {
      const user = userEvent.setup();
      render(() => <CustomFilterMenu filter={null} />);

      await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'zzz');

      expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    });

    it.skipIf(isJSDOM).each([
      {
        name: 'Escape',
        close: (user: ReturnType<typeof userEvent.setup>) => user.keyboard('[Escape]'),
      },
      {
        name: 'an item press',
        close: (user: ReturnType<typeof userEvent.setup>) =>
          user.click(screen.getByRole('menuitem', { name: 'Apricot' })),
      },
      {
        name: 'an outside press',
        close: (user: ReturnType<typeof userEvent.setup>) => user.click(document.body),
      },
    ])(
      'keeps externally filtered items while the popup animates out after $name',
      async ({ close }) => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        const fruits = ['Apple', 'Apricot', 'Banana'];
        const onValueChange = vi.fn();

        function ExternalFilterMenu() {
          const { contains } = Menu.useFilter();
          const [query, setQuery] = signal('');
          const results = () => fruits.filter((fruit) => contains(fruit, query()));

          return (
            <>
              <style>{`
                @keyframes filter-menu-external-exit-test {
                  to { opacity: 0; }
                }
                .filter-menu-external-exit-test[data-ending-style] {
                  animation: filter-menu-external-exit-test 10s linear;
                }
              `}</style>
              <Menu.FilterProvider
                filter={null}
                value={query()}
                onValueChange={(value, eventDetails) => {
                  onValueChange(value, eventDetails.reason);
                  setQuery(value);
                }}
              >
                <Menu.Root>
                  <Menu.Trigger>Fruit</Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup data-testid="popup" class="filter-menu-external-exit-test">
                        <Menu.Input aria-label="Filter fruit" />
                        <Menu.List>
                          <For each={results()} keyed>
                            {(fruit) => <Menu.Item>{fruit}</Menu.Item>}
                          </For>
                        </Menu.List>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
              </Menu.FilterProvider>
            </>
          );
        }

        function getItemNames() {
          return screen.getAllByRole('menuitem').map((item) => item.textContent);
        }

        const user = userEvent.setup();
        render(() => <ExternalFilterMenu />);

        await user.click(screen.getByRole('button', { name: 'Fruit' }));
        const input = await screen.findByRole('searchbox', { name: 'Filter fruit' });
        await user.type(input, 'ap');
        await waitFor(() => {
          expect(getItemNames()).toEqual(['Apple', 'Apricot']);
        });

        await close(user);

        const popup = screen.getByTestId('popup');
        await waitFor(() => {
          expect(popup).toHaveAttribute('data-ending-style');
        });
        expect(getItemNames()).toEqual(['Apple', 'Apricot']);
        expect(input).toHaveValue('ap');
        expect(onValueChange).not.toHaveBeenCalledWith('', 'popup-close');

        popup.getAnimations().forEach((animation) => animation.finish());
        await waitFor(() => {
          expect(screen.queryByTestId('popup')).toBe(null);
        });
        await waitFor(() => {
          expect(onValueChange).toHaveBeenLastCalledWith('', 'popup-close');
        });
      },
    );
  });

  describe('closing with a query', () => {
    function ControlledQueryMenu(props: {
      onValueChange: (value: string, reason: string) => void;
      rootProps?: Menu.Root.Props;
    }) {
      const [query, setQuery] = signal('');

      return (
        <>
          <style>{`
            @keyframes filter-menu-query-exit-test {
              to { opacity: 0; }
            }
            .filter-menu-query-exit-test[data-ending-style] {
              animation: filter-menu-query-exit-test 10s linear;
            }
          `}</style>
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
                  <Menu.Popup data-testid="popup" class="filter-menu-query-exit-test">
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
        </>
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

    it.skipIf(isJSDOM)(
      'keeps an item rendered from the controlled query while the popup animates out',
      async () => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        const user = userEvent.setup();
        render(() => <ControlledQueryMenu onValueChange={vi.fn()} />);
        await openAndType(user, 'ap');

        await user.keyboard('[Escape]');

        await waitFor(() => {
          expect(screen.getByTestId('popup')).toHaveAttribute('data-ending-style');
        });
        expect(getItemNames()).toEqual(['Apple', 'Apricot', 'Create "ap"']);
      },
    );

    it.skipIf(isJSDOM)(
      'resets the query when the popup reopens before its exit transition completes',
      async () => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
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
      },
    );

    it('keeps the query until a popup that prevented unmounting is unmounted', async () => {
      const onValueChange = vi.fn();
      const actionsRef = { current: null as Menu.Root.Actions | null };

      const user = userEvent.setup();
      render(() => (
        <ControlledQueryMenu
          onValueChange={onValueChange}
          rootProps={{
            actionsRef,
            onOpenChange(_, eventDetails) {
              eventDetails.preventUnmountOnClose();
            },
          }}
        />
      ));
      const input = await openAndType(user, 'ap');

      await user.keyboard('[Escape]');

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Fruit' })).toHaveAttribute(
          'aria-expanded',
          'false',
        );
      });
      expect(input).toHaveValue('ap');
      expect(getItemNames()).toEqual(['Apple', 'Apricot', 'Create "ap"']);
      expect(onValueChange).not.toHaveBeenCalledWith('', 'popup-close');

      actionsRef.current?.unmount();
      flush();

      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
      expect(onValueChange).toHaveBeenLastCalledWith('', 'popup-close');
    });

    it.skipIf(isJSDOM)(
      'resets the query when the menu is removed as its exit transition completes',
      async () => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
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

        popup.getAnimations().forEach((animation) => animation.finish());

        await waitFor(() => {
          expect(screen.queryByRole('button', { name: 'Fruit' })).toBe(null);
        });
        expect(onValueChange).toHaveBeenLastCalledWith('', 'popup-close');
      },
    );
  });

  describe('canceling changes', () => {
    it('stays closed when onOpenChange is canceled', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root onOpenChange={(_, eventDetails) => eventDetails.cancel()}>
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

      await user.click(screen.getByRole('button', { name: 'Actions' }));

      expect(screen.queryByRole('menu')).toBe(null);
    });

    it('leaves a checkbox item unchecked when onCheckedChange is canceled', async () => {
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
                    <Menu.CheckboxItem
                      closeOnClick={false}
                      onCheckedChange={(_, eventDetails) => eventDetails.cancel()}
                    >
                      Show hidden
                    </Menu.CheckboxItem>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const item = screen.getByRole('menuitemcheckbox', { name: 'Show hidden' });
      await user.click(item);

      expect(item).toHaveAttribute('aria-checked', 'false');
    });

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

  describe('IME composition', () => {
    it('filters on the committed text, not the composition in progress', async () => {
      const onValueChange = vi.fn();
      render(() => (
        <Menu.FilterProvider onValueChange={onValueChange}>
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.Empty>No actions found.</Menu.Empty>
                  <Menu.List>
                    <Menu.Item>日本語</Menu.Item>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      fireEvent.compositionStart(input);
      fireEvent.input(input, { target: { value: 'にほ' } });

      expect(input).toHaveValue('にほ');
      expect(onValueChange).not.toHaveBeenCalled();
      // Solid: the positioner of a menu without a trigger stays hidden in jsdom, so the items are
      // checked for presence rather than visibility.
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();
      expect(screen.queryByText('No actions found.')).toBe(null);

      fireEvent.input(input, { target: { value: '日本' } });
      fireEvent.compositionEnd(input);

      expect(onValueChange).toHaveBeenCalledTimes(1);
      expect(onValueChange.mock.calls[0][0]).toBe('日本');
      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
      });
      expect(screen.getByRole('menuitem', { name: '日本語' })).toBeInTheDocument();
    });
  });

  describe('input value change reasons', () => {
    async function renderReasonMenu(onValueChange: (value: string, reason: string) => void) {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider
          onValueChange={(value, eventDetails) => onValueChange(value, eventDetails.reason)}
        >
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.Clear aria-label="Clear filter" />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));
      return { user };
    }

    it('reports input-change while typing', async () => {
      const onValueChange = vi.fn();
      const { user } = await renderReasonMenu(onValueChange);

      await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'r');

      expect(onValueChange).toHaveBeenCalledWith('r', 'input-change');
    });

    it('reports input-clear when the field is emptied', async () => {
      const onValueChange = vi.fn();
      const { user } = await renderReasonMenu(onValueChange);

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      await user.type(input, 'r');
      await user.clear(input);

      expect(onValueChange).toHaveBeenLastCalledWith('', 'input-clear');
    });

    it('reports clear-press when the clear button is used', async () => {
      const onValueChange = vi.fn();
      const { user } = await renderReasonMenu(onValueChange);

      await user.type(screen.getByRole('searchbox', { name: 'Filter actions' }), 'r');
      await user.click(screen.getByLabelText('Clear filter'));

      expect(onValueChange).toHaveBeenLastCalledWith('', 'clear-press');
    });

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
    it('does not point the popup or list at a trigger that never rendered', async () => {
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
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

      expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-labelledby');
      expect(screen.getByRole('menu')).not.toHaveAttribute('aria-labelledby');
    });

    it('labels the list with the trigger when no label is given', async () => {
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

      const trigger = screen.getByRole('button', { name: 'Actions' });
      expect(screen.getByRole('menu')).toHaveAttribute('aria-labelledby', trigger.id);
    });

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

    // A Server Component's render element reaches the client as a `react.lazy` wrapper.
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

  describe('consumer props', () => {
    // `Menu.Input` and `Menu.Popup` wrap an inner part, and `Menu.Trigger` merges the props the
    // filter publishes. Consumer props must be applied once, or every handler fires twice.
    it('runs a consumer handler once per interaction on each composed part', async () => {
      const onTriggerClick = vi.fn();
      const onInputKeyDown = vi.fn();
      const onPopupKeyDown = vi.fn();

      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root>
            <Menu.Trigger onClick={onTriggerClick}>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup onKeyDown={onPopupKeyDown}>
                  <Menu.Input aria-label="Filter actions" onKeyDown={onInputKeyDown} />
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      await user.click(screen.getByRole('button', { name: 'Actions' }));
      expect(onTriggerClick).toHaveBeenCalledTimes(1);

      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      // Dispatched directly: this counts handler invocations, and typing through `userEvent`
      // right after the open-time focus hand-off trips React's act/suspend warning in Chromium.
      fireEvent.keyDown(input, { key: 'r' });

      // A printable key stays on the input: it must not reach the popup's handler.
      expect(onInputKeyDown).toHaveBeenCalledTimes(1);
      expect(onPopupKeyDown).toHaveBeenCalledTimes(0);

      // Escape is not consumed by the input, so it reaches the popup exactly once.
      fireEvent.keyDown(input, { key: 'Escape' });
      expect(onPopupKeyDown).toHaveBeenCalledTimes(1);
    });

    it('lets a consumer key handler on the input opt out of list navigation and activation', async () => {
      const onPress = vi.fn();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input
                    aria-label="Filter actions"
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowUp' || event.key === 'Enter') {
                        event.preventBaseUIHandler();
                      }
                    }}
                  />
                  <Menu.List>
                    <Menu.Item onClick={onPress}>Rename</Menu.Item>
                    <Menu.Item>Delete</Menu.Item>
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

      fireEvent.keyDown(input, { key: 'ArrowDown' });
      await waitFor(() => {
        expect(input).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole('menuitem', { name: 'Rename' }).id,
        );
      });

      fireEvent.keyDown(input, { key: 'ArrowUp' });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Rename' }).id,
      );
      expect(onPress).not.toHaveBeenCalled();
    });
  });

  describe('focus ownership inside the popup', () => {
    it('leaves focus on another control in the popup when the pointer moves', async () => {
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup data-testid="popup">
                  <Menu.Input aria-label="Filter actions" />
                  <button type="button">Auxiliary action</button>
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const auxiliary = screen.getByRole('button', { name: 'Auxiliary action' });
      auxiliary.focus();
      flush();

      fireEvent.mouseMove(screen.getByTestId('popup'));

      expect(auxiliary).toHaveFocus();
    });

    it('returns focus to the parent input when the pointer moves back over the parent popup', async () => {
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
      // Let the root popup's initial focus land first so it can't steal focus from the click below.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      flush();
      fireEvent.mouseMove(submenuInput);
      await waitFor(() => {
        expect(submenuInput).toHaveAttribute('data-highlighted');
      });
      await user.click(submenuInput);
      expect(submenuInput).toHaveFocus();

      // Back over the still-open submenu's trigger.
      fireEvent.mouseMove(submenuTrigger);

      expect(rootInput).toHaveFocus();
      await waitFor(() => {
        expect(rootInput).toHaveAttribute('data-highlighted');
      });
      expect(submenuInput).not.toHaveAttribute('data-highlighted');
      expect(submenuInput).toBeVisible();
    });

    it.skipIf(isJSDOM)('returns focus to the parent input when a mouse enters the trigger after a tap', async () => {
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

    it('restores the parent input highlight when the pointer returns from a plain submenu', async () => {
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
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger delay={0}>Share</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup>
                            <Menu.List>
                              <Menu.Item>Email</Menu.Item>
                            </Menu.List>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      const trigger = screen.getByRole('menuitem', { name: 'Share' });
      await user.hover(trigger);
      const item = await screen.findByRole('menuitem', { name: 'Email' });
      fireEvent.mouseMove(item);
      expect(item).toHaveFocus();
      await waitFor(() => {
        expect(input).not.toHaveAttribute('data-highlighted');
      });

      fireEvent.mouseOver(trigger);
      expect(input).toHaveFocus();
      await waitFor(() => {
        expect(input).toHaveAttribute('data-highlighted');
      });
    });

    it('returns focus to the parent input once a pointer-opened submenu unmounts', async () => {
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
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger delay={0} closeDelay={0}>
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

      await user.hover(screen.getByRole('menuitem', { name: 'Move to folder' }));
      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      fireEvent.mouseMove(submenuInput);
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      await user.hover(screen.getByRole('menuitem', { name: 'Rename' }));
      await waitFor(() => {
        expect(submenuInput).not.toBeInTheDocument();
      });

      const rootInput = screen.getByRole('searchbox', { name: 'Filter actions' });
      await waitFor(() => {
        expect(rootInput).toHaveFocus();
      });
      await waitFor(() => {
        expect(rootInput).toHaveAttribute('data-highlighted');
      });
    });

    function SiblingSubmenus(props: { onRootInputFocus: () => void }) {
      function Submenu(submenuProps: { label: string; delay: number }) {
        return (
          <Menu.FilterProvider>
            <Menu.SubmenuRoot>
              {/* The close waits until the pointer has highlighted the next trigger. */}
              <Menu.SubmenuTrigger delay={submenuProps.delay} closeDelay={10}>
                {submenuProps.label}
              </Menu.SubmenuTrigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label={`Filter ${submenuProps.label}`} />
                    <Menu.List>
                      <Menu.Item>Option</Menu.Item>
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.SubmenuRoot>
          </Menu.FilterProvider>
        );
      }

      return (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" onFocus={props.onRootInputFocus} />
                  <Menu.List>
                    <Submenu label="Move to folder" delay={0} />
                    {/* Opens only after the first submenu has unmounted. */}
                    <Submenu label="Share" delay={50} />
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      );
    }

    it('opens a hovered submenu without moving focus until the pointer enters it', async () => {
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
                            <Menu.Popup data-testid="submenu-popup">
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
      await waitFor(() => {
        expect(rootInput).toHaveFocus();
      });

      const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to folder' });
      await user.hover(submenuTrigger);
      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter folders' });
      new Promise((resolve) => requestAnimationFrame(resolve));
      flush();
      expect(rootInput).toHaveFocus();
      expect(rootInput).toHaveAttribute('data-highlighted');

      fireEvent.mouseMove(screen.getByTestId('submenu-popup'));
      expect(submenuInput).toHaveFocus();
      await waitFor(() => {
        expect(submenuInput).toHaveAttribute('data-highlighted');
      });
    });

    it('moves focus back to the parent input while the pointer moves between submenu triggers', async () => {
      const user = userEvent.setup();
      render(() => <SiblingSubmenus onRootInputFocus={() => {}} />);
      const rootInput = screen.getByRole('searchbox', { name: 'Filter actions' });

      await user.hover(screen.getByRole('menuitem', { name: 'Move to folder' }));
      const firstInput = await screen.findByRole('searchbox', { name: 'Filter Move to folder' });
      fireEvent.mouseMove(firstInput);
      await waitFor(() => {
        expect(firstInput).toHaveFocus();
      });

      await user.hover(screen.getByRole('menuitem', { name: 'Share' }));
      await waitFor(() => {
        expect(rootInput).toHaveFocus();
      });
      const secondInput = await screen.findByRole('searchbox', { name: 'Filter Share' });
      // Let the second submenu's open settle without moving focus.
      new Promise((resolve) => requestAnimationFrame(resolve));
      flush();
      expect(rootInput).toHaveFocus();

      fireEvent.mouseMove(secondInput);
      expect(secondInput).toHaveFocus();
    });
  });

  describe('leaving the menu', () => {
    function QueryMenu(props: { modal?: boolean }) {
      return (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen modal={props.modal}>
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
      );
    }

    it('closes on Escape even with a query typed', async () => {
      const user = userEvent.setup();
      render(() => <QueryMenu />);

      const input = screen.getByRole('searchbox', { name: 'Filter actions' });
      // `fireEvent.change` rather than typing: typing straight after the open-time focus
      // hand-off leaves an un-acted update that trips React's act warning in Chromium.
      fireEvent.input(input, { target: { value: 'ren' } });
      expect(input).toHaveValue('ren');
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.keyboard('[Escape]');

      // Escape closes outright; it does not clear the query first.
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Actions' })).toHaveFocus();
      });
    });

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

      if (isJSDOM) {
        await user.tab({ shift: true });
      } else {
        const { userEvent: browserUser } = await import('vitest/browser');
        await browserUser.keyboard('{Shift>}[Tab]{/Shift}');
        flush();
      }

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

      if (isJSDOM) {
        await user.tab({ shift: true });
      } else {
        const { userEvent: browserUser } = await import('vitest/browser');
        await browserUser.keyboard('{Shift>}[Tab]{/Shift}');
        flush();
      }

      expect(input).toHaveFocus();
      expect(screen.getByRole('button', { name: 'Actions' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      await user.type(input, 'r');
      expect(input).toHaveValue('r');
    });
  });

  describe('prop: keepMounted', () => {
    it('resets the query and highlight across a close and reopen', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal keepMounted>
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
      ));

      const trigger = screen.getByRole('button', { name: 'Actions' });
      await user.click(trigger);

      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      await user.type(input, 'ren');
      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBe(null);
      });

      await user.keyboard('[ArrowDown]');
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Rename' }).id,
      );

      await user.keyboard('[Escape]');
      await user.click(trigger);

      // The parts stay mounted, so the query has to be cleared explicitly on close.
      await waitFor(() => {
        expect(screen.getByRole('searchbox', { name: 'Filter actions' })).toHaveValue('');
      });
      // Solid: the reopen lands an animation frame after the click (`useClick`), and the query was
      // already cleared on close, so wait for the positioned popup (`opacity: 0` until then).
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
      });
      expect(screen.getByRole('searchbox', { name: 'Filter actions' })).not.toHaveAttribute(
        'aria-activedescendant',
      );
    });
  });

  describe('with a Viewport', () => {
    it('keeps real focus on the input while the cursor moves through the list', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.Viewport>
                    <Menu.List>
                      <Menu.Item>Rename</Menu.Item>
                      <Menu.Item>Delete</Menu.Item>
                    </Menu.List>
                  </Menu.Viewport>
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

      await user.keyboard('[ArrowDown]');

      expect(input).toHaveFocus();
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('menuitem', { name: 'Rename' }).id,
      );
    });
  });

  describe('prop: autoHighlight', () => {
    it('clears a pointer highlight on pointer leave by default', async () => {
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

      const item = screen.getByRole('menuitem', { name: 'Rename' });
      await user.hover(item);
      await waitFor(() => {
        expect(item).toHaveAttribute('data-highlighted');
      });

      await user.unhover(item);

      // The mirror of the `autoHighlight="always"` case, which retains the highlight.
      await waitFor(() => {
        expect(item).not.toHaveAttribute('data-highlighted');
      });
    });
  });

  describe('prop: onItemHighlighted', () => {
    it.each(['vertical', 'horizontal'] as const)(
      'passes the keydown event to onItemHighlighted in a %s menu',
      async (orientation) => {
        const onItemHighlighted = vi.fn();
        const user = userEvent.setup();
        render(() => (
          <Menu.FilterProvider>
            <Menu.Root open orientation={orientation} onItemHighlighted={onItemHighlighted}>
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
        ));

        const input = screen.getByRole('searchbox', { name: 'Filter actions' });
        input.focus();
        flush();
        await user.keyboard('[ArrowDown]');

        await waitFor(() => {
          expect(onItemHighlighted).toHaveBeenLastCalledWith(
            screen.getByRole('menuitem', { name: 'Rename' }),
            expect.anything(),
          );
        });
        const details = onItemHighlighted.mock.lastCall?.[1];
        expect(details.reason).toBe('keyboard');
        expect(details.event).toBeInstanceOf(KeyboardEvent);
        expect(details.event.key).toBe('ArrowDown');
      },
    );

    function SubmenuHighlightMenu(props: {
      onItemHighlighted: Menu.Root.Props['onItemHighlighted'];
    }) {
      return (
        <Menu.FilterProvider>
          <Menu.Root open onItemHighlighted={props.onItemHighlighted}>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.FilterProvider>
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger>Share</Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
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

    it('passes the keydown events when entering and leaving a filterable submenu', async () => {
      const onItemHighlighted = vi.fn();
      const user = userEvent.setup();
      render(() => <SubmenuHighlightMenu onItemHighlighted={onItemHighlighted} />);

      screen.getByRole('searchbox', { name: 'Filter actions' }).focus();
      flush();
      await user.keyboard('[ArrowDown][ArrowRight]');
      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter sharing options' });
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      const enterDetails = onItemHighlighted.mock.lastCall?.[1];
      expect(onItemHighlighted.mock.lastCall?.[0]).toBe(undefined);
      expect(enterDetails.reason).toBe('keyboard');
      expect(enterDetails.event.key).toBe('ArrowRight');

      await user.keyboard('[ArrowLeft]');
      const trigger = screen.getByRole('menuitem', { name: 'Share' });
      await waitFor(() => {
        expect(onItemHighlighted).toHaveBeenLastCalledWith(trigger, expect.anything());
      });

      const exitDetails = onItemHighlighted.mock.lastCall?.[1];
      expect(exitDetails.reason).toBe('keyboard');
      expect(exitDetails.event.key).toBe('ArrowLeft');
    });

    it('reports no keyboard reason when Enter opens a filterable submenu', async () => {
      const onItemHighlighted = vi.fn();
      const user = userEvent.setup();
      render(() => <SubmenuHighlightMenu onItemHighlighted={onItemHighlighted} />);

      screen.getByRole('searchbox', { name: 'Filter actions' }).focus();
      flush();
      await user.keyboard('[ArrowDown][Enter]');
      const submenuInput = await screen.findByRole('searchbox', { name: 'Filter sharing options' });
      await waitFor(() => {
        expect(submenuInput).toHaveFocus();
      });

      expect(onItemHighlighted.mock.lastCall?.[0]).toBe(undefined);
      expect(onItemHighlighted.mock.lastCall?.[1].reason).toBe('none');
    });
  });

});

describe('filterable menu navigation regressions', () => {
  beforeEach(async () => {
    await resetBrowserPointer();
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

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('does not repeat matching when navigating past hidden component labels', async () => {
    function Label({ text }: { text: string }) {
      return <span>{text}</span>;
    }
    const filter = vi.fn((text: string, query: string) => text.includes(query));
    const user = userEvent.setup();
    render(() => (
      <Menu.FilterProvider filter={filter} autoHighlight="always" defaultValue="Match">
        <Menu.Root defaultOpen>
          {/* Solid: a payload render function declares its parameter (see popupRoot). */}
          {(_payload: unknown) => (
            <>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      {Array.from({ length: 20 }, (_, index) => (
                        <Menu.Item>
                          <Label text={index < 2 ? `Match ${index}` : `Hidden ${index}`} />
                        </Menu.Item>
                      ))}
                    </Menu.List>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </>
          )}
        </Menu.Root>
      </Menu.FilterProvider>
    ));
    const input = screen.getByRole('searchbox');
    await waitFor(() => expect(screen.getAllByRole('menuitem')).toHaveLength(2));
    await waitFor(() => expect(input).toHaveFocus());
    filter.mockClear();
    await user.keyboard('[ArrowDown]');
    expect(screen.getByRole('menuitem', { name: 'Match 1' })).toHaveAttribute('data-highlighted');
    expect(filter).not.toHaveBeenCalled();
  });
});
