// Port of packages/react/src/combobox/items/createItems.test.tsx
// 'resolves a server-rendered defaultValue label from the external window' renders
// createItems.fixtures.tsx on the server.
// Adapted: `setProps` becomes signals read through getters, `React.useState`/`useEffect` become
// signals and `onSettled`, `React.useMemo` becomes `createMemo`, `key`ed lists become the List's
// function child (or `<For>`), `act(fn)` becomes `act`/`flush`. A render that throws is checked
// synchronously (Solid renders synchronously). `Combobox.useFilteredItems()` returns an accessor.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createMemo, For, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, renderToString, screen, waitFor } from '../../../test/utils';
import { ExternalWindowCombobox } from './createItems.fixtures';
import { signal } from '../../base-utils/signal';
import { Combobox } from '..';
import { act, flushMicrotasks, setupUser } from '../testUtils';

interface User {
  id: number;
  name: string;
}

const users: User[] = [
  { id: 1, name: 'Alice' },
  { id: 2, name: 'Bob' },
  { id: 3, name: 'Carol' },
];

interface ApiUser {
  id: string;
  name: string;
  role: string;
  email: string;
}

interface AssignmentResponse {
  users: ApiUser[];
  assigneeId: string | null;
}

const apiUsers: ApiUser[] = [
  {
    id: 'user-1',
    name: 'Alice',
    role: 'Engineer',
    email: 'alice@example.com',
  },
  {
    id: 'user-2',
    name: 'Bob',
    role: 'Product manager',
    email: 'bob@example.com',
  },
  {
    id: 'user-3',
    name: 'Carol',
    role: 'Designer',
    email: 'carol@example.com',
  },
];

const getUserId = (user: User) => user.id;
const getUserName = (user: User) => user.name;
const getTypeaheadLabel = (user: User) => (user.id === 2 ? 'Zebra' : 'Yak');

const userItems = Combobox.createItems(users, {
  getValue: (user) => user.id,
  getLabel: (user) => user.name,
});

interface Person {
  id: string;
  name: string;
}

// Created once and reused by more than one root, the way a module-scope collection is.
const sharedPersonItems = Combobox.createItems([] as Person[], {
  getValue: (person: Person) => person.id,
  getLabel: (person: Person) => person.name,
});

function UserList(): JSX.Element {
  return (
    <Combobox.List>
      {(user: User) => <Combobox.Item value={user.id}>{user.name}</Combobox.Item>}
    </Combobox.List>
  );
}

function PopupUserList(): JSX.Element {
  return (
    <Combobox.Portal>
      <Combobox.Positioner>
        <Combobox.Popup>
          <UserList />
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  );
}

