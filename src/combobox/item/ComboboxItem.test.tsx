// Port of packages/react/src/combobox/item/ComboboxItem.test.tsx
// Dropped:
// - `item re-renders on keystroke`: counts React renders (`React.memo` bailouts); Solid components
//   don't re-render.
// Adapted: `render={<a href />}` elements become render functions, `key`ed `.map` lists become
// `<For>`, React state becomes signals, and `useFilteredItems()` returns an accessor.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { For } from 'solid-js';
import { fireEvent, render, screen, waitFor } from '../../../test/utils';
import { signal } from '../../base-utils/signal';
import { Combobox } from '..';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import { flushMicrotasks, setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

function TwoItems(props: { rootProps?: Record<string, any>; secondDisabled?: boolean }) {
  return (
    <Combobox.Root {...(props.rootProps ?? {})}>
      <Combobox.Input data-testid="input" />
      <Combobox.Portal>
        <Combobox.Positioner>
          <Combobox.Popup>
            <Combobox.List>
              <Combobox.Item value="one">one</Combobox.Item>
              <Combobox.Item value="two" disabled={props.secondDisabled}>
                two
              </Combobox.Item>
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

describe('<Combobox.Item />', () => {
  describeConformance((props) => <Combobox.Item {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Combobox.Root>{node()}</Combobox.Root>);
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('selects item and closes in single mode', async () => {
    render(() => <TwoItems rootProps={{ defaultOpen: true }} />);

    const input = screen.getByTestId('input');
    fireEvent.click(screen.getByRole('option', { name: 'two' }));
    await flushMicrotasks();

    expect(input).toHaveValue('two');
    expect(screen.queryByRole('listbox')).toBe(null);
  });

  describe('prop: onClick', () => {
    function ItemsWithClick(props: { onClick: (event: any) => void }) {
      return (
        <Combobox.Root items={['apple', 'banana']} openOnInputClick>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  {(item: string) => (
                    <Combobox.Item value={item} onClick={props.onClick}>
                      {item}
                    </Combobox.Item>
                  )}
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      );
    }

    it('calls onClick when clicked with a pointer', async () => {
      const handleClick = vi.fn();
      const user = setupUser();
      render(() => <ItemsWithClick onClick={handleClick} />);

      await user.click(screen.getByTestId('input'));
      await user.click(screen.getByRole('option', { name: 'banana' }));

      expect(handleClick.mock.calls.length).toBe(1);
    });

    it('calls onClick when selected with Enter key (via root interaction)', async () => {
      const handleClick = vi.fn();
      const user = setupUser();
      render(() => <ItemsWithClick onClick={handleClick} />);

      await user.click(screen.getByTestId('input'));
      await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));

      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');

      expect(handleClick.mock.calls.length).toBe(1);
    });

    it('does not select the item when onClick prevents Base UI handler', async () => {
      const handleClick = vi.fn((event) => event.preventBaseUIHandler());
      const user = setupUser();
      render(() => (
        <Combobox.Root defaultOpen>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item value="one" onClick={handleClick}>
                    one
                  </Combobox.Item>
                  <Combobox.Item value="two">two</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      await user.click(screen.getByRole('option', { name: 'one' }));
      await flushMicrotasks();

      expect(handleClick.mock.calls.length).toBe(1);
      expect(screen.getByTestId('input')).toHaveValue('');
      expect(screen.queryByRole('listbox')).not.toBe(null);
    });
  });

  it('does not select disabled item', async () => {
    render(() => <TwoItems rootProps={{ defaultOpen: true }} secondDisabled />);

    fireEvent.click(screen.getByRole('option', { name: 'two' }));
    await flushMicrotasks();

    expect(screen.getByTestId('input')).toHaveValue('');
  });

  it('inherits the disabled state from the root', async () => {
    const handleClick = vi.fn();
    const user = setupUser();

    render(() => (
      <Combobox.Root defaultOpen disabled>
        <Combobox.Input data-testid="input" />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Item value="one" onClick={handleClick}>
                  one
                </Combobox.Item>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    const item = screen.getByRole('option', { name: 'one' });
    expect(item).toHaveAttribute('data-disabled');

    await user.click(item);
    await flushMicrotasks();

    expect(handleClick).not.toHaveBeenCalled();
    expect(screen.getByTestId('input')).toHaveValue('');
  });

  it('Enter selects highlighted item', async () => {
    const user = setupUser();
    render(() => <TwoItems />);

    const input = screen.getByTestId('input');
    await user.click(input);
    await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');

    await waitFor(() => expect(input).toHaveValue('one'));
    expect(screen.queryByRole('listbox')).toBe(null);
  });

  it.skipIf(isJSDOM)('keeps the input focused after selecting an item with touch', async () => {
    const user = setupUser();
    render(() => (
      <Combobox.Root defaultOpen>
        <Combobox.Input data-testid="input" />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Item value="one">one</Combobox.Item>
                <Combobox.Item value="two">two</Combobox.Item>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    const input = screen.getByTestId('input');
    await user.click(input);
    expect(input).toHaveFocus();

    const option = screen.getByRole('option', { name: 'two' });

    await user.pointer([
      { target: option, keys: '[TouchA>]', pointerName: 'touch' },
      { target: option, keys: '[/TouchA]', pointerName: 'touch' },
    ]);

    await waitFor(() => expect(input).toHaveValue('two'));
    expect(input).toHaveFocus();
  });

  it('prevents default on mousedown so pointer selection does not steal input focus', async () => {
    render(() => <TwoItems rootProps={{ defaultOpen: true }} />);

    const option = screen.getByRole('option', { name: 'two' });
    const mouseDown = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
      button: 0,
    });

    option.dispatchEvent(mouseDown);

    expect(mouseDown.defaultPrevented).toBe(true);
  });

  it('multiple mode toggles selection and stays open', async () => {
    const user = setupUser();
    render(() => (
      <Combobox.Root multiple>
        <Combobox.Input data-testid="input" />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Item value="a">a</Combobox.Item>
                <Combobox.Item value="b">b</Combobox.Item>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    await user.click(screen.getByTestId('input'));
    await waitFor(() => {
      expect(screen.getByRole('listbox')).not.toBe(null);
    });

    const a = screen.getByRole('option', { name: 'a' });
    await user.click(a);
    expect(a).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('listbox')).not.toBe(null);

    await user.click(a);
    expect(a).not.toHaveAttribute('aria-selected', 'true');
  });

  it('reflects selected value with aria-selected when reopening', async () => {
    const user = setupUser();
    render(() => <TwoItems rootProps={{ defaultValue: 'two' }} />);

    await user.click(screen.getByTestId('input'));
    await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'two' })).toHaveAttribute('aria-selected', 'true'),
    );
  });

  // Upstream: jsdom-only (a real browser follows the link and leaves the test page).
  describe.skipIf(!isJSDOM)('link handling', () => {
    function LinkCombobox(props: { href?: string }) {
      return (
        <Combobox.Root defaultOpen>
          <Combobox.Input />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item
                    value="one"
                    render={(renderProps: any) => <a href={props.href} {...renderProps} />}
                    data-testid="link-one"
                  >
                    one
                  </Combobox.Item>
                  <Combobox.Item value="two">two</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      );
    }

    it('clicking a link inside an item does not select or close (anchor with href)', async () => {
      const user = setupUser();
      render(() => <LinkCombobox href="/somewhere" />);

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.click(screen.getByTestId('link-one'));

      await waitFor(() => expect(input.value).toBe(''));
      expect(screen.queryByRole('listbox')).not.toBe(null);
    });

    it('clicking a hash link inside an item does not select and closes popup (anchor with #hash)', async () => {
      const user = setupUser();
      render(() => <LinkCombobox href="#section" />);

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.click(screen.getByTestId('link-one'));

      await waitFor(() => expect(input.value).toBe(''));
      expect(screen.queryByRole('listbox')).toBe(null);
    });

    it('clicking an anchor without href behaves like normal item (selects and closes)', async () => {
      const user = setupUser();
      render(() => <LinkCombobox />);

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.click(screen.getByTestId('link-one'));

      await waitFor(() => expect(input.value).toBe('one'));
      expect(screen.queryByRole('listbox')).toBe(null);
    });
  });

  // Virtualized items without an explicit `index` resolve their index from the filtered set
  // (via the dedicated `ComboboxItemVirtualizedIndex` subscriber). Filtering must keep that
  // index fresh, otherwise keyboard highlight/Enter selection targets the wrong filtered item.
  describe('virtualized without explicit index', () => {
    function VirtualizedItems() {
      const items = Combobox.useFilteredItems<string>();
      return (
        <For each={items()} keyed>
          {(item) => <Combobox.Item value={item}>{item}</Combobox.Item>}
        </For>
      );
    }

    function VirtualizedCombobox() {
      return (
        <Combobox.Root virtualized items={['one', 'two', 'three', 'four', 'five']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <VirtualizedItems />
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      );
    }

    it('selects the highlighted filtered item with the keyboard after filtering', async () => {
      const user = setupUser();
      render(() => <VirtualizedCombobox />);

      const input = screen.getByTestId('input');
      await user.click(input);
      await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));

      // Narrows the list to items containing "f" ("four", "five"), which sat at full-list
      // indices 3 and 4. The first filtered item is now "four", not "one".
      await user.type(input, 'f');
      await waitFor(() => expect(screen.queryByRole('option', { name: 'one' })).toBe(null));
      expect(screen.getByRole('option', { name: 'four' })).not.toBe(null);

      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');

      await waitFor(() => expect(input).toHaveValue('four'));
      expect(screen.queryByRole('listbox')).toBe(null);
    });

    it('selects the clicked filtered item after filtering', async () => {
      const user = setupUser();
      render(() => <VirtualizedCombobox />);

      const input = screen.getByTestId('input');
      await user.click(input);
      await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));

      await user.type(input, 'f');
      await waitFor(() => expect(screen.queryByRole('option', { name: 'one' })).toBe(null));

      await user.click(screen.getByRole('option', { name: 'five' }));

      await waitFor(() => expect(input).toHaveValue('five'));
      expect(screen.queryByRole('listbox')).toBe(null);
    });

    it('registers a rendered window at its filtered indexes', async () => {
      function ListRefProbe() {
        const store = useComboboxRootContext();
        const [snapshot, setSnapshot] = signal('');

        return (
          <button
            type="button"
            data-testid="refresh-list-ref"
            onClick={() => {
              const list = store.context.listRef.current;
              setSnapshot(
                Array.from(
                  { length: list.length },
                  (_, index) => list[index]?.textContent ?? '',
                ).join('|'),
              );
            }}
          >
            {snapshot()}
          </button>
        );
      }

      function WindowedItems() {
        const items = Combobox.useFilteredItems<string>();
        return (
          <For each={items().slice(2, 4)} keyed>
            {(item) => <Combobox.Item value={item}>{item}</Combobox.Item>}
          </For>
        );
      }

      const user = setupUser();
      render(() => (
        <Combobox.Root virtualized items={['one', 'two', 'three', 'four', 'five']}>
          <Combobox.Input data-testid="input" />
          <ListRefProbe />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <WindowedItems />
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      await user.click(screen.getByTestId('input'));
      await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));
      fireEvent.click(screen.getByTestId('refresh-list-ref'));

      expect(screen.getByTestId('refresh-list-ref')).toHaveTextContent('||three|four|');
    });

    it('does not register an item missing from the filtered values', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root virtualized items={['one']} defaultOpen>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item>missing value</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      const input = screen.getByTestId('input');
      const item = screen.getByRole('option', { name: 'missing value' });

      await user.hover(item);

      expect(input).not.toHaveAttribute('aria-activedescendant');
      expect(item).not.toHaveAttribute('data-highlighted');
      expect(item).not.toHaveAttribute('id');
    });
  });

  describe('virtualized with explicit index', () => {
    function VirtualizedItems() {
      const items = Combobox.useFilteredItems<string>();
      return (
        <For each={items()} keyed>
          {(item, index) => (
            <Combobox.Item value={item} index={index()}>
              {item}
            </Combobox.Item>
          )}
        </For>
      );
    }

    it('selects the highlighted filtered item with the keyboard after filtering', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root virtualized items={['one', 'two', 'three']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <VirtualizedItems />
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      const input = screen.getByTestId('input');
      await user.click(input);
      await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));

      await user.type(input, 't');
      await waitFor(() => expect(screen.queryByRole('option', { name: 'one' })).toBe(null));

      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');

      await waitFor(() => expect(input).toHaveValue('two'));
      expect(screen.queryByRole('listbox')).toBe(null);
    });
  });

  describe('prop: index', () => {
    // Regression test for https://github.com/mui/base-ui/issues/4657 — explicitly
    // indexed items in a non-virtualized list previously skipped CompositeList
    // registration, so hover could not resolve the item in `listRef` and
    // `data-highlighted` stayed on the previous item.
    it('updates the highlight on hover in a non-virtualized list', async () => {
      const items = ['apple', 'banana', 'cherry'];
      const user = setupUser();
      render(() => (
        <Combobox.Root items={items} defaultOpen autoHighlight>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  {items.map((item, index) => (
                    <Combobox.Item value={item} index={index}>
                      {item}
                    </Combobox.Item>
                  ))}
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));

      const banana = screen.getByRole('option', { name: 'banana' });
      await user.hover(banana);
      await waitFor(() => {
        expect(banana).toHaveAttribute('data-highlighted');
      });

      const cherry = screen.getByRole('option', { name: 'cherry' });
      await user.hover(cherry);
      await waitFor(() => {
        expect(cherry).toHaveAttribute('data-highlighted');
      });
      expect(banana).not.toHaveAttribute('data-highlighted');
    });

    it('does not assign an id to an explicitly unregistered item', async () => {
      render(() => (
        <Combobox.Root defaultOpen>
          <Combobox.List>
            <Combobox.Item value="orphan" index={-1}>
              orphan
            </Combobox.Item>
          </Combobox.List>
        </Combobox.Root>
      ));

      expect(screen.getByRole('option', { name: 'orphan' })).not.toHaveAttribute('id');
    });
  });
});
