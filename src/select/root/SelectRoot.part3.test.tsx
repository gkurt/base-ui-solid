// Port of packages/react/src/select/root/SelectRoot.test.tsx (lines 5080-8144)
// Dropped: `skipIf(isJSDOM)` browser-only cases (aligned positioning resets in 'dynamic items',
// Space during text navigation and open-popup typeahead in 'typeahead', the whole
// 'item-aligned popup interaction' block); 'trigger render cost' (counts React re-renders of the
// trigger; Solid components run once, so there is nothing to measure). `reactMajor` /
// `ignoreActWarnings` guards are React-only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { For, Show, onSettled } from 'solid-js';
import { cleanup, fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { REASONS } from '../../internals/reasons';
import { Select } from '..';
import { flushMicrotasks, focus, setupUser } from '../testUtils';
import { useSelectRootContext } from './SelectRootContext';

describe('<Select.Root />', () => {
  beforeEach(() => {
    (globalThis as any).BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('dynamic items', () => {
    // Upstream renders the first two cases with `createRenderer({ clockOptions: { shouldAdvanceTime: true } })`.
    afterEach(() => {
      if (vi.isFakeTimers()) {
        // Unmount and drain the fake clock before restoring real timers, so timers queued
        // with the fake clock (module-level ones included) don't stay pending forever.
        cleanup();
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
      }
    });

    it('skips null items when navigating', async () => {
      function DynamicMenu() {
        const [itemsFiltered, setItemsFiltered] = signal(false);

        return (
          <Select.Root
            onOpenChange={(newOpen) => {
              if (newOpen) {
                setTimeout(() => {
                  setItemsFiltered(true);
                }, 0);
              }
            }}
            onOpenChangeComplete={(newOpen) => {
              if (!newOpen) {
                setItemsFiltered(false);
              }
            }}
          >
            <Select.Trigger>Toggle</Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item>Add to Library</Select.Item>
                  <Show when={!itemsFiltered()}>
                    <Select.Item>Add to Playlist</Select.Item>
                    <Select.Item>Play Next</Select.Item>
                    <Select.Item>Play Last</Select.Item>
                  </Show>
                  <Select.Item>Favorite</Select.Item>
                  <Select.Item>Share</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      vi.useFakeTimers({ shouldAdvanceTime: true });
      render(() => <DynamicMenu />);
      const user = setupUser();

      const trigger = screen.getByText('Toggle');

      await focus(trigger);

      await user.keyboard('{ArrowDown}');

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });
      await flushMicrotasks();

      await user.keyboard('{ArrowDown}');
      await user.keyboard('{ArrowDown}'); // Share
      await user.keyboard('{ArrowDown}'); // Share still

      expect(screen.queryByRole('option', { name: 'Share' })).toHaveFocus();
    });

    it('unselects the selected item if removed', async () => {
      function DynamicMenu() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [selectedItem, setSelectedItem] = signal<string | null>('a');

        return (
          <div>
            <button
              onClick={() => {
                setItems((prev) => prev.filter((item) => item !== 'a'));
              }}
            >
              Remove
            </button>

            <button
              onClick={() => {
                setItems(['a', 'b', 'c']);
              }}
            >
              Add
            </button>
            <div data-testid="value">{selectedItem()}</div>

            <Select.Root value={selectedItem()} onValueChange={(v) => setSelectedItem(v)}>
              <Select.Trigger>Toggle</Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        );
      }

      vi.useFakeTimers({ shouldAdvanceTime: true });
      render(() => <DynamicMenu />);
      const user = setupUser();

      const trigger = screen.getByText('Toggle');

      await focus(trigger);
      await user.keyboard('{ArrowDown}');

      expect(screen.queryByRole('option', { name: 'a' })).toHaveAttribute('data-selected');
      expect(screen.getByTestId('value')).toHaveTextContent('a');

      fireEvent.click(screen.getByText('Remove'));
      await flushMicrotasks();

      expect(screen.queryByRole('option', { name: 'b' })).not.toHaveAttribute('data-selected');

      fireEvent.click(screen.getByText('Add'));
      await flushMicrotasks();

      expect(screen.queryByRole('option', { name: 'a' })).not.toHaveAttribute('data-selected');
    });

    it('resets the value when the selected item is replaced and the item count is unchanged', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');

        return (
          <div>
            <Select.Root
              value={value()}
              onValueChange={(next) => {
                setValue(next);
                onValueChange(next);
              }}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="swap" onClick={() => setItems(['a', 'b', 'd'])}>
              Swap C for D
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveTextContent('c');

      // The items only register once the popup has mounted.
      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });

      // Replace "c" with "d" while the popup is open, keeping the count at three.
      fireEvent.click(screen.getByTestId('swap'));

      await waitFor(() => {
        flush();
        expect(onValueChange.mock.lastCall?.[0]).toBe(null);
      });
      flush();

      expect(trigger).not.toHaveTextContent('c');
    });

    it('resets the value when every item is replaced and the item count is unchanged', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');

        return (
          <div>
            <Select.Root
              value={value()}
              onValueChange={(next) => {
                setValue(next);
                onValueChange(next);
              }}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="swap" onClick={() => setItems(['x', 'y', 'z'])}>
              Swap all
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });

      fireEvent.click(screen.getByTestId('swap'));

      await waitFor(() => {
        flush();
        expect(onValueChange.mock.lastCall?.[0]).toBe(null);
      });
    });

    it('keeps the value when the items are only reordered', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');

        return (
          <div>
            <Select.Root
              value={value()}
              onValueChange={(next) => {
                setValue(next);
                onValueChange(next);
              }}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="reorder" onClick={() => setItems(['c', 'a', 'b'])}>
              Reorder
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });

      fireEvent.click(screen.getByTestId('reorder'));
      await flushMicrotasks();

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');
      });

      // The item set is unchanged, so nothing should have been reconciled away.
      expect(onValueChange).not.toHaveBeenCalled();
      expect(trigger).toHaveTextContent('c');
    });

    it('keeps the value when item values are recreated without isItemEqualToValue', async () => {
      const onValueChange = vi.fn();
      const createUsers = () => [{ name: 'alice' }, { name: 'bob' }];

      function Test() {
        const initialUsers = createUsers();
        const [users, setUsers] = signal(initialUsers);
        const [value, setValue] = signal<{ name: string } | null>(initialUsers[1]);

        return (
          <div>
            <Select.Root
              value={value()}
              onValueChange={(next) => {
                setValue(next);
                onValueChange(next);
              }}
              itemToStringLabel={(user: { name: string }) => user.name}
            >
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    {/* Upstream keys the items by `user.name`. */}
                    <For each={users()} keyed={(user) => user.name}>
                      {(user) => <Select.Item value={user()}>{user().name}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="refetch" onClick={() => setUsers(createUsers())}>
              Refetch
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });
      expect(trigger).toHaveTextContent('bob');

      fireEvent.click(screen.getByTestId('refetch'));
      await flushMicrotasks();

      // The same options came back as new objects; none of them was removed.
      expect(onValueChange).not.toHaveBeenCalled();
      expect(trigger).toHaveTextContent('bob');
    });

    it('resets to default when the selected item is removed from the list', async () => {
      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        return (
          <div>
            <Select.Root defaultValue="b">
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      // The trigger opens on the next animation frame.
      await user.click(await screen.findByRole('option', { name: 'c' }));

      await user.click(screen.getByTestId('remove-c'));

      await waitFor(() => {
        flush();
        expect(trigger).toHaveTextContent('b');
      });

      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
      });
    });

    it('resets via onValueChange and does not break in controlled mode when the selected item is removed', async () => {
      function TestControlled() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');
        return (
          <div>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <TestControlled />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveTextContent('c');

      await user.click(screen.getByTestId('remove-c'));

      // Opening should not break; and no option is selected since the value is missing from list
      await user.click(trigger);

      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeVisible();
      });

      const options = await screen.findAllByRole('option');
      options.forEach((opt) => {
        expect(opt).not.toHaveAttribute('data-selected');
      });
    });

    it('falls back to null when both selected and initial default are removed (uncontrolled)', async () => {
      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        return (
          <div>
            <Select.Root defaultValue="b">
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-b"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'b'))}
            >
              Remove B
            </button>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      // The trigger opens on the next animation frame.
      await user.click(await screen.findByRole('option', { name: 'c' }));

      await user.click(screen.getByTestId('remove-b'));
      await user.click(screen.getByTestId('remove-c'));

      // Now no fallback remains; value should reset to null
      await waitFor(() => {
        flush();
        expect(trigger).toHaveTextContent('');
      });

      await user.click(trigger);

      const options = await screen.findAllByRole('option');
      options.forEach((opt) => {
        expect(opt).not.toHaveAttribute('data-selected');
      });
    });

    it('falls back to null when both selected and initial default are removed (controlled)', async () => {
      function TestControlled() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal<string | null>('c');
        return (
          <div>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-b"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'b'))}
            >
              Remove B
            </button>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <TestControlled />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');

      await user.click(screen.getByTestId('remove-b'));
      await user.click(screen.getByTestId('remove-c'));

      await user.click(trigger);

      const options = await screen.findAllByRole('option');
      options.forEach((opt) => {
        expect(opt).not.toHaveAttribute('data-selected');
      });
    });
  });

  describe('typeahead', () => {
    it('matches an item by its label when the rendered text differs', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner alignItemWithTrigger={false}>
              <Select.Popup>
                <Select.Item value="us" label="United States">
                  <Select.ItemText>Option 1</Select.ItemText>
                </Select.Item>
                <Select.Item value="fr" label="France">
                  <Select.ItemText>Option 2</Select.ItemText>
                </Select.Item>
                <Select.Item value="ca" label="Canada">
                  <Select.ItemText>Option 3</Select.ItemText>
                </Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'Option 1' })).toHaveFocus();
      });

      // Only the label matches; the rendered text is "Option 2".
      await user.keyboard('fr');

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'Option 2' })).toHaveFocus();
      });
    });

    it('starts a new search after focus leaves the select', async () => {
      render(() => (
        <div>
          <Select.Root>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apple">apple</Select.Item>
                  <Select.Item value="banana">banana</Select.Item>
                  <Select.Item value="avocado">avocado</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <button data-testid="outside">outside</button>
        </div>
      ));
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      await focus(trigger);
      await user.keyboard('b');
      expect(screen.getByTestId('value').textContent).toBe('banana');

      // Leaving and returning within the typeahead timeout must not continue the "b" search.
      screen.getByTestId('outside').focus();
      trigger.focus();
      await flushMicrotasks();
      await user.keyboard('a');

      expect(screen.getByTestId('value').textContent).toBe('avocado');
    });

    it('skips disabled items and commits the next match via typeahead on a closed trigger', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apricot" disabled>
                    apricot
                  </Select.Item>
                  <Select.Item value="avocado">avocado</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');

      // "apricot" and "avocado" both start with "a", but "apricot" is disabled. A single "a"
      // keypress must skip the disabled "apricot" and land on "avocado" — like native `<select>`
      // and arrow-key navigation — not stop on (or bail at) the disabled match.
      await focus(trigger);
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('avocado');
    });

    it('commits typeahead on a closed trigger when items are provided', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <Select.Root
            items={{ apple: 'Apple', cherry: 'Cherry' }}
            value={value()}
            onValueChange={(v) => setValue(v)}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="apple">Apple</Select.Item>
                  <Select.Item value="cherry">Cherry</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');

      // The popup is never opened. With `items` provided the value-change effect no longer
      // force-mounts, so this pins the load-bearing claim that the trigger's own onFocus
      // force-mount still registers the list for closed-trigger typeahead.
      await focus(trigger);
      await user.keyboard('c');
      expect(valueEl.textContent).toBe('Cherry');
    });

    it('commits nothing when the only typeahead match is disabled (closed trigger)', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="cherry">cherry</Select.Item>
                  <Select.Item value="banana" disabled>
                    banana
                  </Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');

      // "banana" is the only "b" item and it's disabled, so there is no selectable match.
      await focus(trigger);
      await user.keyboard('b');
      expect(valueEl.textContent).toBe('');
    });

    it('does not let a disabled double-letter item block rapid cycling among enabled matches', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
            <Select.Trigger data-testid="trigger">
              <Select.Value data-testid="value" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="aaron" disabled>
                    aaron
                  </Select.Item>
                  <Select.Item value="apple">apple</Select.Item>
                  <Select.Item value="avocado">avocado</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');

      // The disabled "aaron" has a doubled first letter, which would otherwise disable
      // rapid same-letter cycling. Because disabled items are skipped while matching, they
      // must not count toward that guard: pressing "a" twice should cycle apple -> avocado.
      await focus(trigger);
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('apple');
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('avocado');
    });

    it('starts from the first match after value reset (closed)', async () => {
      function App() {
        const [value, setValue] = signal<string | null>(null);
        return (
          <>
            <button data-testid="reset" onClick={() => setValue(null)}>
              Reset
            </button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value data-testid="value" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="a1">A1</Select.Item>
                    <Select.Item value="a2">A2</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');
      const resetBtn = screen.getByTestId('reset');

      await focus(trigger);
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('a1');

      await user.click(resetBtn);

      await focus(trigger);
      await user.keyboard('a');
      expect(valueEl.textContent).toBe('a1');
    });

    it('does not jump matches after a closed-state value reset', async () => {
      function App() {
        const [value, setValue] = signal<string | null>('dog');
        return (
          <>
            <button data-testid="set-car" onClick={() => setValue('car')}>
              Set car
            </button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value data-testid="value" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="car">car</Select.Item>
                    <Select.Item value="cat">cat</Select.Item>
                    <Select.Item value="dog">dog</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      const valueEl = screen.getByTestId('value');
      const setCarButton = screen.getByTestId('set-car');

      expect(valueEl.textContent).toBe('dog');

      await user.click(setCarButton);
      expect(valueEl.textContent).toBe('car');

      await focus(trigger);
      await user.keyboard('c');
      expect(valueEl.textContent).toBe('cat');

      await user.keyboard('a');
      expect(valueEl.textContent).toBe('cat');
    });
  });

  describe('prop: multiple', () => {
    it('removes selections that no longer exist', async () => {
      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        return (
          <div>
            <Select.Root multiple defaultValue={['a', 'c']}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(it) => <Select.Item value={it}>{it}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button
              data-testid="remove-a"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'a'))}
            >
              Remove A
            </button>
            <button
              data-testid="remove-c"
              onClick={() => setItems((prev) => prev.filter((i) => i !== 'c'))}
            >
              Remove C
            </button>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');
      await user.click(trigger);

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      });
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');

      // Remove one of the selected items; remaining selection should persist
      await user.click(screen.getByTestId('remove-c'));

      await user.click(trigger);

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      });
      expect(screen.queryByRole('option', { name: 'c' })).toBe(null);

      // Remove the last selected item; selection should become empty
      await user.click(screen.getByTestId('remove-a'));

      await user.click(trigger);

      const options = await screen.findAllByRole('option');
      options.forEach((opt) => {
        expect(opt).not.toHaveAttribute('data-selected');
      });
    });

    it('removes selections replaced without changing the item count', async () => {
      const onValueChange = vi.fn();

      function Test() {
        const [items, setItems] = signal(['a', 'b', 'c']);
        const [value, setValue] = signal(['a', 'c']);

        return (
          <div>
            <Select.Root
              multiple
              defaultOpen
              value={value()}
              onValueChange={(nextValue) => {
                setValue(nextValue);
                onValueChange(nextValue);
              }}
            >
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button onClick={() => setItems(['a', 'b', 'd'])}>Replace C with D</button>
          </div>
        );
      }

      render(() => <Test />);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');

      fireEvent.click(screen.getByRole('button', { name: 'Replace C with D' }));

      await waitFor(() => {
        flush();
        expect(onValueChange.mock.lastCall?.[0]).toEqual(['a']);
      });
      flush();
      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'd' })).not.toHaveAttribute('data-selected');
    });

    it('should allow multiple selections when multiple is true', async () => {
      const handleValueChange = vi.fn();

      function App() {
        const [value, setValue] = signal<any[]>([]);

        return (
          <Select.Root
            multiple
            value={value()}
            onValueChange={(newValue) => {
              setValue(newValue);
              handleValueChange(newValue);
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await flushMicrotasks();

      const optionA = await screen.findByRole('option', { name: 'a' });
      await user.click(optionA);
      await flushMicrotasks();

      expect(handleValueChange.mock.calls[0][0]).toEqual(['a']);
      expect(optionA).toHaveAttribute('data-selected', '');

      const optionB = screen.getByRole('option', { name: 'b' });
      await user.click(optionB);
      await flushMicrotasks();

      expect(handleValueChange.mock.calls[1][0]).toEqual(['a', 'b']);
      expect(optionA).toHaveAttribute('data-selected', '');
      expect(optionB).toHaveAttribute('data-selected', '');

      expect(screen.getByRole('listbox')).not.toBe(null);
    });

    it('keeps the selection when items are added and none of the selected ones are removed', async () => {
      const handleValueChange = vi.fn();

      function App() {
        const [items, setItems] = signal(['a', 'b']);

        return (
          <div>
            <Select.Root multiple open defaultValue={['a']} onValueChange={handleValueChange}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()}>
                      {(item) => <Select.Item value={item}>{item}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <button data-testid="add" onClick={() => setItems((prev) => [...prev, 'c'])}>
              Add C
            </button>
          </div>
        );
      }

      render(() => <App />);
      const user = setupUser();

      expect(await screen.findByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');

      await user.click(screen.getByTestId('add'));

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).not.toBe(null);
      });

      // Growing the list must not rewrite a still-valid selection.
      expect(handleValueChange).not.toHaveBeenCalled();
      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
    });

    it('should deselect items when clicked again in multiple mode', async () => {
      const handleValueChange = vi.fn();

      function App() {
        const [value, setValue] = signal(['a', 'b']);

        return (
          <Select.Root
            multiple
            value={value()}
            onValueChange={(newValue) => {
              setValue(newValue);
              handleValueChange(newValue);
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await flushMicrotasks();

      const optionA = await screen.findByRole('option', { name: 'a' });
      const optionB = screen.getByRole('option', { name: 'b' });

      expect(optionA).toHaveAttribute('data-selected', '');
      expect(optionB).toHaveAttribute('data-selected', '');

      await user.click(optionA);
      await flushMicrotasks();

      expect(handleValueChange.mock.calls[0][0]).toEqual(['b']);
      expect(optionA).not.toHaveAttribute('data-selected');
      expect(optionB).toHaveAttribute('data-selected', '');
    });

    it('should update selected items when the controlled value prop changes while open', async () => {
      const [value, setValue] = signal(['a', 'b']);
      render(() => (
        <Select.Root multiple value={value()}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');

      setValue(['b']);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'a' })).not.toHaveAttribute('data-selected');
    });

    it('keeps the active index on a deselected item in multiple mode', async () => {
      render(() => (
        <Select.Root multiple value={['a']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);

      const optionB = await screen.findByRole('option', { name: 'b' });

      await user.click(optionB);

      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });

      await user.click(optionB);

      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
    });

    it('highlights the first selected item in rendered order regardless of value order', async () => {
      // `a` renders first but sits in the middle of the value array, so neither end of that
      // array points at it and only the rendered order does.
      render(() => (
        <Select.Root multiple defaultValue={['b', 'a', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));

      const optionA = await screen.findByRole('option', { name: 'a' });
      await waitFor(() => {
        expect(optionA).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-highlighted');
      expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
    });

    it('re-elects the anchor when the anchor item value changes in place', async () => {
      const [replaceA, setReplaceA] = signal(false);
      function App() {
        return (
          <Select.Root multiple defaultValue={['a', 'c']}>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  {/* A lone conditional child of a part is read untracked; `Show` updates. */}
                  <Select.Item value={replaceA() ? 'x' : 'a'}>
                    <Show when={replaceA()} fallback="a">
                      x
                    </Show>
                  </Select.Item>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      // The list only mounts on the first open, and stays mounted once closed. Opening
      // first is what makes the swap below happen in place, on items that already
      // registered their values and elected an anchor.
      const trigger = screen.getByTestId('trigger');
      await user.click(trigger);
      await screen.findByRole('option', { name: 'a' });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      setReplaceA(true);
      await flushMicrotasks();

      await user.click(trigger);

      const optionC = await screen.findByRole('option', { name: 'c' });
      await waitFor(() => {
        expect(optionC).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'x' })).not.toHaveAttribute('data-highlighted');
    });

    it('moves the anchor to the next selected item when the anchor item leaves the list', async () => {
      const [trimmed, setTrimmed] = signal(false);
      function App() {
        return (
          <Select.Root multiple defaultValue={['a', 'b', 'c']}>
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Show when={!trimmed()}>
                    <Select.Item value="a">a</Select.Item>
                  </Show>
                  <Select.Item value="b">b</Select.Item>
                  <Select.Item value="c">c</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      // The items have to register under the full list before one of them can leave it.
      await user.click(screen.getByTestId('trigger'));
      await screen.findByRole('option', { name: 'a' });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      setTrimmed(true);
      await flushMicrotasks();

      await user.click(screen.getByTestId('trigger'));

      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
    });

    it('re-anchors backwards when a new isItemEqualToValue identity re-runs every item', async () => {
      // Upstream: an inline comparer gives every render a new identity, so all item effects
      // re-run. Solid components run once; this keeps the scenario (the anchor moving to an
      // earlier item after a controlled value change).
      interface Option {
        id: number;
      }
      const options: Option[] = [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }];
      const [value, setValue] = signal<Option[]>([{ id: 2 }, { id: 3 }]);

      function App() {
        return (
          <Select.Root
            multiple
            value={value()}
            isItemEqualToValue={(a: Option, b: Option) => a.id === b.id}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value>{() => 'value'}</Select.Value>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <For each={options}>
                    {(option) => (
                      <Select.Item value={option}>
                        <Select.ItemText>{`opt-${option.id}`}</Select.ItemText>
                      </Select.Item>
                    )}
                  </For>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'opt-2' })).toHaveAttribute('data-highlighted');
      });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      setValue([{ id: 0 }, { id: 1 }]);
      await flushMicrotasks();

      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'opt-0' })).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'opt-1' })).not.toHaveAttribute('data-highlighted');
    });

    it('anchors to the first selected item when opened with the keyboard', async () => {
      render(() => (
        <Select.Root multiple defaultValue={['b', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.keyboard('{Tab}');
      expect(screen.getByTestId('trigger')).toHaveFocus();
      await user.keyboard('{ArrowDown}');

      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
    });

    it('continues arrow navigation from the anchor rather than the top of the list', async () => {
      render(() => (
        <Select.Root multiple defaultValue={['b', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
                <Select.Item value="d">d</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));
      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
      // Focus reaches the anchor asynchronously. Keys sent before it lands are lost.
      await waitFor(() => {
        expect(optionB).toHaveFocus();
      });

      // The next item after the anchor, not `a` at the top.
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-highlighted');
      });

      await user.keyboard('{ArrowUp}');
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
    });

    it('keeps the highlight on an item deselected with the keyboard', async () => {
      render(() => (
        <Select.Root multiple defaultValue={['b', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));
      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
      // Focus reaches the anchor asynchronously. Keys sent before it lands are lost.
      await waitFor(() => {
        expect(optionB).toHaveFocus();
      });

      await user.keyboard('{Enter}');
      await waitFor(() => {
        expect(optionB).toHaveAttribute('aria-selected', 'false');
      });
      expect(optionB).toHaveAttribute('data-highlighted');
    });

    it('keeps the highlight on an item deselected with the keyboard when item values are recreated', async () => {
      // Upstream: the controlled value re-renders the items, which recreates their values. Solid
      // components run once, so the item values stay stable here; the scenario is kept.
      function Test() {
        const [value, setValue] = signal([{ id: 'b' }, { id: 'c' }]);
        return (
          <Select.Root
            multiple
            value={value()}
            onValueChange={(v) => setValue(v)}
            isItemEqualToValue={(item, selected) => item.id === selected.id}
            itemToStringLabel={(item: { id: string }) => item.id}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <For each={['a', 'b', 'c']}>
                    {(id) => <Select.Item value={{ id }}>{id}</Select.Item>}
                  </For>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <Test />);
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));
      const optionB = await screen.findByRole('option', { name: 'b' });
      await waitFor(() => {
        expect(optionB).toHaveFocus();
      });
      expect(optionB).toHaveAttribute('data-highlighted');

      await user.keyboard('{Enter}');
      await waitFor(() => {
        expect(optionB).toHaveAttribute('aria-selected', 'false');
      });
      expect(optionB).toHaveAttribute('data-highlighted');
      expect(optionB).toHaveFocus();
    });

    it('anchors to the first selected item in rendered order across groups', async () => {
      // `spinach` renders first but is not the last value, so anchoring to the rendered order
      // and anchoring to the end of the value array give different answers.
      render(() => (
        <Select.Root multiple defaultValue={['spinach', 'plum']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Group>
                  <Select.GroupLabel>Vegetables</Select.GroupLabel>
                  <Select.Item value="artichoke">artichoke</Select.Item>
                  <Select.Item value="spinach">spinach</Select.Item>
                </Select.Group>
                <Select.Group>
                  <Select.GroupLabel>Fruits</Select.GroupLabel>
                  <Select.Item value="apple">apple</Select.Item>
                  <Select.Item value="plum">plum</Select.Item>
                </Select.Group>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('trigger'));

      const spinachItem = await screen.findByRole('option', { name: 'spinach' });
      await waitFor(() => {
        expect(spinachItem).toHaveAttribute('data-highlighted');
      });
      expect(screen.getByRole('option', { name: 'plum' })).not.toHaveAttribute('data-highlighted');
    });

    it('should handle defaultValue as array in multiple mode', async () => {
      render(() => (
        <Select.Root multiple defaultValue={['a', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-selected');
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');
    });

    it('should serialize multiple values correctly for form submission', async () => {
      const { container } = render(() => (
        <Select.Root multiple name="select" value={['a', 'c']}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const hiddenInputs = container.querySelectorAll(
        '[name="select"]',
      ) as NodeListOf<HTMLInputElement>;
      expect(hiddenInputs).toHaveLength(2);
      const values = Array.from(hiddenInputs).map((input) => input.value);
      expect(values).toEqual(['a', 'c']);
    });

    it('should serialize empty array as empty string in multiple mode', async () => {
      const { container } = render(() => (
        <Select.Root multiple name="select">
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      // In multiple mode with empty array, no hidden inputs with name should exist
      const namedHiddenInputs = container.querySelectorAll('[name="select"]');
      expect(namedHiddenInputs).toHaveLength(0);

      // But the main input should have the serialized empty value for Field validation purposes
      const mainInput = container.querySelector<HTMLInputElement>('input[aria-hidden="true"]');
      expect(mainInput).not.toBe(null);
      expect(mainInput?.value).toBe('');
    });

    it('does not mark the hidden input as required when selection exists', async () => {
      render(() => (
        <Select.Root multiple required name="select" value={['a']}>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
        </Select.Root>
      ));

      const hiddenInput = screen.getByRole('textbox', { hidden: true });
      expect(hiddenInput).not.toBe(null);
      expect(hiddenInput).not.toHaveAttribute('required');
    });

    it('keeps the hidden input required when no selection exists', async () => {
      render(() => (
        <Select.Root multiple required name="select" value={[]}>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
        </Select.Root>
      ));

      const hiddenInput = screen.getByRole('textbox', { hidden: true });
      expect(hiddenInput).not.toBe(null);
      expect(hiddenInput).toHaveAttribute('required');
    });

    it('should not close popup when selecting items in multiple mode', async () => {
      render(() => (
        <Select.Root multiple>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await flushMicrotasks();

      await waitFor(() => {
        expect(screen.getByRole('listbox')).not.toBe(null);
      });

      const optionA = await screen.findByRole('option', { name: 'a' });
      await user.click(optionA);
      await flushMicrotasks();

      expect(screen.getByRole('listbox')).not.toBe(null);

      const optionB = screen.getByRole('option', { name: 'b' });
      await user.click(optionB);
      await flushMicrotasks();

      expect(screen.getByRole('listbox')).not.toBe(null);
    });

    it('should close popup in single select mode', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      const trigger = screen.getByTestId('trigger');

      await user.click(trigger);
      await flushMicrotasks();

      await waitFor(() => {
        expect(screen.getByRole('listbox')).not.toBe(null);
      });

      const optionA = await screen.findByRole('option', { name: 'a' });
      await user.click(optionA);
      await flushMicrotasks();

      await waitFor(() => {
        flush();
        expect(screen.queryByRole('listbox')).toBe(null);
      });
    });

    it('should update selected items when value prop changes', async () => {
      const [value, setValue] = signal(['a']);
      render(() => (
        <Select.Root multiple value={value()}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(await screen.findByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-selected');

      setValue(['a', 'b', 'c']);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-selected', '');
    });
  });

  describe('prop: isItemEqualToValue', () => {
    it('matches object values using the provided comparator', async () => {
      const users = [
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' },
      ];

      render(() => (
        <Select.Root
          value={{ id: 2, name: 'Bob' }}
          itemToStringLabel={(item) => item.name}
          itemToStringValue={(item) => String(item.id)}
          isItemEqualToValue={(item, value) => item.id === value.id}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={users}>{(user) => <Select.Item value={user}>{user.name}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveTextContent('Bob');

      fireEvent.click(trigger);

      await waitFor(() => {
        flush();
        expect(screen.getByRole('option', { name: 'Bob' })).toHaveAttribute('data-selected', '');
      });
    });

    it('matches object values when the popup is mounted on the initial render', async () => {
      const users = [
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' },
      ];

      render(() => (
        <Select.Root
          defaultOpen
          value={{ id: 2, name: 'Bob' }}
          itemToStringLabel={(item) => item.name}
          itemToStringValue={(item) => String(item.id)}
          isItemEqualToValue={(item, value) => item.id === value.id}
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={users}>{(user) => <Select.Item value={user}>{user.name}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'Bob' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'Alice' })).not.toHaveAttribute('data-selected');
    });

    it('passes item as the first comparator argument in multiple mode', async () => {
      const users = [
        { id: 1, name: 'Alice', source: 'item' },
        { id: 2, name: 'Bob', source: 'item' },
      ];

      render(() => (
        <Select.Root
          multiple
          defaultOpen
          defaultValue={[{ id: 2, name: 'Bob', source: 'selected' }]}
          itemToStringLabel={(item) => item.name}
          itemToStringValue={(item) => String(item.id)}
          isItemEqualToValue={(item, value) =>
            item.id === value.id && item.source === 'item' && value.source === 'selected'
          }
        >
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={users}>{(user) => <Select.Item value={user}>{user.name}</Select.Item>}</For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      const option = screen.getByRole('option', { name: 'Bob' });
      expect(option).toHaveAttribute('data-selected', '');

      fireEvent.click(option);

      await waitFor(() => {
        flush();
        expect(screen.getByRole('option', { name: 'Bob' })).not.toHaveAttribute('data-selected');
      });
    });
  });

  describe('prop: onItemHighlighted', () => {
    it('reports the highlighted value and index with the reason for each change', async () => {
      const onItemHighlighted = vi.fn();
      render(() => (
        <Select.Root onItemHighlighted={onItemHighlighted}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      const reports = () =>
        onItemHighlighted.mock.calls.map(([value, details]) => [
          value,
          details.reason,
          details.index,
        ]);

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      await user.hover(screen.getByRole('option', { name: 'c' }));
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-highlighted');
      });
      await user.unhover(screen.getByRole('option', { name: 'c' }));
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
      });
      await user.keyboard('[ArrowUp]');
      await user.keyboard('[Escape]');
      await waitFor(() => {
        flush();
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      expect(reports()).toEqual([
        ['a', REASONS.none, 0],
        ['b', REASONS.keyboard, 1],
        ['c', REASONS.pointer, 2],
        [undefined, REASONS.pointer, -1],
        ['c', REASONS.keyboard, 2],
        [undefined, REASONS.none, -1],
      ]);
    });

    it('reports a typeahead match as a keyboard highlight', async () => {
      const onItemHighlighted = vi.fn();
      render(() => (
        <Select.Root onItemHighlighted={onItemHighlighted}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="apple">Apple</Select.Item>
                <Select.Item value="banana">Banana</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
      });
      onItemHighlighted.mockClear();

      await user.keyboard('b');
      await waitFor(() => {
        expect(onItemHighlighted).toHaveBeenCalledTimes(1);
      });
      expect(onItemHighlighted.mock.calls[0][0]).toBe('banana');
      expect(onItemHighlighted.mock.calls[0][1].reason).toBe(REASONS.keyboard);
    });
  });

  describe('prop: highlightItemOnHover', () => {
    it('highlights an item on mouse move by default', async () => {
      render(() => (
        <Select.Root defaultOpen>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      await flushMicrotasks();

      const optionB = screen.getByRole('option', { name: 'b' });
      await user.hover(optionB);

      await waitFor(() => {
        expect(optionB).toHaveAttribute('data-highlighted');
      });
    });

    it('does not highlight items from mouse movement when disabled', async () => {
      render(() => (
        <Select.Root defaultOpen highlightItemOnHover={false}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      await flushMicrotasks();

      const optionB = screen.getByRole('option', { name: 'b' });
      await user.hover(optionB);

      await flushMicrotasks();

      expect(optionB).not.toHaveAttribute('data-highlighted');
    });

    it('does not remove highlight when mousing out of popup when disabled', async () => {
      render(() => (
        <Select.Root defaultOpen highlightItemOnHover={false}>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      await flushMicrotasks();

      const optionA = screen.getByRole('option', { name: 'a' });
      await user.hover(optionA);

      const popup = screen.getByRole('listbox');
      await waitFor(() => {
        expect(popup).toHaveFocus();
      });

      await user.keyboard('{ArrowDown}');

      await waitFor(() => {
        expect(optionA).toHaveAttribute('data-highlighted');
      });

      await user.unhover(popup);

      await waitFor(() => {
        expect(optionA).toHaveAttribute('data-highlighted');
      });
    });
  });

  describe('groups', () => {
    it('navigates across groups without stopping on labels or separators', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner alignItemWithTrigger={false}>
              <Select.Popup>
                <Select.Group>
                  <Select.GroupLabel>Fruits</Select.GroupLabel>
                  <Select.Item value="apple">apple</Select.Item>
                  <Select.Item value="banana">banana</Select.Item>
                </Select.Group>
                <Select.Separator />
                <Select.Group>
                  <Select.GroupLabel>Vegetables</Select.GroupLabel>
                  <Select.Item value="carrot">carrot</Select.Item>
                  <Select.Item value="leek">leek</Select.Item>
                </Select.Group>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'apple' })).toHaveFocus();
      });

      await user.keyboard('{ArrowDown}{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'carrot' })).toHaveFocus();
      });

      await user.keyboard('{End}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'leek' })).toHaveFocus();
      });

      await user.keyboard('{Home}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'apple' })).toHaveFocus();
      });
    });
  });

  describe('opening', () => {
    it('does not carry an ArrowUp opening over to a later pointer opening', async () => {
      // A selected item claims the keyboard opening, so the ArrowUp is never consumed.
      function Test() {
        const [value, setValue] = signal<string | null>('b');
        return (
          <div>
            <button data-testid="clear" onClick={() => setValue(null)}>
              Clear
            </button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner alignItemWithTrigger={false}>
                  <Select.Popup>
                    <Select.Item value="a">a</Select.Item>
                    <Select.Item value="b">b</Select.Item>
                    <Select.Item value="c">c</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        );
      }

      render(() => <Test />);
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');
      await focus(trigger);
      await user.keyboard('{ArrowUp}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'b' })).toHaveFocus();
      });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
      });

      await user.click(screen.getByTestId('clear'));
      await user.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('listbox')).toHaveFocus();
      });
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'c' })).not.toHaveAttribute('data-highlighted');
    });
  });

  describe('closing', () => {
    it('reports a close after the parent declined an open without canceling it', async () => {
      const handleOpenChange = vi.fn();
      const actionsRef: { current: Select.Root.Actions | null } = { current: null };

      function App() {
        const [open, setOpen] = signal(false);
        return (
          <Select.Root
            actionsRef={actionsRef}
            open={open()}
            onOpenChange={(nextOpen, eventDetails) => {
              handleOpenChange(nextOpen, eventDetails.reason);
              if (!nextOpen) {
                setOpen(false);
              }
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(handleOpenChange).toHaveBeenLastCalledWith(true, REASONS.triggerPress);
      });
      expect(screen.queryByRole('listbox')).toBe(null);

      actionsRef.current!.close();
      await flushMicrotasks();

      // The store can't tell a declined open from one the parent applies later, so the close is
      // reported.
      expect(handleOpenChange).toHaveBeenLastCalledWith(false, REASONS.imperativeAction);
    });

    it('does not report a close after the parent canceled an open', async () => {
      const handleOpenChange = vi.fn();
      const actionsRef: { current: Select.Root.Actions | null } = { current: null };

      function App() {
        const [open, setOpen] = signal(false);
        return (
          <Select.Root
            actionsRef={actionsRef}
            open={open()}
            onOpenChange={(nextOpen, eventDetails) => {
              handleOpenChange(nextOpen, eventDetails.reason);
              if (nextOpen) {
                eventDetails.cancel();
              } else {
                setOpen(false);
              }
            }}
          >
            <Select.Trigger data-testid="trigger">
              <Select.Value />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="a">a</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(handleOpenChange).toHaveBeenLastCalledWith(true, REASONS.triggerPress);
      });

      actionsRef.current!.close();
      await flushMicrotasks();

      expect(handleOpenChange.mock.calls).toEqual([[true, REASONS.triggerPress]]);
    });

    it('does not notify the interactions of a close that onOpenChange cancels', async () => {
      const onOpenChange = vi.fn((open: boolean, eventDetails: Select.Root.ChangeEventDetails) => {
        if (!open) {
          eventDetails.cancel();
        }
      });
      const handleInteractionOpenChange = vi.fn();

      function InteractionOpenChangeListener() {
        const store = useSelectRootContext();
        onSettled(() => {
          store.context.events.on('openChange', handleInteractionOpenChange);
          return () => {
            store.context.events.off('openChange', handleInteractionOpenChange);
          };
        });
        return null;
      }

      render(() => (
        <Select.Root defaultOpen onOpenChange={onOpenChange}>
          <InteractionOpenChangeListener />
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      expect(await screen.findByRole('listbox')).not.toBe(null);
      await flushMicrotasks();

      await user.keyboard('{Escape}');

      expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.anything());
      expect(screen.getByRole('listbox')).not.toBe(null);
      expect(handleInteractionOpenChange).not.toHaveBeenCalled();
    });
  });

  describe('trigger render cost', () => {
    // Adapted: upstream counts React re-renders of the trigger. Solid components run once; the
    // equivalent is that the trigger's `render` callback isn't called again while navigating.
    it('does not re-render the trigger while navigating the list', async () => {
      let triggerRenders = 0;

      render(() => (
        <Select.Root>
          <Select.Trigger
            render={(props) => {
              triggerRenders += 1;
              return <button type="button" {...props} />;
            }}
          >
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <For each={Array.from({ length: 10 }, (_, index) => index)}>
                  {(index) => <Select.Item value={String(index)}>{`Item ${index}`}</Select.Item>}
                </For>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('combobox'));
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBe(null);
      });
      await flushMicrotasks();

      triggerRenders = 0;
      await user.keyboard('[ArrowDown][ArrowDown][ArrowDown]');
      await flushMicrotasks();

      // See the matching assertion in MenuRoot.test.tsx: the shared list-navigation hook must not
      // rebuild trigger props when the highlight moves.
      expect(triggerRenders).toBe(0);
    });
  });
});
