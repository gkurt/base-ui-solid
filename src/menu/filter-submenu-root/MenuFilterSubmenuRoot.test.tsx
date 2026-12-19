// Port of packages/react/src/menu/filter-submenu-root/MenuFilterSubmenuRoot.test.tsx
//
// Solid: rewritten against `test-utils`; `React.useState` wrappers become signals, `act(...)`
// becomes `flush()`, `waitSingleFrame` awaits one animation frame, `{cond && ...}` becomes
// `<Show>`, and `ReactDOM.flushSync` is a plain `flush()`.
// Nothing dropped.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor, within } from 'test-utils';
import { resetBrowserPointer } from '../../../test/resetBrowserPointer';
import { waitSingleFrame } from '../../../test/wait';
import { isJSDOM } from '../../base-utils/testUtils';
import { signal } from '../../base-utils/signal';
import { Menu } from '..';

// The submenu trigger's VoiceOver branch is covered separately; keep the mainline deterministic.
vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );

  return {
    platform: {
      ...actual.platform,
      screenReader: { ...actual.platform.screenReader, voiceOver: false },
    },
  };
});

describe('<Menu.FilterProvider><Menu.SubmenuRoot/></Menu.FilterProvider>', () => {
  beforeEach(resetBrowserPointer);

  /** A filterable submenu whose parent is a plain, roving-focus `Menu.Root`. */
  function PlainParentMenu(props: {
    submenuProps?: Partial<Menu.FilterProvider.Props & Menu.SubmenuRoot.Props>;
  }) {
    return (
      <Menu.Root open>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Item>Rename</Menu.Item>
              <Menu.FilterProvider>
                <Menu.SubmenuRoot {...props.submenuProps}>
                  <Menu.SubmenuTrigger data-testid="submenu-trigger">Move to</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup>
                        <Menu.Input aria-label="Filter folders" />
                        <Menu.List data-testid="submenu-list">
                          <Menu.Item>Projects</Menu.Item>
                          <Menu.Item>Archive</Menu.Item>
                        </Menu.List>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.FilterProvider>
              <Menu.Item>Delete</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    );
  }

  describe('prop: value', () => {
    it('renders the controlled query and reports changes', async () => {
      const onValueChange = vi.fn();

      function ControlledSubmenu() {
        const [inputValue, setInputValue] = signal('pro');

        return (
          <Menu.FilterProvider>
            <Menu.Root defaultOpen>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.FilterProvider
                        value={inputValue()}
                        onValueChange={(nextValue, eventDetails) => {
                          onValueChange(nextValue, eventDetails.reason);
                          setInputValue(nextValue);
                        }}
                      >
                        <Menu.SubmenuRoot defaultOpen>
                          <Menu.SubmenuTrigger>Move to</Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
                              <Menu.Popup>
                                <Menu.Input aria-label="Filter folders" />
                                <Menu.List>
                                  <Menu.Item>Projects</Menu.Item>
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

      const user = userEvent.setup();
      render(() => <ControlledSubmenu />);

      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      expect(input).toHaveValue('pro');
      expect(screen.queryByRole('menuitem', { name: 'Archive' })).toBe(null);

      await user.clear(input);

      expect(onValueChange).toHaveBeenCalledWith('', 'input-clear');
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Archive' })).not.toBe(null);
      });
    });

    it('keeps the uncontrolled query when the change is canceled', async () => {
      function CancelingSubmenu() {
        return (
          <Menu.FilterProvider>
            <Menu.Root defaultOpen>
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Input aria-label="Filter actions" />
                    <Menu.List>
                      <Menu.FilterProvider
                        defaultValue="pro"
                        onValueChange={(_, eventDetails) => eventDetails.cancel()}
                      >
                        <Menu.SubmenuRoot defaultOpen>
                          <Menu.SubmenuTrigger>Move to</Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
                              <Menu.Popup>
                                <Menu.Input aria-label="Filter folders" />
                                <Menu.List>
                                  <Menu.Item>Projects</Menu.Item>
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

      const user = userEvent.setup();
      render(() => <CancelingSubmenu />);

      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      await user.type(input, 'x');

      expect(input).toHaveValue('pro');
    });

    it('resets the controlled query when an item press closes the whole menu', async () => {
      const onValueChange = vi.fn();

      function ControlledSubmenu() {
        const [inputValue, setInputValue] = signal('');

        return (
          <Menu.Root defaultOpen>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup data-testid="parent-popup">
                  <Menu.Item>Rename</Menu.Item>
                  <Menu.FilterProvider
                    value={inputValue()}
                    onValueChange={(nextValue, eventDetails) => {
                      onValueChange(nextValue, eventDetails.reason);
                      setInputValue(nextValue);
                    }}
                  >
                    <Menu.SubmenuRoot defaultOpen>
                      <Menu.SubmenuTrigger>Move to</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup>
                            <Menu.Input aria-label="Filter folders" />
                            <Menu.List>
                              <Menu.Item>Projects</Menu.Item>
                              <Menu.Item>Archive</Menu.Item>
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

      const user = userEvent.setup();
      render(() => <ControlledSubmenu />);

      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      await user.type(input, 'p');
      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Archive' })).toBe(null);
      });
      expect(onValueChange.mock.calls).toEqual([['p', 'input-change']]);

      await user.click(screen.getByRole('menuitem', { name: 'Projects' }));

      await waitFor(() => {
        expect(screen.queryByTestId('parent-popup')).toBe(null);
      });
      expect(onValueChange.mock.calls).toEqual([
        ['p', 'input-change'],
        ['', 'popup-close'],
      ]);
    });
  });

  describe('prop: filter', () => {
    it.skipIf(isJSDOM)(
      'keeps externally filtered items while the submenu animates out',
      async () => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        const folders = ['Projects', 'Photos', 'Archive'];
        const onValueChange = vi.fn();

        function ExternalFilterSubmenu() {
          const { contains } = Menu.useFilter();
          const [query, setQuery] = signal('');
          const results = () => folders.filter((folder) => contains(folder, query()));

          return (
            <>
              <style>{`
                @keyframes filter-submenu-external-exit-test {
                  to { opacity: 0; }
                }
                .filter-submenu-external-exit-test[data-ending-style] {
                  animation: filter-submenu-external-exit-test 10s linear;
                }
              `}</style>
              <Menu.Root open>
                <Menu.Trigger>Actions</Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Item>Rename</Menu.Item>
                      <Menu.FilterProvider
                        filter={null}
                        value={query()}
                        onValueChange={(value, eventDetails) => {
                          onValueChange(value, eventDetails.reason);
                          setQuery(value);
                        }}
                      >
                        <Menu.SubmenuRoot defaultOpen>
                          <Menu.SubmenuTrigger>Move to</Menu.SubmenuTrigger>
                          <Menu.Portal>
                            <Menu.Positioner>
                              <Menu.Popup
                                data-testid="submenu-popup"
                                class="filter-submenu-external-exit-test"
                              >
                                <Menu.Input aria-label="Filter folders" />
                                <Menu.List data-testid="submenu-list">
                                  <For each={results()} keyed>
                                    {(folder) => <Menu.Item>{folder}</Menu.Item>}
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
          );
        }

        function getFolderNames() {
          return within(screen.getByTestId('submenu-list'))
            .getAllByRole('menuitem')
            .map((item) => item.textContent);
        }

        const user = userEvent.setup();
        render(() => <ExternalFilterSubmenu />);

        const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
        await user.click(input);
        await user.type(input, 'p');
        await waitFor(() => {
          expect(getFolderNames()).toEqual(['Projects', 'Photos']);
        });

        await user.keyboard('[Escape]');

        const popup = screen.getByTestId('submenu-popup');
        await waitFor(() => {
          expect(popup).toHaveAttribute('data-ending-style');
        });
        expect(getFolderNames()).toEqual(['Projects', 'Photos']);
        expect(input).toHaveValue('p');
        expect(onValueChange).not.toHaveBeenCalledWith('', 'popup-close');

        popup.getAnimations().forEach((animation) => animation.finish());
        await waitFor(() => {
          expect(screen.queryByTestId('submenu-popup')).toBe(null);
        });
        await waitFor(() => {
          expect(onValueChange).toHaveBeenLastCalledWith('', 'popup-close');
        });
      },
    );
  });

  describe.skipIf(isJSDOM)('inside a plain parent menu', () => {
    it('closes with Escape and returns focus to the highlighted trigger', async () => {
      const user = userEvent.setup();
      render(() => <PlainParentMenu />);

      const trigger = await screen.findByTestId('submenu-trigger');
      trigger.focus();
      flush();
      await user.keyboard('{ArrowRight}');

      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.keyboard('{Escape}');

      await waitFor(() => {
        expect(screen.queryByTestId('submenu-list')).toBe(null);
      });
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(trigger).toHaveAttribute('data-highlighted');
      expect(screen.getByRole('menuitem', { name: 'Rename' })).not.toBe(null);
    });

    it('opens with the cross-axis key and focuses the submenu input', async () => {
      const user = userEvent.setup();
      render(() => <PlainParentMenu />);

      const trigger = await screen.findByTestId('submenu-trigger');
      trigger.focus();
      flush();
      await user.keyboard('{ArrowRight}');

      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
    });

    it('closes with the cross-axis close key and returns focus to the trigger', async () => {
      const user = userEvent.setup();
      render(() => <PlainParentMenu />);

      const trigger = await screen.findByTestId('submenu-trigger');
      trigger.focus();
      flush();
      await user.keyboard('{ArrowRight}');

      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      await user.keyboard('{ArrowLeft}');

      await waitFor(() => {
        expect(screen.queryByTestId('submenu-list')).toBe(null);
      });
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
    });

    it('hands the cursor back to the submenu input when the open key repeats', async () => {
      const user = userEvent.setup();
      render(() => <PlainParentMenu />);

      const trigger = await screen.findByTestId('submenu-trigger');
      trigger.focus();
      flush();
      await user.keyboard('{ArrowRight}');

      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });

      // Move real focus back onto the trigger, then press the open key again while the submenu
      // is still open: it must re-enter rather than reopen.
      trigger.focus();
      flush();
      await user.keyboard('{ArrowRight}');

      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      expect(screen.getByTestId('submenu-list')).not.toBe(null);
    });

    it('keeps the automatic highlight when the keyboard enters a hover-opened submenu', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root open>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>Rename</Menu.Item>
                <Menu.FilterProvider autoHighlight="always">
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger delay={0} data-testid="submenu-trigger">
                      Move to
                    </Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner>
                        <Menu.Popup>
                          <Menu.Input aria-label="Filter folders" />
                          <Menu.List>
                            <Menu.Item>Projects</Menu.Item>
                            <Menu.Item>Archive</Menu.Item>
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

      const trigger = await screen.findByTestId('submenu-trigger');
      await user.hover(trigger);
      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });
      const projects = screen.getByRole('menuitem', { name: 'Projects' });
      await waitFor(() => {
        expect(input).toHaveAttribute('aria-activedescendant', projects.id);
      });
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });

      await user.keyboard('{ArrowRight}');

      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      expect(input).toHaveAttribute('aria-activedescendant', projects.id);
    });

    it('moves along the parent list with the main-axis keys', async () => {
      const user = userEvent.setup();
      render(() => <PlainParentMenu />);

      const trigger = await screen.findByTestId('submenu-trigger');
      trigger.focus();
      flush();

      await user.keyboard('{ArrowDown}');

      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
      });
    });

    it('closes when the close key arrives while the trigger holds focus', async () => {
      const user = userEvent.setup();
      render(() => <PlainParentMenu />);

      const trigger = await screen.findByTestId('submenu-trigger');
      trigger.focus();
      flush();
      await user.keyboard('{ArrowRight}');

      await screen.findByRole('searchbox', { name: 'Filter folders' });

      // Put real focus back on the trigger, then press the close key there rather than in the
      // submenu popup.
      trigger.focus();
      flush();
      await user.keyboard('{ArrowLeft}');

      await waitFor(() => {
        expect(screen.queryByTestId('submenu-list')).toBe(null);
      });
    });

    it('keeps focus in the submenu input when the pointer crosses the trigger again', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root open>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>Rename</Menu.Item>
                <Menu.FilterProvider>
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger delay={0} data-testid="submenu-trigger">
                      Move to
                    </Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner>
                        <Menu.Popup>
                          <Menu.Input aria-label="Filter folders" />
                          <Menu.List>
                            <Menu.Item>Projects</Menu.Item>
                            <Menu.Item>Archive</Menu.Item>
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

      const trigger = await screen.findByTestId('submenu-trigger');
      await user.hover(trigger);
      const input = await screen.findByRole('searchbox', { name: 'Filter folders' });

      // The pointer enters the submenu and typing starts.
      fireEvent.mouseMove(input);
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      await user.keyboard('ar');
      expect(input).toHaveValue('ar');

      // Crossing the trigger must not interrupt typing in the submenu.
      fireEvent.mouseMove(trigger);
      flush();
      await waitSingleFrame();
      await waitSingleFrame();
      expect(input).toHaveFocus();
      await user.keyboard('c');
      expect(input).toHaveValue('arc');
      expect(screen.getByRole('menuitem', { name: 'Archive' })).toBeVisible();
    });

    it('leaves a key that is neither an axis nor an activation key to the parent', async () => {
      const user = userEvent.setup();
      render(() => <PlainParentMenu />);

      const trigger = await screen.findByTestId('submenu-trigger');
      trigger.focus();
      flush();

      await user.keyboard('{Home}');

      // The submenu must not open, and the parent's own Home handling still runs.
      expect(screen.queryByTestId('submenu-list')).toBe(null);
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
      });
    });
  });
});