describe('Combobox.createItems', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('collection', () => {
    it('rejects an items object that is not a collection', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        expect(() => render(() => <Combobox.Root items={{ a: 'A' } as any} />)).toThrow(
          /not a collection/,
        );
      } finally {
        errorSpy.mockRestore();
      }
    });

    it('treats undefined data as the absence of items rather than as an empty list', () => {
      const pendingItems = Combobox.createItems(undefined as User[] | undefined, {
        getValue: getUserId,
        getLabel: getUserName,
      });

      // Externally supplied results are rendered rather than filtered away by an items prop that
      // holds nothing.
      render(() => (
        <Combobox.Root items={pendingItems} filteredItems={users} defaultValue={2} defaultOpen>
          <Combobox.Input />
          <UserList />
        </Combobox.Root>
      ));

      expect(screen.getAllByRole('option')).toHaveLength(users.length);
    });
  });

  describe('integration', () => {
    it('uses the derived value for selection and resolves the label while closed', async () => {
      const onValueChange = vi.fn();

      render(() => (
        <Combobox.Root items={userItems} defaultOpen onValueChange={onValueChange}>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('option', { name: 'Bob' }));

      expect(onValueChange.mock.lastCall?.[0]).toBe(2);
      expect(screen.getByTestId<HTMLInputElement>('input').value).toBe('Bob');
    });

    // Closes the use case from https://github.com/mui/base-ui/issues/5228
    it('supports rich API-loaded items with primitive ID values end to end', async () => {
      let resolveAssignment = (_response: AssignmentResponse) => {};
      const assignmentRequest = new Promise<AssignmentResponse>((resolve) => {
        resolveAssignment = resolve;
      });
      const api = {
        loadAssignment: vi.fn(() => assignmentRequest),
        saveAssignee: vi.fn(async (_assigneeId: string | null) => {}),
      };

      function App() {
        const [assignment, setAssignment] = signal<AssignmentResponse | undefined>(undefined);

        onSettled(() => {
          let cancelled = false;
          void api.loadAssignment().then((response) => {
            if (!cancelled) {
              setAssignment(response);
            }
          });

          return () => {
            cancelled = true;
          };
        });

        const items = createMemo(() =>
          Combobox.createItems(assignment()?.users, {
            getValue: (u) => u.id,
            getLabel: (u) => u.name,
          }),
        );

        return (
          <Combobox.Root
            items={items()}
            value={assignment()?.assigneeId ?? null}
            onValueChange={(assigneeId) => {
              setAssignment((current) => (current ? { ...current, assigneeId } : current));
              void api.saveAssignee(assigneeId);
            }}
            defaultOpen
          >
            <Combobox.Input data-testid="input" />
            <Combobox.Portal>
              <Combobox.Positioner>
                <Combobox.Popup>
                  <Combobox.List>
                    {(apiUser: ApiUser) => (
                      <Combobox.Item value={apiUser.id}>
                        <strong>{apiUser.name}</strong>
                        <span>{apiUser.role}</span>
                        <span>{apiUser.email}</span>
                      </Combobox.Item>
                    )}
                  </Combobox.List>
                </Combobox.Popup>
              </Combobox.Positioner>
            </Combobox.Portal>
          </Combobox.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const input = screen.getByTestId<HTMLInputElement>('input');

      expect(screen.queryByRole('option')).toBe(null);

      await act(async () => {
        resolveAssignment({
          users: apiUsers,
          assigneeId: 'user-2',
        });
      });

      const bob = await screen.findByRole('option', { name: /Bob/ });

      expect(input).toHaveValue('Bob');
      expect(bob).toHaveAttribute('aria-selected', 'true');
      expect(bob).toHaveTextContent('Product manager');
      expect(bob).toHaveTextContent('bob@example.com');

      await user.clear(input);
      await user.type(input, 'car');

      const carol = screen.getByRole('option', { name: /Carol/ });
      expect(screen.queryByRole('option', { name: /Bob/ })).toBe(null);
      expect(carol).toHaveTextContent('Designer');
      expect(carol).toHaveTextContent('carol@example.com');

      await user.click(carol);

      expect(api.saveAssignee).toHaveBeenCalledWith('user-3');
      expect(input).toHaveValue('Carol');
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));

      await user.click(input);

      expect(await screen.findByRole('option', { name: /Carol/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    // Covers the paginated async-search use case from
    // https://github.com/mui/base-ui/issues/3818.
    it('keeps separately fetched selected metadata outside paginated search results', async () => {
      interface Employee {
        id: string;
        name: string;
        department: string;
      }

      const selectedEmployee: Employee = {
        id: 'employee-100000',
        name: 'Grace Hopper',
        department: 'Platform',
      };
      const firstPage: Employee[] = [
        { id: 'employee-1', name: 'Ada Lovelace', department: 'Research' },
        { id: 'employee-2', name: 'Alan Turing', department: 'Security' },
      ];
      const pageContainingSelection: Employee[] = [
        // A search endpoint can return a different object for the same selected ID.
        { id: 'employee-100000', name: 'Grace Hopper', department: 'Platform' },
        { id: 'employee-3', name: 'Margaret Hamilton', department: 'Flight software' },
      ];
      const onValueChange = vi.fn();
      const [searchResults, setSearchResults] = signal(firstPage);

      function App() {
        const knownEmployees = createMemo(() => [
          selectedEmployee,
          ...searchResults().filter((employee) => employee.id !== selectedEmployee.id),
        ]);
        const items = createMemo(() =>
          Combobox.createItems(knownEmployees(), {
            getValue: (employee) => employee.id,
            getLabel: (employee) => employee.name,
          }),
        );

        return (
          <Combobox.Root
            items={items()}
            filteredItems={searchResults()}
            value={selectedEmployee.id}
            onValueChange={onValueChange}
            defaultOpen
          >
            <Combobox.Input />
            <span data-testid="selected-value">
              <Combobox.Value />
            </span>
            <Combobox.List>
              {(employee: Employee) => (
                <Combobox.Item value={employee.id}>
                  <strong>{employee.name}</strong>
                  <span>{employee.department}</span>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const input = screen.getByRole('combobox');

      expect(input).toHaveValue('Grace Hopper');

      await user.click(input);
      await user.keyboard('{Control>}a{/Control}a');

      expect(screen.queryByRole('option', { name: /Grace Hopper/ })).toBe(null);
      expect(screen.getAllByRole('option')).toHaveLength(2);
      onValueChange.mockClear();

      await act(() => setSearchResults(pageContainingSelection));

      const visibleSelection = screen.getAllByRole('option', { name: /Grace Hopper/ });
      expect(visibleSelection).toHaveLength(1);
      expect(visibleSelection[0]).toHaveAttribute('aria-selected', 'true');

      await act(() => setSearchResults(firstPage));

      expect(screen.queryByRole('option', { name: /Grace Hopper/ })).toBe(null);
      expect(onValueChange).not.toHaveBeenCalled();
      expect(screen.getByTestId('selected-value')).toHaveTextContent('Grace Hopper');
    });

    it('falls back to the raw selected ID when API results are cleared', async () => {
      function App() {
        const [results, setResults] = signal<ApiUser[] | undefined>(apiUsers);
        const [assigneeId, setAssigneeId] = signal<string | null>(null);
        const items = createMemo(() =>
          Combobox.createItems(results(), {
            getValue: (u) => u.id,
            getLabel: (u) => u.name,
          }),
        );

        return (
          <Combobox.Root
            items={items()}
            value={assigneeId()}
            onValueChange={(nextAssigneeId) => {
              setAssigneeId(nextAssigneeId);
              setResults(undefined);
            }}
            defaultOpen
          >
            <Combobox.Input />
            <Combobox.Portal>
              <Combobox.Positioner>
                <Combobox.Popup>
                  <Combobox.List>
                    {(apiUser: ApiUser) => (
                      <Combobox.Item value={apiUser.id}>{apiUser.name}</Combobox.Item>
                    )}
                  </Combobox.List>
                </Combobox.Popup>
              </Combobox.Positioner>
            </Combobox.Portal>
          </Combobox.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();
      const input = screen.getByRole('combobox');

      await user.click(screen.getByRole('option', { name: 'Carol' }));

      expect(input).toHaveValue('user-3');
      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
    });

    it('keeps nullish entries out of the accessors and out of filtered results', async () => {
      // A hole in otherwise well-typed data, which is how it reaches a collection in practice.
      const sourceItems = [null, users[0]] as unknown as User[];
      const getValue = vi.fn((u: User) => u.id);

      function App() {
        const items = Combobox.createItems(sourceItems, {
          getValue,
          getLabel: getUserName,
        });
        return (
          <Combobox.Root items={items} filteredItems={[users[0]]} defaultValue={1} defaultOpen>
            <Combobox.Input data-testid="input" />
            <Combobox.List>
              {(u: User | null) => u && <Combobox.Item value={u.id}>{u.name}</Combobox.Item>}
            </Combobox.List>
          </Combobox.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      expect(screen.getByTestId('input')).toHaveValue('Alice');

      // A hole reaches the render callback while there is no query, exactly as it does for a
      // plain `items` array, but it is dropped as soon as filtering runs.
      await user.type(screen.getByTestId('input'), 'a');

      expect(screen.getAllByRole('option')).toHaveLength(1);
      expect(screen.getByRole('option', { name: 'Alice' })).not.toBe(null);
      expect(getValue.mock.calls.every(([item]) => item != null)).toBe(true);
    });

    it('treats a non-array items field as item data rather than as a group', async () => {
      const onValueChange = vi.fn();
      // Only an actual `items` array marks a group; unrelated or optional fields stay item data.
      const records = [
        { id: 1, name: 'Alice', items: undefined },
        { id: 2, name: 'Bob', items: 3 },
      ];
      const recordItems = Combobox.createItems(records, {
        getValue: (record) => record.id,
        getLabel: (record) => record.name,
      });

      render(() => (
        <Combobox.Root items={recordItems} defaultOpen onValueChange={onValueChange}>
          <Combobox.Input data-testid="input" />
          <Combobox.List>
            {(record: (typeof records)[number]) => (
              <Combobox.Item value={record.id}>{record.name}</Combobox.Item>
            )}
          </Combobox.List>
        </Combobox.Root>
      ));
      const user = setupUser();

      expect(screen.getAllByRole('option')).toHaveLength(2);

      await user.click(screen.getByRole('option', { name: 'Bob' }));

      expect(onValueChange.mock.lastCall?.[0]).toBe(2);
      expect(screen.getByTestId('input')).toHaveValue('Bob');
    });

    it('treats an array-valued items field as a group when its declared type is unknown', () => {
      interface BroadRecord {
        id: string;
        items: unknown;
      }

      const records: BroadRecord[] = [{ id: 'people', items: [users[0]] }];
      // @ts-expect-error A broad `items` field is rejected because its runtime value may be an array.
      const items = Combobox.createItems(records, {
        getValue: (u: User) => u.id,
        getLabel: (u: User) => u.name,
      });

      render(() => (
        <Combobox.Root items={items} defaultValue={1}>
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      expect(screen.getByTestId('input')).toHaveValue('Alice');
    });

    it('renders a sentinel item for the empty selection like any other item', () => {
      const withSentinel = [{ id: 'none', name: 'None' }, ...apiUsers];
      const items = Combobox.createItems(withSentinel, {
        getValue: (item) => item.id,
        getLabel: (item) => item.name,
      });

      render(() => (
        <Combobox.Root items={items} defaultValue="none">
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      expect(screen.getByTestId('input')).toHaveValue('None');
    });

    it('resolves the label of an initially selected value', () => {
      render(() => (
        <Combobox.Root items={userItems} defaultValue={3}>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));

      expect(screen.getByTestId<HTMLInputElement>('input').value).toBe('Carol');
    });

    it('renders an empty list while the data is undefined and fills in once it loads', async () => {
      const [data, setData] = signal<User[] | undefined>(undefined);

      function App() {
        const items = createMemo(() =>
          Combobox.createItems(data(), {
            getValue: getUserId,
            getLabel: getUserName,
          }),
        );
        return (
          <Combobox.Root items={items()} defaultOpen>
            <Combobox.Input data-testid="input" />
            <UserList />
          </Combobox.Root>
        );
      }

      render(() => <App />);

      expect(screen.queryAllByRole('option')).toHaveLength(0);

      await act(() => setData(users));

      expect(screen.getAllByRole('option')).toHaveLength(3);
    });

    it('resolves and degrades the selected label as the data loads and shrinks', async () => {
      const [data, setData] = signal<User[] | undefined>(undefined);

      function App() {
        const items = createMemo(() =>
          Combobox.createItems(data(), {
            getValue: getUserId,
            getLabel: getUserName,
          }),
        );
        return (
          <Combobox.Root items={items()} defaultValue={3}>
            <Combobox.Input data-testid="input" />
          </Combobox.Root>
        );
      }

      render(() => <App />);

      expect(screen.getByTestId('input')).toHaveValue('3');

      await act(() => setData(users));

      expect(screen.getByTestId('input')).toHaveValue('Carol');

      await act(() => setData([users[0]]));

      expect(screen.getByTestId('input')).toHaveValue('3');
    });

    it('highlights an initially selected derived value when opened', async () => {
      render(() => (
        <Combobox.Root items={userItems} defaultValue={3}>
          <Combobox.Input data-testid="input" />
          <PopupUserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByTestId('input'));

      expect(await screen.findByRole('option', { name: 'Carol' })).toHaveAttribute(
        'data-highlighted',
      );
    });

    it('highlights an initially selected derived value on mount when inline', async () => {
      render(() => (
        <Combobox.Root items={userItems} inline open defaultValue={3}>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));

      const input = screen.getByTestId('input');
      const carol = screen.getByRole('option', { name: 'Carol' });

      await waitFor(() => expect(carol).toHaveAttribute('data-highlighted'));
      expect(input).toHaveAttribute('aria-activedescendant', carol.id);
    });

    it('renders the selected label via Combobox.Value', () => {
      render(() => (
        <Combobox.Root items={userItems} defaultValue={1}>
          <Combobox.Input />
          <span data-testid="value">
            <Combobox.Value />
          </span>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Alice');
    });

    it('filters items by their derived labels', async () => {
      render(() => (
        <Combobox.Root items={userItems} defaultOpen>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.type(screen.getByTestId('input'), 'bo');

      expect(screen.queryByRole('option', { name: 'Alice' })).toBe(null);
      expect(screen.getByRole('option', { name: 'Bob' })).not.toBe(null);
    });

    it('keeps filtering on the collection label when itemToStringLabel is provided', async () => {
      render(() => (
        <Combobox.Root
          items={userItems}
          itemToStringLabel={(id: number) => `User ${id}`}
          defaultOpen
        >
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.type(screen.getByTestId('input'), 'bo');

      expect(screen.queryByRole('option', { name: 'Alice' })).toBe(null);
      expect(screen.getByRole('option', { name: 'Bob' })).not.toBe(null);
    });

    it('falls back to itemToStringLabel only for values the collection cannot resolve', async () => {
      // The prop covers what the data is missing; items the collection owns keep their `getLabel`
      // result, so a cache only has to know about the values that left the data.
      const labelCache = new Map([[99, 'Archived user']]);
      const [value, setValue] = signal(2);

      render(() => (
        <Combobox.Root
          items={userItems}
          value={value()}
          itemToStringLabel={(id: number) => labelCache.get(id) ?? `User ${id}`}
        >
          <Combobox.Input data-testid="input" />
          <span data-testid="value">
            <Combobox.Value />
          </span>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('input')).toHaveValue('Bob');
      expect(screen.getByTestId('value')).toHaveTextContent('Bob');

      await act(() => setValue(99));

      expect(screen.getByTestId('input')).toHaveValue('Archived user');
      expect(screen.getByTestId('value')).toHaveTextContent('Archived user');
    });

    it('uses the root locale for filtering', async () => {
      const cities = ['Isparta', 'İzmir'];
      const items = Combobox.createItems(cities, {
        getValue: (city) => city,
        getLabel: (city) => city,
      });

      render(() => (
        <Combobox.Root items={items} locale="tr" defaultOpen>
          <Combobox.Input data-testid="input" />
          <Combobox.List>
            {(city: string) => <Combobox.Item value={city}>{city}</Combobox.Item>}
          </Combobox.List>
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.type(screen.getByTestId('input'), 'i');

      expect(screen.queryByRole('option', { name: 'Isparta' })).toBe(null);
      expect(screen.getByRole('option', { name: 'İzmir' })).not.toBe(null);
    });

    it('updates a selected label when a stable accessor returns a new result', async () => {
      // Solid: the accessor reads a signal, so the labels derived from it track the change
      // (upstream re-renders the root with a new `locale`).
      const [language, setLanguage] = signal<'en' | 'es'>('en');
      const items = Combobox.createItems(users, {
        getValue: getUserId,
        getLabel: (u) => (language() === 'es' && u.id === 1 ? 'Alicia' : u.name),
      });
      const [locale, setLocale] = signal<'en' | 'es'>('en');

      render(() => (
        <Combobox.Root items={items} defaultValue={1} locale={locale()}>
          <Combobox.Input data-testid="input" />
          <span data-testid="value">
            <Combobox.Value />
          </span>
          <Combobox.Trigger>Open</Combobox.Trigger>
          <PopupUserList />
        </Combobox.Root>
      ));
      const user = setupUser();
      const input = screen.getByTestId('input');

      expect(input).toHaveValue('Alice');
      expect(screen.getByTestId('value')).toHaveTextContent('Alice');

      await act(() => {
        setLanguage('es');
        setLocale('es');
      });

      expect(input).toHaveValue('Alicia');
      expect(screen.getByTestId('value')).toHaveTextContent('Alicia');

      await user.click(screen.getByRole('button', { name: 'Open' }));

      expect(await screen.findAllByRole('option')).toHaveLength(users.length);
    });

    it('resolves a value that only a custom comparer matches from the collection', () => {
      const items = Combobox.createItems(users, {
        getValue: (u) => u.name.toLowerCase(),
        getLabel: getUserName,
      });

      render(() => (
        <Combobox.Root
          items={items}
          filteredItems={[users[0]]}
          defaultValue="BOB"
          isItemEqualToValue={(item, value) => item.toLowerCase() === value.toLowerCase()}
          defaultOpen
        >
          <Combobox.Input data-testid="input" />
          <Combobox.List>
            {(u: User) => <Combobox.Item value={u.name.toLowerCase()}>{u.name}</Combobox.Item>}
          </Combobox.List>
        </Combobox.Root>
      ));

      expect(screen.getAllByRole('option')).toHaveLength(users.length);
      expect(screen.getByRole('option', { name: 'Bob' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('input')).toHaveValue('Bob');
    });

    it('passes source items to a custom root filter', async () => {
      const filter = vi.fn((u: User) => u.id === 2);

      render(() => (
        <Combobox.Root items={userItems} filter={filter} defaultOpen>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.type(screen.getByTestId('input'), 'x');

      expect(screen.queryByRole('option', { name: 'Alice' })).toBe(null);
      expect(screen.getByRole('option', { name: 'Bob' })).not.toBe(null);
      expect(filter.mock.calls.every(([item]) => users.includes(item))).toBe(true);
      expect(new Set(filter.mock.calls.map(([item]) => item.id))).toEqual(new Set([1, 2, 3]));
    });

    it('labels a derived selection when useFilter receives its value', async () => {
      function App() {
        const items = Combobox.createItems(users, {
          getValue: getUserId,
          getLabel: (u) => u.name.trim(),
        });
        const filter = Combobox.useFilter({ value: 2 }).contains;

        return (
          <Combobox.Root items={items} filter={filter} defaultValue={2} defaultOpen>
            <Combobox.Input data-testid="input" />
            <UserList />
          </Combobox.Root>
        );
      }

      render(() => <App />);
      const user = setupUser();

      const input = screen.getByTestId('input');
      await user.clear(input);
      await user.type(input, 'ali');

      expect(screen.getByRole('option', { name: 'Alice' })).not.toBe(null);
      expect(screen.queryByRole('option', { name: 'Bob' })).toBe(null);
    });

    it('lets a custom root filter match source fields that are neither the value nor the label', async () => {
      interface Contact {
        id: number;
        name: string;
        email: string;
      }

      const contacts: Contact[] = [
        { id: 1, name: 'Alice', email: 'alice@example.com' },
        { id: 2, name: 'Bob', email: 'bob@other.com' },
      ];
      const items = Combobox.createItems(contacts, {
        getValue: (contact) => contact.id,
        getLabel: (contact) => contact.name,
      });

      render(() => (
        <Combobox.Root
          items={items}
          filter={(contact, query) => contact.email.includes(query)}
          defaultOpen
        >
          <Combobox.Input data-testid="input" />
          <Combobox.List>
            {(contact: Contact) => <Combobox.Item value={contact.id}>{contact.name}</Combobox.Item>}
          </Combobox.List>
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.type(screen.getByTestId('input'), 'other.com');

      expect(screen.queryByRole('option', { name: 'Alice' })).toBe(null);
      expect(screen.getByRole('option', { name: 'Bob' })).not.toBe(null);
    });

    it('labels a selected value that is not in the collection as itself', () => {
      const items = Combobox.createItems(users, {
        getValue: getUserId,
        getLabel: (u) => u.name.toUpperCase(),
      });

      render(() => (
        <Combobox.Root items={items} defaultValue={99}>
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      expect(screen.getByTestId<HTMLInputElement>('input').value).toBe('99');
    });

    it('uses the default label fallback outside the collection', () => {
      const items = Combobox.createItems<User, number | string>(users, {
        getValue: getUserId,
        getLabel: getUserName,
      });

      render(() => (
        <Combobox.Root items={items} defaultValue="New tag">
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      expect(screen.getByTestId<HTMLInputElement>('input').value).toBe('New tag');
    });

    it('uses derived labels for closed trigger typeahead', async () => {
      const items = Combobox.createItems(users, {
        getValue: getUserId,
        getLabel: getTypeaheadLabel,
      });

      render(() => (
        <Combobox.Root items={items}>
          <Combobox.Trigger data-testid="trigger">
            <Combobox.Value />
          </Combobox.Trigger>
          <PopupUserList />
        </Combobox.Root>
      ));
      const user = setupUser();
      const trigger = screen.getByTestId('trigger');

      await act(() => trigger.focus());
      await user.keyboard('z');

      expect(trigger).toHaveTextContent('Zebra');
      expect(screen.queryByRole('listbox')).toBe(null);
    });

    it('does not stringify null when no value is selected', () => {
      render(() => (
        <Combobox.Root items={userItems} itemToStringLabel={(id) => `User ${id}`}>
          <span data-testid="value">
            <Combobox.Value />
          </span>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('value')).toBeEmptyDOMElement();
    });

    it('does not treat source value fields as derived selections', () => {
      const sourceItems = [{ id: 1, value: null, label: 'No discount' }];
      const items = Combobox.createItems(sourceItems, {
        getValue: (item) => item.id,
        getLabel: (item) => item.label,
      });

      render(() => (
        <Combobox.Root items={items}>
          <span data-testid="placeholder">
            <Combobox.Value placeholder="Choose an option" />
          </span>
          <span data-testid="value">
            <Combobox.Value />
          </span>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('placeholder')).toHaveTextContent('Choose an option');
      expect(screen.getByTestId('value')).toBeEmptyDOMElement();
    });

    it('toggles derived values in multiple mode', async () => {
      const onValueChange = vi.fn();

      render(() => (
        <Combobox.Root items={userItems} multiple onValueChange={onValueChange} defaultOpen>
          <Combobox.Input />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('option', { name: 'Bob' }));

      expect(onValueChange.mock.lastCall?.[0]).toEqual([2]);
      expect(screen.getByRole('option', { name: 'Bob' })).toHaveAttribute('aria-selected', 'true');

      await user.click(screen.getByRole('option', { name: 'Carol' }));

      expect(onValueChange.mock.lastCall?.[0]).toEqual([2, 3]);

      await user.click(screen.getByRole('option', { name: 'Bob' }));

      expect(onValueChange.mock.lastCall?.[0]).toEqual([3]);
      expect(screen.getByRole('option', { name: 'Bob' })).toHaveAttribute('aria-selected', 'false');
    });

    it('serializes derived values in multiple mode', () => {
      render(() => <Combobox.Root items={userItems} multiple name="users" defaultValue={[1, 2]} />);

      expect(screen.getByDisplayValue('1')).toHaveAttribute('name', 'users');
      expect(screen.getByDisplayValue('2')).toHaveAttribute('name', 'users');
    });

    it('serializes a derived value in single mode', () => {
      render(() => <Combobox.Root items={userItems} name="user" defaultValue={2} />);

      expect(screen.getByDisplayValue('2')).toHaveAttribute('name', 'user');
    });

    it('serializes the derived value with itemToStringValue', () => {
      render(() => (
        <Combobox.Root
          items={userItems}
          name="user"
          defaultValue={2}
          itemToStringValue={(id) => `user-${id}`}
        />
      ));

      expect(screen.getByDisplayValue('user-2')).toHaveAttribute('name', 'user');
    });

    it.each([
      ['the serialized derived value', '2'],
      ['a derived label', 'Bob'],
    ])('matches browser autofill against %s', async (_, autofilledValue) => {
      const onValueChange = vi.fn();

      render(() => (
        <Combobox.Root items={userItems} name="user" onValueChange={onValueChange}>
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      fireEvent.change(
        screen.getAllByDisplayValue('').find((el) => el.getAttribute('name') === 'user')!,
        { target: { value: autofilledValue } },
      );
      await flushMicrotasks();

      expect(onValueChange.mock.lastCall?.[0]).toBe(2);
      expect(screen.getByTestId('input')).toHaveValue('Bob');
    });

    it('passes the derived value to the Combobox.Value render prop', () => {
      const renderValue = vi.fn((itemValue: number | null) => String(itemValue));

      render(() => (
        <Combobox.Root items={userItems} defaultValue={2}>
          <span data-testid="value">
            <Combobox.Value>{renderValue}</Combobox.Value>
          </span>
        </Combobox.Root>
      ));

      expect(renderValue).toHaveBeenCalledWith(2);
      expect(screen.getByTestId('value')).toHaveTextContent('2');
    });

    it('renders every selected label via Combobox.Value in multiple mode', () => {
      render(() => (
        <Combobox.Root items={userItems} multiple defaultValue={[1, 2]}>
          <span data-testid="value">
            <Combobox.Value />
          </span>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Alice, Bob');
    });

    it('labels a selection that arrives together with its externally filtered item', async () => {
      const [results, setResults] = signal<ApiUser[]>([]);
      const [value, setValue] = signal<string | null>(null);
      const items = Combobox.createItems([] as ApiUser[], {
        getValue: (apiUser: ApiUser) => apiUser.id,
        getLabel: (apiUser: ApiUser) => apiUser.name,
      });

      render(() => (
        <Combobox.Root items={items} filteredItems={results()} value={value()}>
          <Combobox.Input data-testid="input" />
          <span data-testid="value">
            <Combobox.Value />
          </span>
        </Combobox.Root>
      ));

      // One response carries both the result window and the persisted selection, so the label is
      // resolved in the same commit that first projects the item it comes from.
      await act(() => {
        setResults([apiUsers[0]]);
        setValue('user-1');
      });

      expect(screen.getByTestId('input')).toHaveValue('Alice');
      expect(screen.getByTestId('value')).toHaveTextContent('Alice');
    });

    it('re-labels an unchanged selection when its item arrives in a later external window', async () => {
      const [results, setResults] = signal<ApiUser[]>([]);
      const items = Combobox.createItems([] as ApiUser[], {
        getValue: (apiUser: ApiUser) => apiUser.id,
        getLabel: (apiUser: ApiUser) => apiUser.name,
      });

      render(() => (
        <Combobox.Root items={items} filteredItems={results()} value="user-1">
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      // Nothing can resolve the label yet, so it degrades to the raw value.
      expect(screen.getByTestId('input')).toHaveValue('user-1');

      await act(() => setResults([apiUsers[0]]));

      expect(screen.getByTestId('input')).toHaveValue('Alice');
    });

    it('labels a defaultValue whose item only exists in the externally filtered window', () => {
      const items = Combobox.createItems([] as ApiUser[], {
        getValue: (apiUser: ApiUser) => apiUser.id,
        getLabel: (apiUser: ApiUser) => apiUser.name,
      });

      // The initial input value is derived on the first render, before anything else reads a
      // label from the collection.
      render(() => (
        <Combobox.Root items={items} filteredItems={apiUsers} defaultValue="user-1">
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      expect(screen.getByTestId('input')).toHaveValue('Alice');
    });

    it('uses the custom comparer to label a value from the externally filtered window', () => {
      const items = Combobox.createItems([users[0]], {
        getValue: (u) => u.name.toLowerCase(),
        getLabel: getUserName,
      });

      render(() => (
        <Combobox.Root
          items={items}
          filteredItems={[users[1]]}
          defaultValue="BOB"
          isItemEqualToValue={(item, value) => item.toLowerCase() === value.toLowerCase()}
          defaultOpen
        >
          <Combobox.Input data-testid="input" />
          <Combobox.List>
            {(u: User) => <Combobox.Item value={u.name.toLowerCase()}>{u.name}</Combobox.Item>}
          </Combobox.List>
        </Combobox.Root>
      ));

      expect(screen.getByRole('option', { name: 'Bob' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('input')).toHaveValue('Bob');
    });

    it('keeps an external result visible when the selected item is absent from known data', () => {
      const items = Combobox.createItems([apiUsers[1]], {
        getValue: (apiUser: ApiUser) => apiUser.id,
        getLabel: (apiUser: ApiUser) => apiUser.name,
      });

      render(() => (
        <Combobox.Root items={items} filteredItems={[apiUsers[0]]} defaultValue="user-1" defaultOpen>
          <Combobox.Input data-testid="input" />
          <Combobox.List>
            {(apiUser: ApiUser) => <Combobox.Item value={apiUser.id}>{apiUser.name}</Combobox.Item>}
          </Combobox.List>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('input')).toHaveValue('Alice');
      expect(screen.getByRole('option', { name: 'Alice' })).not.toBe(null);
      expect(screen.queryByRole('option', { name: 'Bob' })).toBe(null);
    });

    it('projects externally filtered source items into the derived value domain', async () => {
      const onValueChange = vi.fn();

      render(() => (
        <Combobox.Root
          items={userItems}
          filteredItems={[users[2]]}
          defaultOpen
          onValueChange={onValueChange}
        >
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      expect(screen.getAllByRole('option')).toHaveLength(1);

      await user.click(screen.getByRole('option', { name: 'Carol' }));

      expect(onValueChange.mock.lastCall?.[0]).toBe(3);
    });

    it('degrades the label of an externally filtered item after its window is gone', async () => {
      const externalUser = { id: 99, name: 'External user' };
      const [results, setResults] = signal<User[]>([externalUser]);
      const items = Combobox.createItems(users.slice(0, 1), {
        getValue: getUserId,
        getLabel: getUserName,
      });

      render(() => (
        <Combobox.Root items={items} filteredItems={results()} defaultOpen>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('option', { name: 'External user' }));

      expect(screen.getByTestId('input')).toHaveValue('External user');

      // Nothing from a past window is remembered: keep the item in the data or supply
      // `itemToStringLabel` to keep the label.
      await act(() => setResults([]));

      expect(screen.getByTestId('input')).toHaveValue('99');
    });

    it('relabels a borrowed value when a later window carries a fresher item', async () => {
      const [results, setResults] = signal<User[]>([{ id: 99, name: 'Ann' }]);
      const items = Combobox.createItems(users.slice(0, 1), {
        getValue: getUserId,
        getLabel: getUserName,
      });

      render(() => (
        <Combobox.Root items={items} filteredItems={results()} value={99}>
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      expect(screen.getByTestId('input')).toHaveValue('Ann');

      // The same record comes back renamed: the label must follow the newer item, not the first
      // one the collection happened to borrow.
      await act(() => setResults([{ id: 99, name: 'Anna' }]));

      expect(screen.getByTestId('input')).toHaveValue('Anna');
    });

    it('resolves each root against its own external window when the collection is shared', async () => {
      const [resultsA, setResultsA] = signal<Person[]>([{ id: 'user-1', name: 'Alice' }]);

      render(() => (
        <>
          <Combobox.Root items={sharedPersonItems} filteredItems={resultsA()} value="user-1">
            <Combobox.Input data-testid="input-a" />
          </Combobox.Root>
          <Combobox.Root
            items={sharedPersonItems}
            filteredItems={[{ id: 'user-1', name: 'Alicia' }]}
            value="user-1"
          >
            <Combobox.Input data-testid="input-b" />
          </Combobox.Root>
        </>
      ));

      expect(screen.getByTestId('input-a')).toHaveValue('Alice');
      expect(screen.getByTestId('input-b')).toHaveValue('Alicia');

      // Window items never touch the shared collection: with its own window gone, the first root
      // degrades to the raw value rather than picking up the label from the sibling's window.
      await act(() => setResultsA([]));

      expect(screen.getByTestId('input-a')).toHaveValue('user-1');
      expect(screen.getByTestId('input-b')).toHaveValue('Alicia');
    });

    it('labels multiple selected values from the current external window', async () => {
      const [results, setResults] = signal<Person[]>([
        { id: 'user-1', name: 'Alice' },
        { id: 'user-2', name: 'Bob' },
      ]);

      render(() => (
        <Combobox.Root
          multiple
          items={sharedPersonItems}
          filteredItems={results()}
          value={['user-1', 'user-2']}
        >
          <Combobox.Input data-testid="input" />
          <span data-testid="value">
            <Combobox.Value />
          </span>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Alice, Bob');

      // Each selected value degrades independently when its item leaves the window.
      await act(() => setResults([{ id: 'user-2', name: 'Bob' }]));

      expect(screen.getByTestId('value')).toHaveTextContent('user-1, Bob');
    });

    it('resolves a server-rendered defaultValue label from the external window', async () => {
      await renderToString(ExternalWindowCombobox);

      expect(screen.getByTestId('input')).toHaveValue('Alice');
    });

    it('opens a reordered external list at the selected value in rendered-list coordinates', async () => {
      const onItemHighlighted = vi.fn();

      render(() => (
        <Combobox.Root
          items={userItems}
          filteredItems={[users[2], users[0]]}
          multiple
          defaultValue={[1]}
          onItemHighlighted={onItemHighlighted}
        >
          <Combobox.Input />
          <PopupUserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('combobox'));

      const alice = await screen.findByRole('option', { name: 'Alice' });
      const carol = screen.getByRole('option', { name: 'Carol' });
      await waitFor(() => expect(alice).toHaveAttribute('data-highlighted'));
      expect(carol).not.toHaveAttribute('data-highlighted');
      expect(onItemHighlighted.mock.lastCall?.[0]).toBe(1);
    });

    it('resolves virtualized collection items to their derived value', async () => {
      const onValueChange = vi.fn();

      render(() => (
        <Combobox.Root items={userItems} virtualized defaultOpen onValueChange={onValueChange}>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('option', { name: 'Bob' }));

      expect(onValueChange.mock.lastCall?.[0]).toBe(2);
    });

    it.each([
      { derivedValue: 0, label: 'Zero' },
      { derivedValue: '', label: 'Empty string' },
      { derivedValue: false, label: 'False' },
      { derivedValue: 10n, label: 'Bigint' },
    ] as const)('resolves $label as a primitive selection', ({ derivedValue, label }) => {
      const sourceItems = [{ value: derivedValue, label }];
      const items = Combobox.createItems(sourceItems, {
        getValue: (item) => item.value,
        getLabel: (item) => item.label,
      });

      render(() => (
        <Combobox.Root items={items} defaultValue={derivedValue} name="choice" defaultOpen>
          <Combobox.Input data-testid="input" />
          <span data-testid="value">
            <Combobox.Value placeholder="Pick one" />
          </span>
          <Combobox.List>
            {(item: (typeof sourceItems)[number]) => (
              <Combobox.Item value={item.value}>{item.label}</Combobox.Item>
            )}
          </Combobox.List>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('input')).toHaveValue(label);
      expect(screen.getByTestId('value')).toHaveTextContent(label);
      expect(screen.getByRole('option', { name: label })).toHaveAttribute('aria-selected', 'true');
      expect(document.querySelector('input[name="choice"]')).toHaveValue(String(derivedValue));
    });

    it('resolves a duplicated derived value to the same label regardless of lookup order', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const duplicated = [
        { id: 1, name: 'First' },
        { id: 2, name: 'Bob' },
        { id: 1, name: 'Clone' },
        { id: 2, name: 'Copy' },
      ];
      const [value, setValue] = signal(99);
      const items = Combobox.createItems(duplicated, {
        getValue: getUserId,
        getLabel: getUserName,
      });

      try {
        // Resolving an absent value first exercises the fallback path, which must not change what
        // the duplicated value resolves to: the first occurrence always wins.
        render(() => (
          <Combobox.Root items={items} value={value()}>
            <Combobox.Input data-testid="input" />
          </Combobox.Root>
        ));
        await act(() => setValue(1));

        expect(screen.getByTestId<HTMLInputElement>('input').value).toBe('First');
        expect(consoleErrorSpy.mock.calls).toEqual(
          expect.arrayContaining([
            [expect.stringContaining('Two items passed to createItems() derived the value 1')],
            [expect.stringContaining('Two items passed to createItems() derived the value 2')],
          ]),
        );
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('selects the derived value with the keyboard', async () => {
      const onValueChange = vi.fn();

      render(() => (
        <Combobox.Root items={userItems} onValueChange={onValueChange}>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      const input = screen.getByTestId('input');
      await user.click(input);
      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');

      expect(onValueChange.mock.lastCall?.[0]).toBe(1);
    });

    it('resolves externally virtualized item indexes and callbacks in the derived value domain', async () => {
      const onValueChange = vi.fn();
      const onItemHighlighted = vi.fn();

      function VirtualizedItems() {
        const filteredItems = Combobox.useFilteredItems<User>();
        return (
          <For each={filteredItems().slice(0, 1)}>
            {(u) => <Combobox.Item value={u.id}>{u.name}</Combobox.Item>}
          </For>
        );
      }

      render(() => (
        <Combobox.Root
          items={userItems}
          virtualized
          defaultOpen
          onValueChange={onValueChange}
          onItemHighlighted={onItemHighlighted}
        >
          <Combobox.Input data-testid="input" />
          <Combobox.List>
            <VirtualizedItems />
          </Combobox.List>
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.type(screen.getByTestId('input'), 'bo');
      await user.keyboard('{ArrowDown}');

      expect(onItemHighlighted.mock.lastCall?.[0]).toBe(2);

      await user.keyboard('{Enter}');

      expect(onValueChange.mock.lastCall?.[0]).toBe(2);
    });

    it('uses explicit item values in the derived value domain', async () => {
      const onValueChange = vi.fn();

      render(() => (
        <Combobox.Root items={userItems} defaultOpen onValueChange={onValueChange}>
          <Combobox.Input />
          <Combobox.List>
            <For each={users}>{(u) => <Combobox.Item value={u.id}>{u.name}</Combobox.Item>}</For>
          </Combobox.List>
        </Combobox.Root>
      ));
      const user = setupUser();

      await user.click(screen.getByRole('option', { name: 'Bob' }));

      expect(onValueChange.mock.lastCall?.[0]).toBe(2);
    });

    it('stops filtering when the limit is reached', async () => {
      const manyUsers = Array.from({ length: 100 }, (_, id) => ({ id, name: `Alice ${id}` }));
      const filter = vi.fn((u: User) => u.id >= 0);
      const items = Combobox.createItems(manyUsers, {
        getValue: getUserId,
        getLabel: getUserName,
      });

      render(() => (
        <Combobox.Root items={items} filter={filter} limit={2} defaultOpen>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();
      filter.mockClear();

      await user.type(screen.getByTestId('input'), 'a');

      expect(screen.getAllByRole('option')).toHaveLength(2);
      expect(new Set(filter.mock.calls.map(([item]) => item.id))).toEqual(new Set([0, 1]));
    });
  });

  describe('lazy normalization', () => {
    it('does not call the accessors when creating a flat collection', () => {
      const getValue = vi.fn(getUserId);
      const getLabel = vi.fn(getUserName);

      Combobox.createItems(users, { getValue, getLabel });

      expect(getValue).not.toHaveBeenCalled();
      expect(getLabel).not.toHaveBeenCalled();
    });

    it('does not call the accessors when creating a grouped collection', () => {
      const getValue = vi.fn(getUserId);
      const getLabel = vi.fn(getUserName);

      const groups = [{ value: 'Team', items: users }];
      Combobox.createItems(groups, { getValue, getLabel });

      expect(getValue).not.toHaveBeenCalled();
      expect(getLabel).not.toHaveBeenCalled();
    });

    it('only projects the leaf items of the data', async () => {
      const getValue = vi.fn(getUserId);
      const getLabel = vi.fn(getUserName);
      const collection = Combobox.createItems(users, { getValue, getLabel });

      render(() => (
        <Combobox.Root items={collection} defaultValue={3} defaultOpen>
          <Combobox.Input data-testid="input" />
          <UserList />
        </Combobox.Root>
      ));
      const user = setupUser();

      expect(screen.getByTestId('input')).toHaveValue('Carol');
      expect(new Set(getValue.mock.calls.map(([item]) => item))).toEqual(new Set(users));

      await user.clear(screen.getByTestId('input'));
      await user.type(screen.getByTestId('input'), 'car');

      expect(screen.getByRole('option', { name: 'Carol' })).not.toBe(null);
      expect(screen.queryByRole('option', { name: 'Alice' })).toBe(null);
      expect(new Set(getValue.mock.calls.map(([item]) => item))).toEqual(new Set(users));
    });

    it('resolves labels only for the values that need them', () => {
      const getValue = vi.fn(getUserId);
      const getLabel = vi.fn(getUserName);
      const collection = Combobox.createItems(users, { getValue, getLabel });

      render(() => (
        <Combobox.Root items={collection} defaultValue={3}>
          <Combobox.Input data-testid="input" />
        </Combobox.Root>
      ));

      expect(screen.getByTestId('input')).toHaveValue('Carol');
      expect(new Set(getLabel.mock.calls.map(([item]) => item))).toEqual(new Set([users[2]]));
    });
  });

  describe('grouped items', () => {
    interface Team {
      value: string;
      items: User[];
    }

    const teams: Team[] = [
      { value: 'Engineering', items: [users[0], users[1]] },
      { value: 'Design', items: [users[2]] },
    ];

    function GroupedApp(props: Partial<Combobox.Root.Props<number, false, User>>) {
      const items = Combobox.createItems(teams, {
        getValue: getUserId,
        getLabel: getUserName,
      });
      return (
        <Combobox.Root items={items} {...props}>
          <Combobox.Input data-testid="input" />
          <Combobox.List>
            {(group: Team) => (
              <Combobox.Group items={group.items}>
                <Combobox.GroupLabel>{group.value}</Combobox.GroupLabel>
                <Combobox.Collection>
                  {(u: User) => <Combobox.Item value={u.id}>{u.name}</Combobox.Item>}
                </Combobox.Collection>
              </Combobox.Group>
            )}
          </Combobox.List>
        </Combobox.Root>
      );
    }

    it('uses the derived value for selection and resolves the label while closed', async () => {
      const onValueChange = vi.fn();

      render(() => <GroupedApp defaultOpen onValueChange={onValueChange} />);
      const user = setupUser();

      await user.click(screen.getByRole('option', { name: 'Bob' }));

      expect(onValueChange.mock.lastCall?.[0]).toBe(2);
      expect(screen.getByTestId<HTMLInputElement>('input').value).toBe('Bob');
    });

    it('resolves the label of an initially selected value', () => {
      render(() => <GroupedApp defaultValue={3} />);

      expect(screen.getByTestId<HTMLInputElement>('input').value).toBe('Carol');
    });

    it('filters items by their derived labels and drops empty groups', async () => {
      render(() => <GroupedApp defaultOpen />);
      const user = setupUser();

      await user.type(screen.getByTestId('input'), 'car');

      expect(screen.queryByRole('option', { name: 'Alice' })).toBe(null);
      expect(screen.getByRole('option', { name: 'Carol' })).not.toBe(null);
      expect(screen.queryByText('Engineering')).toBe(null);
      expect(screen.getByText('Design')).not.toBe(null);
    });

    it('passes leaf source items to a custom root filter', async () => {
      const filter = vi.fn((u: User) => u.id === 3);

      render(() => <GroupedApp defaultOpen filter={filter} />);
      const user = setupUser();

      await user.type(screen.getByTestId('input'), 'x');

      expect(screen.queryByRole('option', { name: 'Alice' })).toBe(null);
      expect(screen.getByRole('option', { name: 'Carol' })).not.toBe(null);
      expect(filter.mock.calls.every(([item]) => 'name' in item)).toBe(true);
      expect(new Set(filter.mock.calls.map(([item]) => item.id))).toEqual(new Set([1, 2, 3]));
    });

    it('applies the limit across groups and drops the emptied ones', () => {
      render(() => <GroupedApp defaultOpen limit={1} />);

      expect(screen.getAllByRole('option')).toHaveLength(1);
      expect(screen.getByText('Engineering')).not.toBe(null);
      expect(screen.queryByText('Design')).toBe(null);
    });

    it('projects externally filtered grouped source items into the derived value domain', async () => {
      const onValueChange = vi.fn();

      render(() => (
        <GroupedApp
          defaultOpen
          filteredItems={[{ value: 'Design', items: [users[2]] }] as any}
          onValueChange={onValueChange}
        />
      ));
      const user = setupUser();

      expect(screen.getAllByRole('option')).toHaveLength(1);

      await user.click(screen.getByRole('option', { name: 'Carol' }));

      expect(onValueChange.mock.lastCall?.[0]).toBe(3);
    });

    it('resets an emptied external result when reopening a grouped selection', async () => {
      const [filteredItems, setFilteredItems] = signal<any[]>([
        { value: 'Design', items: [users[2]] },
      ]);
      render(() => <GroupedApp defaultValue={3} filteredItems={filteredItems()} />);
      const user = setupUser();

      expect(screen.getByTestId('input')).toHaveValue('Carol');

      await act(() => setFilteredItems([]));
      await user.click(screen.getByTestId('input'));

      expect(await screen.findAllByRole('option')).toHaveLength(3);
      expect(screen.getByRole('option', { name: 'Carol' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    it('resets an initially empty external result when opening a grouped selection', async () => {
      render(() => <GroupedApp defaultValue={3} filteredItems={[]} />);
      const user = setupUser();

      expect(screen.getByTestId('input')).toHaveValue('Carol');

      await user.click(screen.getByTestId('input'));

      expect(await screen.findAllByRole('option')).toHaveLength(3);
      expect(screen.getByRole('option', { name: 'Carol' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    it('only applies accessors to group items', async () => {
      const getValue = vi.fn((u: User) => u.id);
      const getLabel = vi.fn((u: User) => u.name);
      const items = Combobox.createItems(teams, {
        getValue,
        getLabel,
      });

      render(() => (
        <Combobox.Root items={items} defaultOpen>
          <Combobox.Input />
          <Combobox.List>
            {(group: Team) => (
              <Combobox.Group items={group.items}>
                <Combobox.Collection>
                  {(u: User) => <Combobox.Item value={u.id}>{u.name}</Combobox.Item>}
                </Combobox.Collection>
              </Combobox.Group>
            )}
          </Combobox.List>
        </Combobox.Root>
      ));
      const user = setupUser();

      // Filtering and resolving a selection force both accessors over the collection's leaves.
      await user.type(screen.getByRole('combobox'), 'a');
      await user.click(screen.getByRole('option', { name: 'Carol' }));

      expect(new Set(getValue.mock.calls.map(([item]) => item.id))).toEqual(new Set([1, 2, 3]));
      expect(new Set(getLabel.mock.calls.map(([item]) => item.name))).toEqual(
        new Set(['Alice', 'Bob', 'Carol']),
      );
    });
  });
});