describe('filtered submenu trigger navigation', () => {
  it('prevents native scrolling when moving along the parent menu', async () => {
    render(() => (
      <Menu.Root defaultOpen>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.FilterProvider>
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger openOnHover={false}>More</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup>
                        <Menu.Input aria-label="Filter child actions" />
                        <Menu.List>
                          <Menu.Item>Child</Menu.Item>
                        </Menu.List>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.FilterProvider>
              <Menu.Item>Next</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));
    const trigger = await screen.findByRole('menuitem', { name: 'More' });
    trigger.focus();
    flush();
    expect(fireEvent.keyDown(trigger, { key: 'ArrowDown' })).toBe(false);
    flush();
    expect(screen.getByRole('menuitem', { name: 'Next' })).toHaveFocus();
  });
});

describe('closing a filtered submenu from the keyboard', () => {
  it('ignores a close key that composes text in the submenu input', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root defaultOpen>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.FilterProvider>
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger openOnHover={false}>More</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup>
                        <Menu.Input aria-label="Filter child actions" />
                        <Menu.List>
                          <Menu.Item>Child</Menu.Item>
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

    (await screen.findByRole('menuitem', { name: 'More' })).focus();
    flush();
    await user.keyboard('[ArrowRight]');
    const input = await screen.findByRole('searchbox', { name: 'Filter child actions' });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });

    fireEvent.keyDown(input, { key: 'ArrowLeft', keyCode: 229, which: 229 });
    flush();

    // The popup can stay mounted through an exit animation, so check the open state itself.
    expect(screen.getByRole('menuitem', { name: 'More' })).toHaveAttribute('data-popup-open');
    expect(input).toHaveFocus();
  });

  function Submenu(props: { filterable: boolean; container?: ShadowRoot }) {
    const submenu = (): JSX.Element => (
      <Menu.SubmenuRoot>
        <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
        <Menu.Portal container={props.container}>
          <Menu.Positioner>
            <Menu.Popup data-testid="submenu">
              <Show when={props.filterable}>
                <Menu.Input aria-label="Filter child actions" />
              </Show>
              <Menu.List>
                <Menu.Item>Child</Menu.Item>
              </Menu.List>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.SubmenuRoot>
    );
    return (
      <Show when={props.filterable} fallback={submenu()}>
        <Menu.FilterProvider>{submenu()}</Menu.FilterProvider>
      </Show>
    );
  }

  it.each([
    { parentFilterable: false, submenuFilterable: true },
    { parentFilterable: true, submenuFilterable: false },
    { parentFilterable: true, submenuFilterable: true },
  ])(
    'moves a horizontal parent on when a vertical submenu closes on its main-axis key (filterable parent: $parentFilterable, filterable submenu: $submenuFilterable)',
    async ({ parentFilterable, submenuFilterable }) => {
      const menu = (): JSX.Element => (
        <Menu.Root orientation="horizontal">
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Show when={parentFilterable}>
                  <Menu.Input aria-label="Filter actions" />
                </Show>
                <Menu.List>
                  <Menu.Item>First</Menu.Item>
                  <Submenu filterable={submenuFilterable} />
                  <Menu.Item>Last</Menu.Item>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      );
      const user = userEvent.setup();
      render(() =>
        parentFilterable ? <Menu.FilterProvider>{menu()}</Menu.FilterProvider> : menu(),
      );

      screen.getByRole('button', { name: 'Actions' }).focus();
      flush();
      await user.keyboard('[Enter]');
      const initialFocus = parentFilterable
        ? await screen.findByRole('searchbox', { name: 'Filter actions' })
        : await screen.findByRole('menuitem', { name: 'First' });
      await waitFor(() => expect(initialFocus).toHaveFocus());
      await user.keyboard('[ArrowRight]');
      const trigger = screen.getByRole('menuitem', { name: 'More' });
      await waitFor(() => {
        expect(trigger).toHaveAttribute('data-highlighted');
      });

      await user.keyboard('[ArrowDown]');
      const submenu = await screen.findByTestId('submenu');
      // Solid: the submenu takes focus an animation frame after it renders, and the close key must
      // reach it; upstream's next key lands after that frame.
      await waitFor(() => {
        expect(submenu).toContainElement(document.activeElement as HTMLElement);
      });
      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(screen.queryByTestId('submenu')).toBe(null);
      });
      expect(screen.getByRole('menuitem', { name: 'First' })).toHaveAttribute('data-highlighted');
      expect(trigger).not.toHaveAttribute('data-highlighted');
    },
  );

  it.each([false, true])(
    'does not wrap a filterable parent when closing from its first item (filterable submenu: %s)',
    async (submenuFilterable) => {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root orientation="horizontal">
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Submenu filterable={submenuFilterable} />
                    <Menu.Item>Middle</Menu.Item>
                    <Menu.Item>Last</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      screen.getByRole('button', { name: 'Actions' }).focus();
      flush();
      await user.keyboard('[Enter]');
      const input = await screen.findByRole('searchbox', { name: 'Filter actions' });
      const trigger = screen.getByRole('menuitem', { name: 'More' });
      await waitFor(() => {
        expect(input).toHaveAttribute('aria-activedescendant', trigger.id);
      });

      await user.keyboard('[ArrowDown]');
      const submenu = await screen.findByTestId('submenu');
      // Solid: the submenu takes focus an animation frame after it renders, and the close key must
      // reach it; upstream's next key lands after that frame.
      await waitFor(() => {
        expect(submenu).toContainElement(document.activeElement as HTMLElement);
      });
      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(screen.queryByTestId('submenu')).toBe(null);
      });
      expect(input).toHaveFocus();
      expect(input).toHaveAttribute('aria-activedescendant', trigger.id);
      expect(screen.getByRole('menuitem', { name: 'Last' })).not.toHaveAttribute(
        'data-highlighted',
      );
    },
  );

  it('moves a filterable parent on when a submenu portaled into a shadow root closes', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadowRoot = host.attachShadow({ mode: 'open' });

    try {
      const user = userEvent.setup();
      render(() => (
        <Menu.FilterProvider>
          <Menu.Root orientation="horizontal">
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <Menu.List>
                    <Menu.Item>First</Menu.Item>
                    <Submenu filterable={false} container={shadowRoot} />
                    <Menu.Item>Last</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      ));

      screen.getByRole('button', { name: 'Actions' }).focus();
      flush();
      await user.keyboard('[Enter]');
      await waitFor(() => {
        expect(screen.getByRole('searchbox', { name: 'Filter actions' })).toHaveFocus();
      });
      await user.keyboard('[ArrowRight]');
      const trigger = screen.getByRole('menuitem', { name: 'More' });
      await waitFor(() => {
        expect(trigger).toHaveAttribute('data-highlighted');
      });

      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(shadowRoot.querySelector('[data-testid="submenu"]')).not.toBe(null);
      });
      // Solid: the submenu takes focus an animation frame after it renders, and the close key must
      // reach it; upstream's next key lands after that frame.
      await waitFor(() => {
        expect(shadowRoot.activeElement).not.toBe(null);
      });
      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(shadowRoot.querySelector('[data-testid="submenu"]')).toBe(null);
      });
      expect(screen.getByRole('menuitem', { name: 'First' })).toHaveAttribute('data-highlighted');
    } finally {
      host.remove();
    }
  });
});
