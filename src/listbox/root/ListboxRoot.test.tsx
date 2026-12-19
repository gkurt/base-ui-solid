// Port of packages/react/src/listbox/root/ListboxRoot.test.tsx
// Skipped: 'shrinks a Shift+click range with Shift+Arrow after its members move' (see the case).
// `setProps` re-renders through a props signal (`render(App, props)` from `../testUtils`); `act`
// becomes `flush`/`flushMicrotasks`; React `key` lists become `<For>` (`key={index}` becomes
// `<For keyed={false}>`, a changed key prefix remounts the items); the App's mount-time layout
// effect becomes `onSettled`; the `clock.withFakeTimers()` renderer becomes
// `vi.useFakeTimers({ shouldAdvanceTime: true })`; a React element in `render` becomes a render
// function; `ReactDOM.createPortal` becomes `<Portal mount>`.
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { For, onSettled, untrack } from 'solid-js';
import { Portal } from '@solidjs/web';
import { fireEvent, render as baseRender, screen, within } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { mergeProps } from '../../merge-props';
import type { BaseUIEvent } from '../../internals/types';
import { DirectionProvider } from '../../direction-provider';
import { ListboxPreview as Listbox } from '..';
import { ListboxStore } from '../store';
import { flushMicrotasks, render, setupUser } from '../testUtils';
import { resetBrowserPointer } from '../../../test/resetBrowserPointer';
import { isJSDOM } from '../../base-utils/testUtils';

// The shortcuts differ on macOS, which `ListboxItem.mac.test.tsx` covers.
vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );
  return { platform: { ...actual.platform, os: { ...actual.platform.os, mac: false } } };
});

/** Upstream `act(async () => element.focus())`. */
async function focus(element: HTMLElement) {
  element.focus();
  await flushMicrotasks();
}

describe('<Listbox.Root />', () => {
  const multipleModes = [
    { name: 'multiple', multiple: true },
    { name: 'opt-in', multiple: 'opt-in' },
  ] as const;
  const selectionModes = [{ name: 'single', multiple: false }, ...multipleModes] as const;

  it('stores a function item value without invoking it on selection', async () => {
    const value = vi.fn();
    const { user } = render(() => (
      <Listbox.Root>
        <Listbox.List>
          <Listbox.Item value={value}>Apple</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));
    const item = screen.getByRole('option');
    expect(item).not.toHaveAttribute('data-selected');
    await user.click(item);
    expect(value).not.toHaveBeenCalled();
    expect(item).toHaveAttribute('data-selected');
  });

  it('keeps a function value when switching to single selection', async () => {
    const value = vi.fn();
    function App(props: { multiple: boolean }) {
      return (
        <Listbox.Root multiple={props.multiple} defaultValue={[value]}>
          <Listbox.List>
            <Listbox.Item value={value}>Apple</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      );
    }
    const { setProps } = render(App, { multiple: true });
    expect(screen.getByRole('option')).toHaveAttribute('data-selected');
    await setProps({ multiple: false });
    expect(value).not.toHaveBeenCalled();
    expect(screen.getByRole('option')).toHaveAttribute('data-selected');
  });

  it('recomputes the tab stop once for a batch of disabled changes and skips label changes', async () => {
    function App(props: { disabled: boolean; label: string }) {
      return (
        <Listbox.Root>
          <Listbox.List>
            <For each={['a', 'b', 'c']}>
              {(value) => (
                <Listbox.Item
                  value={value}
                  label={props.label + value}
                  disabled={props.disabled && value !== 'c'}
                >
                  {value}
                </Listbox.Item>
              )}
            </For>
          </Listbox.List>
        </Listbox.Root>
      );
    }
    const { setProps, user } = render(App, { disabled: false, label: 'fruit' });
    const [first, second, last] = screen.getAllByRole('option');
    expect(first.tabIndex).toBe(0);
    const getTabStop = vi.spyOn(ListboxStore.prototype, 'getTabStopIndex');
    await setProps({ disabled: true });
    expect(last.tabIndex).toBe(0);
    expect(getTabStop).toHaveBeenCalledTimes(1);
    getTabStop.mockClear();
    await setProps({ disabled: true, label: 'new' });
    expect(getTabStop).not.toHaveBeenCalled();
    getTabStop.mockRestore();
    await focus(last);
    await user.keyboard('newb');
    expect(second).toHaveFocus();
  });

  describe('prop: defaultValue', () => {
    it('should select the item by default', async () => {
      render(() => (
        <Listbox.Root defaultValue="b">
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'a' })).not.toHaveAttribute('data-selected');
    });
  });

  describe('prop: value (controlled)', () => {
    it('updates the selection when the value changes externally', async () => {
      function TestComponent(props: { value: string | null; setValue: (v: string | null) => void }) {
        return (
          <div>
            <button type="button" onClick={() => props.setValue('b')}>
              switch
            </button>
            <Listbox.Root value={props.value} onValueChange={(v) => props.setValue(v)}>
              <Listbox.List>
                <Listbox.Item value="a">a</Listbox.Item>
                <Listbox.Item value="b">b</Listbox.Item>
              </Listbox.List>
            </Listbox.Root>
          </div>
        );
      }

      const result = render(TestComponent, {
        value: 'a' as string | null,
        setValue: (v: string | null) => {
          result.setProps({ value: v });
        },
      });
      const { user } = result;

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-selected');

      await user.click(screen.getByRole('button', { name: 'switch' }));

      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('data-selected', '');
      expect(screen.getByRole('option', { name: 'a' })).not.toHaveAttribute('data-selected');
    });

    it('keeps the selection when the value is not updated', async () => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <Listbox.Root value="a" onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await user.click(screen.getByRole('option', { name: 'b' }));

      expect(handleValueChange).toHaveBeenCalledWith('b', expect.anything());
      expect(
        screen.getAllByRole('option', { selected: true }).map((option) => option.textContent),
      ).toEqual(['a']);
    });

    it('selects only the clicked item in single selection, even with Shift or Ctrl held', async () => {
      function TestComponent(props: { value: string | null; setValue: (v: string | null) => void }) {
        return (
          <Listbox.Root value={props.value} onValueChange={(v) => props.setValue(v)}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      const result = render(TestComponent, {
        value: 'a' as string | null,
        setValue: (v: string | null) => {
          result.setProps({ value: v });
        },
      });
      const { user } = result;
      const selected = () =>
        screen.getAllByRole('option', { selected: true }).map((option) => option.textContent);

      expect(selected()).toEqual(['a']);

      await user.click(screen.getByRole('option', { name: 'b' }));
      expect(selected()).toEqual(['b']);

      await user.keyboard('{Shift>}');
      await user.click(screen.getByRole('option', { name: 'c' }));
      await user.keyboard('{/Shift}');
      expect(selected()).toEqual(['c']);

      await user.keyboard('{Control>}');
      await user.click(screen.getByRole('option', { name: 'a' }));
      await user.keyboard('{/Control}');
      expect(selected()).toEqual(['a']);
    });
  });

  describe('prop: onValueChange', () => {
    it('is not called when the selected item is pressed again in single selection', async () => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <Listbox.Root defaultValue="a" onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await user.click(screen.getByRole('option', { name: 'b' }));
      expect(handleValueChange).toHaveBeenCalledTimes(1);

      await user.click(screen.getByRole('option', { name: 'b' }));

      expect(handleValueChange).toHaveBeenCalledTimes(1);
    });

    it('is called with the clicked value and the item-press reason', async () => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <Listbox.Root onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await user.click(screen.getByRole('option', { name: 'b' }));

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange.mock.calls[0][0]).toBe('b');
      expect(handleValueChange.mock.calls[0][1].reason).toBe('item-press');
    });

    it.each([
      { outcome: 'keeps', condition: 'canceled', cancel: true, selected: 'a' },
      { outcome: 'moves', condition: 'not canceled', cancel: false, selected: 'b' },
    ])('$outcome the selection when the change is $condition', async ({ cancel, selected }) => {
      const { user } = render(() => (
        <Listbox.Root
          defaultValue="a"
          onValueChange={(_, eventDetails) => {
            if (cancel) {
              eventDetails.cancel();
            }
          }}
        >
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await user.click(screen.getByRole('option', { name: 'b' }));

      expect(
        screen.getAllByRole('option', { selected: true }).map((option) => option.textContent),
      ).toEqual([selected]);
    });

    it.each([
      {
        name: 'an arrow key with activateOnFocus',
        multiple: 'opt-in' as const,
        focus: 'a',
        key: { key: 'ArrowDown' },
      },
      {
        name: 'Shift+ArrowDown',
        multiple: true as const,
        focus: 'c',
        key: { key: 'ArrowDown', shiftKey: true },
      },
      {
        name: 'Ctrl+Shift+End',
        multiple: true as const,
        focus: 'd',
        key: { key: 'End', ctrlKey: true, shiftKey: true },
      },
    ])(
      'keeps the range anchor where it was when the change from $name is canceled',
      async ({ multiple, focus: focusName, key }) => {
        const handleValueChange = vi.fn(
          (_value: string[], eventDetails: Listbox.Root.ChangeEventDetails) => {
            if (eventDetails.reason !== 'item-press') {
              eventDetails.cancel();
            }
          },
        );
        const { user } = render(() => (
          <Listbox.Root activateOnFocus multiple={multiple} onValueChange={handleValueChange}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
              <Listbox.Item value="d">d</Listbox.Item>
              <Listbox.Item value="e">e</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        const option = (name: string) => screen.getByRole('option', { name });
        const selected = () =>
          screen.getAllByRole('option', { selected: true }).map((item) => item.textContent);

        await user.click(option('a'));
        await focus(option(focusName));
        fireEvent.keyDown(option(focusName), key);
        await flushMicrotasks();

        expect(handleValueChange).toHaveBeenCalledTimes(2);
        expect(selected()).toEqual(['a']);

        await user.keyboard('{Shift>}');
        await user.click(option('b'));
        await user.keyboard('{/Shift}');

        expect(selected()).toEqual(['a', 'b']);
      },
    );

    it('is not called when Ctrl+A selects a fully selected list held in a different order', async () => {
      const handleValueChange = vi.fn();
      render(() => (
        <Listbox.Root multiple defaultValue={['b', 'a']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await focus(screen.getByRole('option', { name: 'a' }));
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'a', ctrlKey: true });

      expect(handleValueChange).not.toHaveBeenCalled();
    });

    it('Shift+Click extends from the last applied press after a canceled one', async () => {
      const handleValueChange = vi.fn(
        (value: string[], eventDetails: Listbox.Root.ChangeEventDetails) => {
          if (value.includes('e')) {
            eventDetails.cancel();
          }
        },
      );

      render(() => (
        <Listbox.Root multiple onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
            <Listbox.Item value="e">e</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      fireEvent.click(option('b'));
      fireEvent.click(option('e'));
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['b', 'e']);
      expect(option('e')).toHaveAttribute('aria-selected', 'false');

      fireEvent.click(option('c'), { shiftKey: true });

      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['b', 'c']);
    });
  });

  describe('prop: onItemHighlighted', () => {
    function KeyedApp(props: { names: string[]; onItemHighlighted: (...args: any[]) => void }) {
      return (
        <Listbox.Root onItemHighlighted={props.onItemHighlighted}>
          <Listbox.List>
            <For each={props.names}>
              {(name) => <Listbox.Item value={name}>{name}</Listbox.Item>}
            </For>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    it('is called when the highlighted position gets another item', async () => {
      const handleItemHighlighted = vi.fn();
      const before = ['a', 'b'];
      const after = ['x', 'b'];
      // Upstream keys the items by index, so the first item stays and gets another value.
      function App(props: { names: string[] }) {
        return (
          <Listbox.Root onItemHighlighted={handleItemHighlighted}>
            <Listbox.List>
              <For each={props.names} keyed={false}>
                {(name) => <Listbox.Item value={name()}>{name()}</Listbox.Item>}
              </For>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      const { setProps } = render(App, { names: before });
      await focus(screen.getByRole('option', { name: 'a' }));
      expect(handleItemHighlighted.mock.lastCall?.[0]).toBe('a');
      handleItemHighlighted.mockClear();

      await setProps({ names: after });

      expect(handleItemHighlighted.mock.calls.map((call) => [call[0], call[1].index])).toEqual([
        ['x', 0],
      ]);
    });

    function renderList(onItemHighlighted: Listbox.Root.Props<string>['onItemHighlighted']) {
      return render(() => (
        <Listbox.Root onItemHighlighted={onItemHighlighted}>
          <Listbox.List>
            <Listbox.Item value="apple">Apple</Listbox.Item>
            <Listbox.Item value="banana">Banana</Listbox.Item>
            <Listbox.Item value="cherry">Cherry</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
    }

    it('reports keyboard navigation with the keyboard reason', async () => {
      const handleItemHighlighted = vi.fn();
      renderList(handleItemHighlighted);

      const list = screen.getByRole('listbox');
      await focus(list);
      handleItemHighlighted.mockClear();

      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'Cherry' })).toHaveAttribute('data-highlighted');
      expect(handleItemHighlighted).toHaveBeenCalledTimes(1);
      const [itemValue, eventDetails] = handleItemHighlighted.mock.calls[0];
      expect(itemValue).toBe('cherry');
      expect(eventDetails.reason).toBe('keyboard');
      expect(eventDetails.index).toBe(2);
      expect(eventDetails.event.type).toBe('keydown');
    });

    it('reports focus leaving the list as an unhighlight', async () => {
      const handleItemHighlighted = vi.fn();
      render(() => (
        <div>
          <Listbox.Root onItemHighlighted={handleItemHighlighted}>
            <Listbox.List>
              <Listbox.Item value="apple">Apple</Listbox.Item>
              <Listbox.Item value="banana">Banana</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
          <button>Outside</button>
        </div>
      ));

      await focus(screen.getByRole('option', { name: 'Banana' }));
      handleItemHighlighted.mockClear();

      await focus(screen.getByRole('button', { name: 'Outside' }));

      expect(handleItemHighlighted).toHaveBeenCalledTimes(1);
      const [itemValue, eventDetails] = handleItemHighlighted.mock.calls[0];
      expect(itemValue).toBe(undefined);
      expect(eventDetails.reason).toBe('none');
      expect(eventDetails.index).toBe(-1);
    });

    it('reports focus without navigation with the none reason', async () => {
      const handleItemHighlighted = vi.fn();
      renderList(handleItemHighlighted);

      await focus(screen.getByRole('option', { name: 'Cherry' }));

      expect(handleItemHighlighted).toHaveBeenCalledTimes(1);
      expect(handleItemHighlighted.mock.calls[0][0]).toBe('cherry');
      expect(handleItemHighlighted.mock.calls[0][1].reason).toBe('none');
    });

    it('reports an item that a layout effect focuses on mount', async () => {
      const handleItemHighlighted = vi.fn();
      function App() {
        let item: HTMLElement | undefined;
        onSettled(() => {
          item?.focus();
        });
        return (
          <Listbox.Root onItemHighlighted={handleItemHighlighted}>
            <Listbox.List>
              <Listbox.Item
                ref={(element: HTMLElement) => {
                  item = element;
                }}
                value="apple"
              >
                Apple
              </Listbox.Item>
              <Listbox.Item value="banana">Banana</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      render(() => <App />);
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
      expect(handleItemHighlighted.mock.calls.map((call) => [call[0], call[1].index])).toEqual([
        ['apple', 0],
      ]);
    });

    it('reports the item that takes the place of a removed highlighted item', async () => {
      const handleItemHighlighted = vi.fn();
      const { setProps } = render(KeyedApp, {
        names: ['a', 'b', 'c'],
        onItemHighlighted: handleItemHighlighted,
      });
      await focus(screen.getByRole('option', { name: 'b' }));
      expect(handleItemHighlighted.mock.lastCall?.[0]).toBe('b');
      handleItemHighlighted.mockClear();

      await setProps({ names: ['a', 'c'] });

      expect(handleItemHighlighted.mock.calls.map((call) => [call[0], call[1].index])).toEqual([
        ['c', 1],
      ]);
    });

    it('does not report the highlighted item again when the callback is added later', async () => {
      const handleItemHighlighted = vi.fn();
      function App(props: { onItemHighlighted?: typeof handleItemHighlighted }) {
        return (
          <Listbox.Root onItemHighlighted={props.onItemHighlighted}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      const { setProps } = render(App, {} as { onItemHighlighted?: typeof handleItemHighlighted });
      await focus(screen.getByRole('option', { name: 'a' }));

      await setProps({ onItemHighlighted: handleItemHighlighted });
      expect(handleItemHighlighted).not.toHaveBeenCalled();

      fireEvent.keyDown(screen.getByRole('option', { name: 'a' }), { key: 'ArrowDown' });
      expect(handleItemHighlighted.mock.calls.map((call) => call[0])).toEqual(['b']);
    });

    it('reports the new value when the value of the highlighted item changes', async () => {
      const handleItemHighlighted = vi.fn();
      function App(props: { second: string }) {
        return (
          <Listbox.Root onItemHighlighted={handleItemHighlighted}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value={props.second}>second</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }
      const { setProps } = render(App, { second: 'b' });
      await focus(screen.getByRole('option', { name: 'second' }));
      expect(handleItemHighlighted.mock.lastCall?.[0]).toBe('b');

      await setProps({ second: 'c' });

      expect(handleItemHighlighted.mock.lastCall?.[0]).toBe('c');
    });

    it('reports only the new highlighted position after the items are reordered', async () => {
      const handleItemHighlighted = vi.fn();
      const { setProps } = render(KeyedApp, {
        names: ['a', 'b', 'c'],
        onItemHighlighted: handleItemHighlighted,
      });
      await focus(screen.getByRole('option', { name: 'b' }));
      expect(handleItemHighlighted.mock.lastCall).toEqual([
        'b',
        expect.objectContaining({ index: 1 }),
      ]);
      handleItemHighlighted.mockClear();

      await setProps({ names: ['c', 'a', 'b'] });

      expect(screen.getByRole('option', { name: 'b' })).toHaveFocus();
      expect(handleItemHighlighted.mock.calls.map((call) => [call[0], call[1].index])).toEqual([
        ['b', 2],
      ]);
    });

    it.each([
      { name: 'first', focused: 'a', index: 0 },
      { name: 'last', focused: 'b', index: 1 },
    ])(
      'reports an unhighlight once when every item is removed with focus on the $name one',
      async ({ focused, index }) => {
        const handleItemHighlighted = vi.fn();
        const { setProps } = render(KeyedApp, {
          names: ['a', 'b'],
          onItemHighlighted: handleItemHighlighted,
        });
        await focus(screen.getByRole('option', { name: focused }));
        expect(handleItemHighlighted.mock.lastCall?.[1].index).toBe(index);
        handleItemHighlighted.mockClear();

        await setProps({ names: [] });

        expect(handleItemHighlighted.mock.calls.map((call) => [call[0], call[1].index])).toEqual([
          [undefined, -1],
        ]);
      },
    );
  });

  function renderListWithOutsideButton(
    rootProps: Listbox.Root.Props<string, boolean | 'opt-in'> = {},
  ) {
    return render(() => (
      <div>
        <Listbox.Root {...rootProps}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
        <button>Outside</button>
      </div>
    ));
  }

  describe('highlight', () => {
    it('does not highlight an item on hover while focus is outside the list', async () => {
      const handleItemHighlighted = vi.fn();
      renderListWithOutsideButton({ onItemHighlighted: handleItemHighlighted });
      const outside = screen.getByRole('button');
      const item = screen.getByRole('option', { name: 'b' });
      await focus(outside);

      fireEvent.mouseMove(item, { movementX: 1 });

      expect(outside).toHaveFocus();
      expect(item).not.toHaveAttribute('data-highlighted');
      expect(handleItemHighlighted).not.toHaveBeenCalled();
    });

    it.each(selectionModes)(
      'continues keyboard navigation from the focused item after hover in $name mode',
      async ({ multiple }) => {
        const handleItemHighlighted = vi.fn();
        const { user } = renderListWithOutsideButton({
          multiple,
          activateOnFocus: true,
          onItemHighlighted: handleItemHighlighted,
        });
        const [itemA, itemB, itemC] = screen.getAllByRole('option');
        await user.click(itemA);
        expect(itemA).toHaveFocus();
        expect(itemA).toHaveAttribute('data-highlighted');
        expect(itemA).toHaveAttribute('data-selected');
        handleItemHighlighted.mockClear();

        fireEvent.mouseMove(itemC, { movementX: 1 });
        expect(itemA).toHaveFocus();
        expect(itemA).toHaveAttribute('data-highlighted');
        expect(itemC).not.toHaveAttribute('data-highlighted');

        fireEvent.mouseLeave(screen.getByRole('listbox'));
        expect(itemA).toHaveAttribute('data-highlighted');
        expect(handleItemHighlighted).not.toHaveBeenCalled();

        await user.keyboard('{ArrowDown}');
        expect(itemB).toHaveFocus();
        expect(screen.getAllByRole('option', { selected: true })).toEqual([itemB]);
      },
    );

    it('extends the selection from the focused item while another item is hovered', async () => {
      const { user } = renderListWithOutsideButton({ multiple: true });
      const [itemA, itemB, itemC] = screen.getAllByRole('option');
      await user.click(itemA);
      expect(screen.getAllByRole('option', { selected: true })).toEqual([itemA]);

      fireEvent.mouseMove(itemC, { movementX: 1 });
      await user.keyboard('{Shift>}{ArrowDown}{/Shift}');

      expect(itemB).toHaveFocus();
      expect(screen.getAllByRole('option', { selected: true })).toEqual([itemA, itemB]);
    });

    it.skipIf(isJSDOM)(
      'highlights the item that receives focus when pressing a group label',
      async () => {
        const { userEvent } = await import('vitest/browser');
        onTestFinished(resetBrowserPointer);
        const handleItemHighlighted = vi.fn();
        render(() => (
          <Listbox.Root onItemHighlighted={handleItemHighlighted}>
            <Listbox.List>
              <Listbox.Group>
                <Listbox.GroupLabel>Fruits</Listbox.GroupLabel>
                <Listbox.Item value="apple">Apple</Listbox.Item>
                <Listbox.Item value="banana">Banana</Listbox.Item>
              </Listbox.Group>
            </Listbox.List>
          </Listbox.Root>
        ));
        const apple = screen.getByRole('option', { name: 'Apple' });
        expect(apple).not.toHaveFocus();
        await userEvent.click(screen.getByText('Fruits'));
        await flushMicrotasks();
        expect(apple).toHaveFocus();
        expect(apple).toHaveAttribute('data-highlighted');
        expect(handleItemHighlighted).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(apple, { key: 'ArrowDown' });
        await flushMicrotasks();
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveAttribute('data-highlighted');
      },
    );

    it('removes the highlight when focus leaves the list and restores it when focus returns', async () => {
      const { user } = renderListWithOutsideButton({ defaultValue: 'b' });
      const itemB = screen.getByRole('option', { name: 'b' });

      await focus(itemB);
      expect(itemB).toHaveAttribute('data-highlighted');

      await user.keyboard('{Tab}');
      expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
      expect(itemB).not.toHaveAttribute('data-highlighted');
      expect(itemB).toHaveAttribute('tabindex', '0');

      await user.keyboard('{Shift>}{Tab}{/Shift}');
      expect(itemB).toHaveFocus();
      expect(itemB).toHaveAttribute('data-highlighted');
    });

    it('keeps the highlight on the focused item when the items are reordered', async () => {
      function App(props: { items: string[] }) {
        return (
          <Listbox.Root>
            <Listbox.List>
              <For each={props.items}>
                {(item) => <Listbox.Item value={item}>{item}</Listbox.Item>}
              </For>
            </Listbox.List>
          </Listbox.Root>
        );
      }
      const { setProps, user } = render(App, { items: ['a', 'b', 'c'] });
      const itemA = screen.getByRole('option', { name: 'a' });

      await focus(itemA);
      expect(itemA).toHaveAttribute('data-highlighted');

      await setProps({ items: ['b', 'a', 'c'] });

      expect(itemA).toHaveFocus();
      expect(itemA).toHaveAttribute('data-highlighted');
      expect(screen.getByRole('option', { name: 'b' })).not.toHaveAttribute('data-highlighted');

      await user.keyboard('{ArrowDown}');
      expect(screen.getByRole('option', { name: 'c' })).toHaveFocus();
    });
  });

  describe('tab stop', () => {
    function renderList(rootProps: Listbox.Root.Props<string> = {}) {
      return render(() => (
        <div>
          <button>Before</button>
          <Listbox.Root {...rootProps}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        </div>
      ));
    }

    it.each([
      { name: 'the selected item', rootProps: { defaultValue: 'c' }, expected: 'c' },
      { name: 'the first item when nothing is selected', rootProps: {}, expected: 'a' },
    ])('focuses $name when tabbing into the list', async ({ rootProps, expected }) => {
      const { user } = renderList(rootProps);
      await focus(screen.getByRole('button', { name: 'Before' }));

      await user.keyboard('{Tab}');

      expect(screen.getByRole('option', { name: expected })).toHaveFocus();
    });

    it('leaves the list with Shift+Tab from an item', async () => {
      const { user } = renderList();
      const itemB = screen.getByRole('option', { name: 'b' });
      await focus(itemB);

      await user.keyboard('{Shift>}{Tab}{/Shift}');

      expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
    });

    function ItemsApp(props: { items: string[] }) {
      return (
        <Listbox.Root defaultValue="c">
          <Listbox.List>
            <For each={props.items}>
              {(item) => <Listbox.Item value={item}>{item}</Listbox.Item>}
            </For>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    it('moves the tab stop to the selected item when the items load', async () => {
      const { setProps } = render(ItemsApp, { items: [] as string[] });

      await setProps({ items: ['a', 'b', 'c'] });

      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('tabindex', '0');
    });

    it('keeps the tab stop on the selected item when an item is added before it', async () => {
      const { setProps } = render(ItemsApp, { items: ['b', 'c'] });
      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('tabindex', '0');

      await setProps({ items: ['a', 'b', 'c'] });

      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('tabindex', '0');
      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('tabindex', '-1');
    });

    it('moves the tab stop to a newly selected item while the list does not have focus', async () => {
      function App(props: { value: string }) {
        return (
          <Listbox.Root value={props.value}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }
      const { setProps } = render(App, { value: 'a' });
      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('tabindex', '0');

      await setProps({ value: 'b' });

      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('tabindex', '0');
      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('tabindex', '-1');
    });

    it.each([
      { name: 'the selected item', rootProps: { defaultValue: 'a' }, expected: 'a' },
      { name: 'the first item when nothing is selected', rootProps: {}, expected: 'a' },
      {
        name: 'the first selected item with multiple selection',
        rootProps: { multiple: true, defaultValue: ['d', 'b'] },
        expected: 'b',
      },
    ])('returns focus to $name when tabbing back in', async ({ rootProps, expected }) => {
      const { user } = render(() => (
        <div>
          <Listbox.Root {...(rootProps as Listbox.Root.Props<string, boolean>)}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
              <Listbox.Item value="d">d</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
          <button>Outside</button>
        </div>
      ));
      const itemC = screen.getByRole('option', { name: 'c' });

      await focus(itemC);
      expect(itemC).toHaveAttribute('tabindex', '0');

      await user.keyboard('{Tab}');
      expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();

      await user.keyboard('{Shift>}{Tab}{/Shift}');
      expect(screen.getByRole('option', { name: expected })).toHaveFocus();
    });

    it('moves to the first item when the value of the selected item changes', async () => {
      function App(props: { second: string }) {
        return (
          <div>
            <button>Before</button>
            <Listbox.Root defaultValue="b">
              <Listbox.List>
                <Listbox.Item value="a">a</Listbox.Item>
                <Listbox.Item value={props.second}>{props.second}</Listbox.Item>
              </Listbox.List>
            </Listbox.Root>
          </div>
        );
      }
      const { user, setProps } = render(App, { second: 'b' });
      expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('tabindex', '0');

      await setProps({ second: 'c' });
      await focus(screen.getByRole('button', { name: 'Before' }));
      await user.keyboard('{Tab}');

      expect(screen.getByRole('option', { name: 'a' })).toHaveFocus();
    });

    describe('disabled items', () => {
      const data = [
        { value: 'a', disabled: true },
        { value: 'b', disabled: true },
        { value: 'c', disabled: false },
        { value: 'd', disabled: false },
      ];

      function renderDisabledList(rootProps: Listbox.Root.Props<string> = {}) {
        return render(() => (
          <div>
            <button>Before</button>
            <Listbox.Root {...rootProps}>
              <Listbox.List>
                <For each={data}>
                  {(item) => (
                    <Listbox.Item value={item.value} disabled={item.disabled}>
                      {item.value}
                    </Listbox.Item>
                  )}
                </For>
              </Listbox.List>
            </Listbox.Root>
          </div>
        ));
      }

      it('focuses the first item that is not disabled when nothing is selected', async () => {
        const { user } = renderDisabledList();
        await focus(screen.getByRole('button', { name: 'Before' }));

        await user.keyboard('{Tab}');

        expect(screen.getByRole('option', { name: 'c' })).toHaveFocus();
      });

      it('focuses a selected item that is disabled', async () => {
        const { user } = renderDisabledList({ defaultValue: 'b' });
        await focus(screen.getByRole('button', { name: 'Before' }));

        await user.keyboard('{Tab}');

        expect(screen.getByRole('option', { name: 'b' })).toHaveFocus();
      });

      it('returns focus to the first item that is not disabled when tabbing back in', async () => {
        const { user } = renderDisabledList();
        const itemD = screen.getByRole('option', { name: 'd' });
        await focus(itemD);
        expect(itemD).toHaveAttribute('tabindex', '0');

        await user.keyboard('{Shift>}{Tab}{/Shift}');
        expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();

        await user.keyboard('{Tab}');
        expect(screen.getByRole('option', { name: 'c' })).toHaveFocus();
      });

      it('moves the tab stop when the item holding it becomes disabled', async () => {
        function App(props: { disabled: boolean }) {
          return (
            <Listbox.Root>
              <Listbox.List>
                <Listbox.Item value="a" disabled={props.disabled}>
                  a
                </Listbox.Item>
                <Listbox.Item value="b">b</Listbox.Item>
              </Listbox.List>
            </Listbox.Root>
          );
        }
        const { setProps } = render(App, { disabled: false });
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('tabindex', '0');

        await setProps({ disabled: true });

        expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('tabindex', '0');
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('tabindex', '-1');

        await setProps({ disabled: false });

        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('tabindex', '0');
      });

      it('moves the tab stop to the first item that stops being disabled when all were', async () => {
        function App(props: { disabled: boolean }) {
          return (
            <Listbox.Root>
              <Listbox.List>
                <Listbox.Item value="a" disabled>
                  a
                </Listbox.Item>
                <Listbox.Item value="b" disabled={props.disabled}>
                  b
                </Listbox.Item>
              </Listbox.List>
            </Listbox.Root>
          );
        }
        const { setProps } = render(App, { disabled: true });
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('tabindex', '0');

        await setProps({ disabled: false });

        expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('tabindex', '0');
      });
    });
  });

  describe('multiple selection', () => {
    it.each([
      {
        name: 'replaces the selection in opt-in mode',
        multiple: 'opt-in' as const,
        expected: [['c']],
      },
      {
        name: 'toggles the item in multiple mode',
        multiple: true as const,
        expected: [
          ['a', 'b', 'c'],
          ['a', 'b'],
        ],
      },
    ])('tapping an item twice $name', async ({ multiple, expected }) => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <Listbox.Root
          multiple={multiple}
          defaultValue={['a', 'b']}
          onValueChange={handleValueChange}
        >
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const [a, b, c] = screen.getAllByRole('option');
      const selected = () => screen.getAllByRole('option', { selected: true });
      expect(selected()).toEqual([a, b]);

      await user.pointer({ target: c, keys: '[TouchA]' });
      expect(selected()).toEqual(multiple === true ? [a, b, c] : [c]);

      await user.pointer({ target: c, keys: '[TouchA]' });
      expect(selected()).toEqual(multiple === true ? [a, b] : [c]);
      expect(handleValueChange.mock.calls.map(([value]) => value)).toEqual(expected);
    });

    it('should toggle items on click', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple defaultValue={['a']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('data-selected', '');

      // Add item b
      fireEvent.click(screen.getByRole('option', { name: 'b' }));

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      const firstCallValue = handleValueChange.mock.calls[0][0];
      expect(firstCallValue).toEqual(['a', 'b']);

      // Toggle item a off
      fireEvent.click(screen.getByRole('option', { name: 'a' }));

      expect(handleValueChange).toHaveBeenCalledTimes(2);
      const secondCallValue = handleValueChange.mock.calls[1][0];
      expect(secondCallValue).toEqual(['b']);
    });

    it.each(multipleModes)(
      'Shift+Click keeps the range on a repeat and resizes it from the original anchor in $name mode',
      async ({ multiple }) => {
        const { user } = render(() => (
          <Listbox.Root multiple={multiple} defaultValue={['a', 'd']}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
              <Listbox.Item value="d">d</Listbox.Item>
              <Listbox.Item value="e">e</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        const [outside, anchor, near, preselected, far] = screen.getAllByRole('option');
        const selected = () => screen.getAllByRole('option', { selected: true });
        expect(selected()).toEqual([outside, preselected]);
        if (multiple === 'opt-in') {
          await user.keyboard('{Meta>}');
        }
        await user.click(anchor);
        if (multiple === 'opt-in') {
          await user.keyboard('{/Meta}');
        }
        expect(selected()).toEqual([outside, anchor, preselected]);
        await user.keyboard('{Shift>}');
        await user.click(far);
        expect(selected()).toEqual([outside, anchor, near, preselected, far]);
        await user.click(far);
        expect(selected()).toEqual([outside, anchor, near, preselected, far]);
        await user.click(near);
        expect(selected()).toEqual([outside, anchor, near]);
        await user.click(preselected);
        await user.keyboard('{/Shift}');
        expect(selected()).toEqual([outside, anchor, near, preselected]);
      },
    );

    it.each(multipleModes)(
      'Shift+Click does nothing when the initial range is fully selected in $name mode',
      async ({ multiple }) => {
        const handleValueChange = vi.fn();
        const { user } = render(() => (
          <Listbox.Root
            multiple={multiple}
            defaultValue={['a', 'b', 'c']}
            onValueChange={handleValueChange}
          >
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        const [a, b, c] = screen.getAllByRole('option');
        expect(screen.getAllByRole('option', { selected: true })).toEqual([a, b, c]);
        await user.keyboard('{Shift>}');
        await user.click(c);
        // The first click didn't start a range that the second could shrink.
        await user.click(b);
        await user.keyboard('{/Shift}');

        expect(handleValueChange).not.toHaveBeenCalled();
        expect(screen.getAllByRole('option', { selected: true })).toEqual([a, b, c]);
      },
    );

    it('Shift+Click reverses a range without changing unrelated selections', async () => {
      const handleValueChange = vi.fn();

      const { user } = render(() => (
        <Listbox.Root multiple defaultValue={[]} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
            <Listbox.Item value="e">e</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      await user.click(option('a'));
      await user.click(option('e'));
      // The plain press on c sets the range anchor.
      await user.click(option('c'));
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'e', 'c']);

      await user.keyboard('{Shift>}');
      await user.click(option('d'));
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'e', 'c', 'd']);

      // The range flips to the other side of the anchor.
      await user.click(option('a'));
      await user.keyboard('{/Shift}');
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'e', 'c', 'b']);
    });

    it('Ctrl+Shift+Click only adds to the selection, even on a fully selected range', async () => {
      const { user } = render(() => (
        <Listbox.Root multiple defaultValue={['a']}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const [a, b, c] = screen.getAllByRole('option');
      await user.click(b);
      expect(c).toHaveAttribute('aria-selected', 'false');
      await user.keyboard('{Control>}{Shift>}');
      await user.click(c);
      expect(screen.getAllByRole('option', { selected: true })).toEqual([a, b, c]);
      await user.click(c);
      await user.keyboard('{/Shift}{/Control}');
      expect(screen.getAllByRole('option', { selected: true })).toEqual([a, b, c]);
    });
  });

  describe('prop: multiple', () => {
    describe('when it changes with an uncontrolled value', () => {
      function TestListbox(props: {
        multiple: boolean;
        defaultValue?: string | string[];
        onValueChange: (value: any) => void;
      }) {
        return (
          <Listbox.Root<string, boolean> {...(props as any)}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      it('keeps the selected item selected when set to true', async () => {
        const handleValueChange = vi.fn();
        const { setProps, user } = render(TestListbox, {
          multiple: false,
          defaultValue: 'a',
          onValueChange: handleValueChange,
        });
        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('aria-selected', 'true');

        await setProps({ multiple: true });

        expect(screen.getByRole('option', { name: 'a' })).toHaveAttribute('aria-selected', 'true');

        await user.click(screen.getByRole('option', { name: 'b' }));

        expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'b']);
      });

      it('keeps the selection empty without logging an error when set to true', async () => {
        const handleValueChange = vi.fn();
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { setProps, user } = render(TestListbox, {
          multiple: false,
          onValueChange: handleValueChange,
        });

        await setProps({ multiple: true });
        const errors = consoleErrorSpy.mock.calls.length;
        consoleErrorSpy.mockRestore();

        expect(errors).toBe(0);

        await user.click(screen.getByRole('option', { name: 'b' }));

        expect(handleValueChange.mock.lastCall?.[0]).toEqual(['b']);
      });

      it('keeps the first selected item selected when set to false', async () => {
        const handleValueChange = vi.fn();
        const { setProps, user } = render(TestListbox, {
          multiple: true,
          defaultValue: ['b', 'c'],
          onValueChange: handleValueChange,
        });
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('aria-selected', 'true');

        await setProps({ multiple: false });

        expect(screen.getByRole('option', { name: 'b' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('aria-selected', 'false');

        await user.click(screen.getByRole('option', { name: 'a' }));

        expect(handleValueChange.mock.lastCall?.[0]).toBe('a');
      });
    });
  });

  describe('prop: multiple="opt-in"', () => {
    it('should replace the selection on plain click', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple="opt-in" defaultValue={['a', 'b']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      fireEvent.click(screen.getByRole('option', { name: 'c' }));

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange.mock.calls[0][0]).toEqual(['c']);
    });

    it('should toggle items on Ctrl/Cmd+Click', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple="opt-in" defaultValue={['a', 'b']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const itemC = screen.getByRole('option', { name: 'c' });

      fireEvent.click(itemC, { ctrlKey: true });
      fireEvent.click(itemC, { metaKey: true });

      expect(handleValueChange).toHaveBeenCalledTimes(2);
      expect(handleValueChange.mock.calls[0][0]).toEqual(['a', 'b', 'c']);
      expect(handleValueChange.mock.calls[1][0]).toEqual(['a', 'b']);
    });

    function renderOptIn(
      props: Partial<Listbox.Root.Props<string, 'opt-in'>> = {},
      onValueChange = vi.fn(),
    ) {
      return render(() => (
        <Listbox.Root multiple="opt-in" activateOnFocus onValueChange={onValueChange} {...props}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
    }

    it('moves the selection and the range anchor with focus on plain arrow keys', async () => {
      const handleValueChange = vi.fn();
      const { user } = renderOptIn({ defaultValue: ['a', 'b'] }, handleValueChange);

      const itemB = screen.getByRole('option', { name: 'b' });
      await user.click(itemB);
      expect(itemB).toHaveAttribute('data-highlighted');

      fireEvent.keyDown(itemB, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('data-highlighted');
      expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['b'], ['c']]);

      // The range starts at c. Shrink it back to the anchor.
      await user.keyboard('{Shift>}');
      await user.click(screen.getByRole('option', { name: 'a' }));
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['c', 'a', 'b']);
      await user.click(screen.getByRole('option', { name: 'c' }));
      await user.keyboard('{/Shift}');

      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['c']);
    });

    it.each([
      { name: 'Ctrl', modifier: { ctrlKey: true } },
      { name: 'Cmd', modifier: { metaKey: true } },
    ])('moves focus without changing the selection on $name+arrow keys', async ({ modifier }) => {
      const handleValueChange = vi.fn();
      renderOptIn({ defaultValue: ['a'] }, handleValueChange);

      const itemA = screen.getByRole('option', { name: 'a' });
      await focus(itemA);
      expect(itemA).toHaveAttribute('data-highlighted');

      fireEvent.keyDown(itemA, { key: 'ArrowDown', ...modifier });
      await flushMicrotasks();

      const itemB = screen.getByRole('option', { name: 'b' });
      expect(itemB).toHaveAttribute('data-highlighted');
      expect(handleValueChange).not.toHaveBeenCalled();

      fireEvent.keyDown(itemB, { key: ' ', ctrlKey: true });
      fireEvent.keyUp(itemB, { key: ' ', ctrlKey: true });
      await flushMicrotasks();

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange.mock.calls[0][0]).toEqual(['a', 'b']);
    });

    it('uses the disabled item that cleared the selection as the next range anchor', async () => {
      const handleValueChange = vi.fn();
      render(() => (
        <Listbox.Root
          multiple="opt-in"
          activateOnFocus
          defaultValue={['e']}
          onValueChange={handleValueChange}
        >
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
            <Listbox.Item value="e">e</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      await focus(option('a'));
      expect(option('e')).toHaveAttribute('aria-selected', 'true');
      fireEvent.keyDown(option('a'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(option('b')).toHaveFocus();
      expect(screen.queryAllByRole('option', { selected: true })).toEqual([]);

      fireEvent.click(option('d'), { shiftKey: true });
      expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([[], ['c', 'd']]);

      await focus(option('b'));
      fireEvent.keyDown(option('b'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['c']);
    });

    it('keeps a selected disabled item selected when the selection moves with focus', async () => {
      const handleValueChange = vi.fn();
      render(() => (
        <Listbox.Root
          multiple="opt-in"
          activateOnFocus
          defaultValue={['a', 'b', 'c']}
          onValueChange={handleValueChange}
        >
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await focus(screen.getByRole('option', { name: 'a' }));
      fireEvent.keyDown(screen.getByRole('option', { name: 'a' }), { key: 'End' });
      await flushMicrotasks();

      expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['c', 'b']]);
    });

    it('Ctrl+Shift+Click adds a range without moving its anchor in opt-in mode', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple="opt-in" defaultValue={['a']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
            <Listbox.Item value="e">e</Listbox.Item>
            <Listbox.Item value="f">f</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      fireEvent.click(screen.getByRole('option', { name: 'c' }), { ctrlKey: true });
      fireEvent.click(screen.getByRole('option', { name: 'e' }), {
        ctrlKey: true,
        shiftKey: true,
      });

      expect(handleValueChange).toHaveBeenCalledTimes(2);
      expect(handleValueChange.mock.calls[0][0]).toEqual(['a', 'c']);
      expect(handleValueChange.mock.calls[1][0]).toEqual(['a', 'c', 'd', 'e']);

      fireEvent.click(screen.getByRole('option', { name: 'f' }), { shiftKey: true });
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'c', 'd', 'e', 'f']);
      fireEvent.click(screen.getByRole('option', { name: 'd' }), { shiftKey: true });
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'c', 'd']);
    });

    it('moves focus without the selection when the change is canceled during opt-in navigation', async () => {
      const handleValueChange = vi.fn(
        (_value: string[], eventDetails: Listbox.Root.ChangeEventDetails) => {
          eventDetails.cancel();
        },
      );

      render(() => (
        <Listbox.Root
          multiple="opt-in"
          activateOnFocus
          defaultValue={['a']}
          onValueChange={handleValueChange}
        >
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      await focus(option('a'));
      fireEvent.keyDown(option('a'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(option('b')).toHaveFocus();
      expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['b']]);
      expect(option('a')).toHaveAttribute('aria-selected', 'true');
      expect(option('b')).toHaveAttribute('aria-selected', 'false');
    });
  });

  describe('prop: activateOnFocus', () => {
    it.each(selectionModes)(
      'clears the $name selection once when navigating across disabled items',
      async ({ multiple }) => {
        const handleValueChange = vi.fn();
        const { user } = render(() => (
          <Listbox.Root<string, boolean | 'opt-in'>
            multiple={multiple}
            activateOnFocus
            defaultValue={(multiple ? ['a', 'd'] : 'a') as any}
            onValueChange={handleValueChange}
          >
            <Listbox.List>
              <Listbox.Item value="a">Apple</Listbox.Item>
              <Listbox.Item value="b" disabled>
                Banana
              </Listbox.Item>
              <Listbox.Item value="c" disabled>
                Cherry
              </Listbox.Item>
              <Listbox.Item value="d">Date</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        const [apple, banana, cherry, date] = screen.getAllByRole('option');
        const selected = () => screen.queryAllByRole('option', { selected: true });
        await focus(apple);
        expect(selected()).toEqual(multiple ? [apple, date] : [apple]);

        await user.keyboard('b');
        expect(banana).toHaveFocus();
        expect(selected()).toEqual([]);
        expect(handleValueChange).toHaveBeenCalledWith(
          multiple ? [] : null,
          expect.objectContaining({ reason: 'list-navigation' }),
        );

        await user.keyboard('{ArrowDown}');
        expect(cherry).toHaveFocus();
        expect(selected()).toEqual([]);
        expect(handleValueChange).toHaveBeenCalledTimes(1);

        await user.keyboard('{ArrowDown}');
        expect(date).toHaveFocus();
        expect(selected()).toEqual([date]);
      },
    );

    it('updates keyboard navigation without resetting the selection', async () => {
      function App(props: { activateOnFocus: boolean }) {
        return (
          <Listbox.Root multiple defaultValue={['a', 'c']} activateOnFocus={props.activateOnFocus}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }
      const { user, setProps } = render(App, { activateOnFocus: false });

      const [a, b, c] = screen.getAllByRole('option');
      const selected = () => screen.getAllByRole('option', { selected: true });
      await focus(a);
      await user.keyboard('{ArrowDown}');
      expect(b).toHaveFocus();
      expect(selected()).toEqual([a, c]);

      await setProps({ activateOnFocus: true });
      expect(selected()).toEqual([a, c]);
      await user.keyboard('{Control>}{ArrowUp}{/Control}');
      expect(a).toHaveFocus();
      expect(selected()).toEqual([a, c]);
      await user.keyboard('{ArrowDown}');
      expect(b).toHaveFocus();
      expect(selected()).toEqual([b]);

      await setProps({ activateOnFocus: false });
      await user.keyboard('{ArrowDown}');
      expect(c).toHaveFocus();
      expect(selected()).toEqual([b]);
    });
  });

  describe('keyboard navigation', () => {
    describe.each(selectionModes)('$name selection', ({ multiple }) => {
      function renderList(
        onValueChange: Listbox.Root.Props<string, boolean | 'opt-in'>['onValueChange'],
        activateOnFocus?: boolean,
      ) {
        return render(() => (
          <Listbox.Root<string, boolean | 'opt-in'>
            multiple={multiple}
            activateOnFocus={activateOnFocus}
            defaultValue={(multiple ? ['a'] : 'a') as any}
            onValueChange={onValueChange}
          >
            <Listbox.List>
              <Listbox.Item value="a">Apple</Listbox.Item>
              <Listbox.Item value="b">Banana</Listbox.Item>
              <Listbox.Item value="c">Cherry</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
      }

      it.each([
        { name: 'only moves focus by default', activateOnFocus: undefined },
        { name: 'selects the focused item with activateOnFocus', activateOnFocus: true },
      ])('$name on arrows, Home, End and typeahead', async ({ activateOnFocus }) => {
        const handleValueChange = vi.fn();
        const { user } = renderList(handleValueChange, activateOnFocus);
        const [apple, banana, cherry] = screen.getAllByRole('option');
        await focus(apple);
        expect(screen.getAllByRole('option', { selected: true })).toEqual([apple]);

        await user.keyboard('{ArrowDown}');
        expect(banana).toHaveFocus();
        await user.keyboard('{End}');
        expect(cherry).toHaveFocus();
        await user.keyboard('{Home}');
        expect(apple).toHaveFocus();
        await user.keyboard('b');
        expect(banana).toHaveFocus();
        expect(banana).toHaveAttribute('data-highlighted');
        expect(screen.getAllByRole('option', { selected: true })).toEqual([
          activateOnFocus ? banana : apple,
        ]);
        const values = activateOnFocus ? ['b', 'c', 'a', 'b'] : [];
        expect(
          handleValueChange.mock.calls.map(([value, details]) => [value, details.reason]),
        ).toEqual(values.map((value) => [multiple ? [value] : value, 'list-navigation']));
      });

      it.each([
        { name: 'Space', key: ' ' },
        { name: 'Enter', key: '{Enter}' },
      ])('applies click selection on $name after navigation', async ({ key }) => {
        const handleValueChange = vi.fn();
        const { user } = renderList(handleValueChange);
        const [apple, banana] = screen.getAllByRole('option');
        await focus(apple);
        await user.keyboard('{ArrowDown}');
        expect(banana).toHaveFocus();
        expect(banana).toHaveAttribute('aria-selected', 'false');

        await user.keyboard(key);
        expect(screen.getAllByRole('option', { selected: true })).toEqual(
          multiple === true ? [apple, banana] : [banana],
        );
        expect(handleValueChange).toHaveBeenCalledTimes(1);
        expect(handleValueChange.mock.calls[0][1].reason).toBe('item-press');
      });
    });

    it.each([
      { name: 'ArrowDown', init: { key: 'ArrowDown' }, prevented: true },
      { name: 'Shift+ArrowDown', init: { key: 'ArrowDown', shiftKey: true }, prevented: true },
      { name: 'ArrowRight', init: { key: 'ArrowRight' }, prevented: false },
    ])(
      'prevents the default action of $name on the last item: $prevented',
      async ({ init, prevented }) => {
        render(() => (
          <Listbox.Root multiple>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
        const itemB = screen.getByRole('option', { name: 'b' });
        await focus(itemB);

        const notPrevented = fireEvent.keyDown(itemB, init);

        expect(notPrevented).toBe(!prevented);
        expect(itemB).toHaveFocus();
        expect(itemB).toHaveAttribute('data-highlighted');
      },
    );

    it.each([
      { name: 'ArrowDown', key: '{ArrowDown}', expected: 'd' },
      { name: 'ArrowUp', key: '{ArrowUp}', expected: 'b' },
      { name: 'Home', key: '{Home}', expected: 'a' },
      { name: 'End', key: '{End}', expected: 'e' },
    ])('moves focus and the highlight to item $expected with $name', async ({ key, expected }) => {
      const { user } = render(() => (
        <Listbox.Root>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
            <Listbox.Item value="e">e</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
      const itemC = screen.getByRole('option', { name: 'c' });
      await focus(itemC);
      expect(itemC).toHaveAttribute('data-highlighted');

      await user.keyboard(key);

      const target = screen.getByRole('option', { name: expected });
      expect(target).toHaveFocus();
      expect(target).toHaveAttribute('data-highlighted');
      expect(itemC).not.toHaveAttribute('data-highlighted');
    });

    it.each([
      { name: 'Enter', key: '{Enter}' },
      { name: 'Space', key: '[Space]' },
    ])('selects the focused item with $name', async ({ key }) => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <Listbox.Root onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
      await focus(screen.getByRole('option', { name: 'b' }));
      expect(handleValueChange).not.toHaveBeenCalled();

      await user.keyboard(key);

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange.mock.calls[0][0]).toBe('b');
    });

    it.each([
      { name: 'does not move focus', prevent: true, focused: 'b' },
      { name: 'moves focus', prevent: false, focused: 'c' },
    ])(
      '$name with ArrowDown when an item handler calls preventBaseUIHandler: $prevent',
      async ({ prevent, focused }) => {
        const { user } = render(() => (
          <Listbox.Root>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item
                value="b"
                onKeyDown={(event: any) => {
                  if (prevent) {
                    event.preventBaseUIHandler();
                  }
                }}
              >
                b
              </Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
        await focus(screen.getByRole('option', { name: 'b' }));
        expect(screen.getByRole('option', { name: 'b' })).toHaveFocus();

        await user.keyboard('{ArrowDown}');

        expect(screen.getByRole('option', { name: focused })).toHaveFocus();
      },
    );
  });

  describe('Shift+press before any other press', () => {
    it('extends the range from the first selected item, and keeps extending from it', async () => {
      const handleValueChange = vi.fn();
      render(() => (
        <Listbox.Root multiple defaultValue={['b', 'c']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
            <Listbox.Item value="e">e</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      fireEvent.click(screen.getByRole('option', { name: 'e' }), { shiftKey: true });
      expect(handleValueChange.mock.calls[0][0]).toEqual(['b', 'c', 'd', 'e']);

      // The next Shift+press extends from the same item.
      fireEvent.click(screen.getByRole('option', { name: 'd' }), { shiftKey: true });
      expect(handleValueChange.mock.calls[1][0]).toEqual(['b', 'c', 'd']);
    });
  });

  describe('multi-select keyboard navigation', () => {
    it('Space toggles the focused option on consecutive presses', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple defaultValue={[]} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      // Navigate to item a
      const list = screen.getByRole('listbox');
      await focus(list);
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowDown' });

      await flushMicrotasks();

      const itemB = screen.getByRole('option', { name: 'b' });

      // First Space selects b
      fireEvent.keyDown(itemB, { key: ' ' });

      await flushMicrotasks();

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange.mock.calls[0][0]).toEqual(['b']);

      // Second Space deselects b (should not be blocked by typeahead)
      fireEvent.keyDown(itemB, { key: ' ' });

      await flushMicrotasks();

      expect(handleValueChange).toHaveBeenCalledTimes(2);
      expect(handleValueChange.mock.calls[1][0]).toEqual([]);
    });

    it.each(multipleModes)(
      'Shift+Space selects up to the focused item and ignores a repeat in $name mode',
      async ({ multiple }) => {
        const handleValueChange = vi.fn();

        const { user } = render(() => (
          <Listbox.Root multiple={multiple} defaultValue={['a']} onValueChange={handleValueChange}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
              <Listbox.Item value="d">d</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        if (multiple === 'opt-in') {
          await user.keyboard('{Control>}');
        }
        await user.click(screen.getByRole('option', { name: 'b' }));
        expect(handleValueChange.mock.calls[0][0]).toEqual(['a', 'b']);

        await user.keyboard('{ArrowDown}{ArrowDown}');
        if (multiple === 'opt-in') {
          await user.keyboard('{/Control}');
        }
        expect(screen.getByRole('option', { name: 'd' })).toHaveFocus();
        expect(handleValueChange).toHaveBeenCalledTimes(1);

        await user.keyboard('{Shift>} {/Shift}');

        expect(handleValueChange).toHaveBeenCalledTimes(2);
        expect(handleValueChange.mock.calls[1][0]).toEqual(['a', 'b', 'c', 'd']);

        await user.keyboard('{Shift>} {/Shift}');
        expect(handleValueChange).toHaveBeenCalledTimes(2);
      },
    );

    it('Ctrl+A selects all options', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple defaultValue={[]} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const list = screen.getByRole('listbox');
      await focus(list);
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'a', ctrlKey: true });

      await flushMicrotasks();

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange.mock.calls[0][0]).toEqual(['a', 'b', 'c']);
    });

    it.each<{ name: string; rootProps: Listbox.Root.Props<string, boolean | 'opt-in'> }>([
      { name: 'multiple', rootProps: { multiple: true, defaultValue: ['a', 'b'] } },
      { name: 'opt-in', rootProps: { multiple: 'opt-in', defaultValue: ['a', 'b'] } },
      { name: 'single', rootProps: { defaultValue: 'a' as any } },
    ])('Escape keeps the $name selection and its default action', async ({ rootProps }) => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root {...rootProps} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const itemA = screen.getByRole('option', { name: 'a' });
      await focus(itemA);
      const notPrevented = fireEvent.keyDown(itemA, { key: 'Escape' });

      expect(notPrevented).toBe(true);
      expect(handleValueChange).not.toHaveBeenCalled();
      expect(itemA).toHaveAttribute('aria-selected', 'true');
    });

    it('Ctrl+Shift+Home ignores disabled options in the selected range', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple defaultValue={[]} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const list = screen.getByRole('listbox');
      await focus(list);
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowDown' });

      await flushMicrotasks();

      fireEvent.keyDown(screen.getByRole('option', { name: 'b' }), { key: 'ArrowDown' });

      await flushMicrotasks();

      const itemC = screen.getByRole('option', { name: 'c' });
      fireEvent.keyDown(itemC, { key: 'Home', ctrlKey: true, shiftKey: true });

      await flushMicrotasks();

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange.mock.calls[0][0]).toEqual(['a', 'c']);
    });

    it.each(multipleModes)(
      'Shift+Arrow deselects preselected items that leave the range in $name mode',
      async ({ multiple }) => {
        const handleValueChange = vi.fn();

        render(() => (
          <Listbox.Root
            multiple={multiple}
            defaultValue={['b', 'd']}
            onValueChange={handleValueChange}
          >
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
              <Listbox.Item value="d">d</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        const option = (name: string) => screen.getByRole('option', { name });
        await focus(option('b'));

        fireEvent.keyDown(option('b'), { key: 'ArrowDown', shiftKey: true });
        await flushMicrotasks();
        fireEvent.keyDown(option('c'), { key: 'ArrowDown', shiftKey: true });
        await flushMicrotasks();
        expect(option('d')).toHaveFocus();
        expect(handleValueChange.mock.lastCall?.[0]).toEqual(['b', 'd', 'c']);
        fireEvent.keyDown(option('d'), { key: 'ArrowUp', shiftKey: true });
        await flushMicrotasks();
        expect(option('d')).toHaveAttribute('aria-selected', 'false');
        fireEvent.keyDown(option('c'), { key: 'ArrowUp', shiftKey: true });
        await flushMicrotasks();
        fireEvent.keyDown(option('b'), { key: 'ArrowUp', shiftKey: true });
        await flushMicrotasks();

        expect(option('a')).toHaveAttribute('data-highlighted');
        expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([
          ['b', 'd', 'c'],
          ['b', 'c'],
          ['b'],
          ['b', 'a'],
        ]);
      },
    );

    it.each([
      { name: 'moves away', keys: '{ArrowDown}', focused: 'c', selection: ['a', 'b', 'c'] },
      {
        name: 'moves away and returns',
        keys: '{ArrowDown}{ArrowUp}',
        focused: 'b',
        selection: ['a', 'b'],
      },
    ])(
      'Shift+Arrow starts a new range after focus $name without Shift',
      async ({ keys, focused, selection }) => {
        const { user } = render(() => (
          <Listbox.Root multiple defaultValue={['a']}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        const option = (name: string) => screen.getByRole('option', { name });
        await focus(option('a'));

        await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
        expect(option('b')).toHaveFocus();
        expect(option('b')).toHaveAttribute('aria-selected', 'true');
        await user.keyboard(keys);
        expect(option(focused)).toHaveFocus();
        await user.keyboard('{Shift>}{ArrowUp}{/Shift}');

        expect(
          screen.getAllByRole('option', { selected: true }).map((item) => item.textContent),
        ).toEqual(selection);
      },
    );

    it('Shift+Arrow starts from the item the selection moved to by typing, in opt-in mode', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple="opt-in" activateOnFocus onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="Apple">Apple</Listbox.Item>
            <Listbox.Item value="Banana">Banana</Listbox.Item>
            <Listbox.Item value="Cherry">Cherry</Listbox.Item>
            <Listbox.Item value="Date">Date</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      fireEvent.click(option('Apple'));
      await focus(option('Apple'));
      fireEvent.click(option('Banana'), { shiftKey: true });
      await focus(option('Banana'));
      fireEvent.keyDown(option('Banana'), { key: 'C', shiftKey: true });
      await flushMicrotasks();
      expect(option('Cherry')).toHaveFocus();
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['Cherry']);

      fireEvent.keyDown(option('Cherry'), { key: 'ArrowDown', shiftKey: true });
      await flushMicrotasks();

      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['Cherry', 'Date']);
    });

    it.each(multipleModes)(
      'Shift+Arrow shrinks a Shift+click range and keeps unrelated selections in $name mode',
      async ({ multiple }) => {
        const { user } = render(() => (
          <Listbox.Root multiple={multiple} defaultValue={['a', 'd']}>
            <Listbox.List>
              <For each={['a', 'b', 'c', 'd', 'e']}>
                {(value) => <Listbox.Item value={value}>{value}</Listbox.Item>}
              </For>
            </Listbox.List>
          </Listbox.Root>
        ));
        const [outside, anchor, near, preselected, far] = screen.getAllByRole('option');
        const selected = () => screen.getAllByRole('option', { selected: true });

        expect(selected()).toEqual([outside, preselected]);
        await user.keyboard('{Control>}');
        await user.click(anchor);
        await user.keyboard('{/Control}{Shift>}');
        await user.click(far);
        expect(selected()).toEqual([outside, anchor, near, preselected, far]);

        await user.keyboard('{ArrowUp}{ArrowUp}{/Shift}');
        expect(near).toHaveFocus();
        expect(selected()).toEqual([outside, anchor, near]);
      },
    );

    it('Shift+Arrow continues a range made with Shift+Click', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple defaultValue={[]} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      fireEvent.click(option('a'));
      await focus(option('c'));
      fireEvent.click(option('c'), { shiftKey: true });
      await flushMicrotasks();
      fireEvent.keyDown(option('c'), { key: 'ArrowDown', shiftKey: true });
      await flushMicrotasks();
      fireEvent.keyDown(option('d'), { key: 'ArrowUp', shiftKey: true });
      await flushMicrotasks();
      fireEvent.keyDown(option('c'), { key: 'ArrowUp', shiftKey: true });
      await flushMicrotasks();

      expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([
        ['a'],
        ['a', 'b', 'c'],
        ['a', 'b', 'c', 'd'],
        ['a', 'b', 'c'],
        ['a', 'b'],
      ]);
    });

    it('Shift+Click extends from the anchor of a range made with Shift+Arrow', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple defaultValue={[]} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
            <Listbox.Item value="e">e</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      fireEvent.click(option('a'));
      await focus(option('d'));
      fireEvent.keyDown(option('d'), { key: 'ArrowDown', shiftKey: true });
      await flushMicrotasks();
      fireEvent.click(option('c'), { shiftKey: true });

      expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([
        ['a'],
        ['a', 'd', 'e'],
        ['a', 'd', 'c'],
      ]);
    });

    it('Shift+Arrow starts a new range from the focused item after typing moved focus', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="Apple">Apple</Listbox.Item>
            <Listbox.Item value="Cherry">Cherry</Listbox.Item>
            <Listbox.Item value="Banana">Banana</Listbox.Item>
            <Listbox.Item value="Fig">Fig</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      await focus(option('Apple'));

      fireEvent.keyDown(option('Apple'), { key: 'B', shiftKey: true });
      await flushMicrotasks();
      expect(option('Banana')).toHaveFocus();

      fireEvent.keyDown(option('Banana'), { key: 'ArrowDown', shiftKey: true });
      await flushMicrotasks();

      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['Banana', 'Fig']);
    });

    it('keeps the selection when a Shift+Arrow range contains only disabled items', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple="opt-in" defaultValue={['c']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a" disabled>
              a
            </Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      await focus(option('a'));
      expect(option('c')).toHaveAttribute('aria-selected', 'true');
      fireEvent.keyDown(option('a'), { key: 'ArrowDown', shiftKey: true });
      await flushMicrotasks();

      expect(option('b')).toHaveFocus();
      expect(option('c')).toHaveAttribute('aria-selected', 'true');
      expect(handleValueChange).not.toHaveBeenCalled();
    });

    it('Shift+ArrowDown focuses disabled options without selecting them', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple defaultValue={['a']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const itemA = screen.getByRole('option', { name: 'a' });
      await focus(itemA);
      fireEvent.keyDown(itemA, { key: 'ArrowDown', shiftKey: true });

      await flushMicrotasks();

      expect(handleValueChange).not.toHaveBeenCalled();
      expect(screen.getByRole('option', { name: 'b' })).toHaveFocus();
    });

    it.each([
      {
        name: 'Ctrl+Shift+Home',
        key: 'Home',
        outside: 'd',
        focused: 'b',
        rangeEnd: 'a',
        range: ['d', 'a', 'b'],
        shiftClicked: 'c',
        extended: ['d', 'a', 'b', 'c'],
      },
      {
        name: 'Ctrl+Shift+End',
        key: 'End',
        outside: 'a',
        focused: 'c',
        rangeEnd: 'd',
        range: ['a', 'c', 'd'],
        shiftClicked: 'b',
        extended: ['a', 'c', 'd', 'b'],
      },
    ])(
      '$name selects up to the end of the list, preserving selections outside the range, and moves focus and the range anchor there',
      async ({ key, outside, focused, rangeEnd, range, shiftClicked, extended }) => {
        const handleValueChange = vi.fn();

        render(() => (
          <Listbox.Root multiple defaultValue={[]} onValueChange={handleValueChange}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
              <Listbox.Item value="d">d</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        const option = (name: string) => screen.getByRole('option', { name });
        fireEvent.click(option(outside));
        await focus(option(focused));
        expect(option(focused)).toHaveFocus();

        fireEvent.keyDown(option(focused), { key, ctrlKey: true, shiftKey: true });
        await flushMicrotasks();

        expect(handleValueChange.mock.calls[1][0]).toEqual(range);
        expect(option(rangeEnd)).toHaveFocus();

        // The next Shift+Click extends from the end of the list, where focus moved.
        fireEvent.click(option(shiftClicked), { shiftKey: true });

        expect(handleValueChange.mock.calls[2][0]).toEqual(extended);
        fireEvent.click(option(rangeEnd), { shiftKey: true });
        expect(handleValueChange.mock.calls[3][0]).toEqual([outside, rangeEnd]);
      },
    );

    describe('horizontal orientation', () => {
      it.each([
        {
          name: 'Shift+ArrowRight extends the selection to the next option',
          key: 'ArrowRight',
          expected: [['b', 'c']],
        },
        { name: 'Shift+ArrowDown does not select', key: 'ArrowDown', expected: [] },
      ])('$name', async ({ key, expected }) => {
        const handleValueChange = vi.fn();

        render(() => (
          <Listbox.Root
            multiple
            orientation="horizontal"
            defaultValue={[]}
            onValueChange={handleValueChange}
          >
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));

        const list = screen.getByRole('listbox');
        await focus(list);
        fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' });

        await flushMicrotasks();

        const itemB = screen.getByRole('option', { name: 'b' });
        expect(itemB).toHaveFocus();

        fireEvent.keyDown(itemB, { key, shiftKey: true });

        await flushMicrotasks();

        expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual(expected);
      });
    });

    describe('horizontal RTL orientation', () => {
      it('Shift+ArrowLeft extends the selection to the next option in RTL', async () => {
        const handleValueChange = vi.fn();

        render(() => (
          <DirectionProvider direction="rtl">
            <Listbox.Root
              multiple
              orientation="horizontal"
              defaultValue={[]}
              onValueChange={handleValueChange}
            >
              <Listbox.List>
                <Listbox.Item value="a">a</Listbox.Item>
                <Listbox.Item value="b">b</Listbox.Item>
                <Listbox.Item value="c">c</Listbox.Item>
              </Listbox.List>
            </Listbox.Root>
          </DirectionProvider>
        ));

        const list = screen.getByRole('listbox');
        await focus(list);
        // In RTL, ArrowLeft moves forward (next)
        fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowLeft' });

        await flushMicrotasks();

        // Item b is now focused; Shift+ArrowLeft extends the selection to c (next in RTL)
        fireEvent.keyDown(screen.getByRole('option', { name: 'b' }), {
          key: 'ArrowLeft',
          shiftKey: true,
        });

        await flushMicrotasks();

        expect(handleValueChange).toHaveBeenCalledTimes(1);
        expect(handleValueChange.mock.calls[0][0]).toEqual(['b', 'c']);
      });
    });
  });

  describe('disabled', () => {
    it('preserves selected items outside the Shift+Click range in opt-in mode', async () => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <Listbox.Root multiple="opt-in" defaultValue={['a', 'b']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await user.keyboard('{Control>}');
      await user.click(screen.getByRole('option', { name: 'c' }));
      await user.keyboard('{/Control}');
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'b', 'c']);
      await user.keyboard('{Shift>}');
      await user.click(screen.getByRole('option', { name: 'd' }));
      await user.keyboard('{/Shift}');

      expect(handleValueChange).toHaveBeenLastCalledWith(['a', 'b', 'c', 'd'], expect.anything());
    });

    it('moves a single selection off a selected disabled item when another item is clicked', async () => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <Listbox.Root defaultValue="c" onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c" disabled>
              c
            </Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      expect(screen.getByRole('option', { name: 'c' })).toHaveAttribute('aria-selected', 'true');

      await user.click(screen.getByRole('option', { name: 'a' }));

      expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual(['a']);
    });

    it('keeps a selected disabled item selected when Ctrl+A selects all', async () => {
      const handleValueChange = vi.fn();
      render(() => (
        <Listbox.Root multiple defaultValue={['b']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
            <Listbox.Item value="c" disabled>
              c
            </Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await focus(screen.getByRole('option', { name: 'a' }));
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'a', ctrlKey: true });

      expect(handleValueChange.mock.calls[0][0]).toEqual(['a', 'b']);
    });

    it.each([
      { name: 'Enter', key: 'Enter' },
      { name: 'Space', key: ' ' },
      { name: 'click', key: null },
    ])('does not select a focused disabled item on $name', async ({ key }) => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <Listbox.Root onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const itemB = screen.getByRole('option', { name: 'b' });
      await focus(itemB);
      expect(itemB).toHaveAttribute('data-highlighted');

      if (key === null) {
        await user.click(itemB);
      } else {
        fireEvent.keyDown(itemB, { key });
        fireEvent.keyUp(itemB, { key });
      }
      await flushMicrotasks();

      expect(handleValueChange).not.toHaveBeenCalled();
    });

    it('ignores a press on a disabled item, so a range still extends from the earlier press', async () => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a" disabled>
              a
            </Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const option = (name: string) => screen.getByRole('option', { name });
      fireEvent.click(option('c'));
      fireEvent.click(option('a'));
      fireEvent.click(option('d'), { shiftKey: true });

      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['c', 'd']);
    });

    it('ignores disabled items when selecting and shrinking a range', async () => {
      const handleValueChange = vi.fn();

      const { user } = render(() => (
        <Listbox.Root multiple defaultValue={['b']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b" disabled>
              b
            </Listbox.Item>
            <Listbox.Item value="c" disabled>
              c
            </Listbox.Item>
            <Listbox.Item value="d">d</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await user.click(screen.getByRole('option', { name: 'a' }));
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['b', 'a']);
      await user.keyboard('{Shift>}');
      await user.click(screen.getByRole('option', { name: 'd' }));
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['b', 'a', 'd']);
      await user.click(screen.getByRole('option', { name: 'a' }));
      await user.keyboard('{/Shift}');
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['b', 'a']);
    });
  });

  describe('prop: disabled', () => {
    it.each([
      { name: 'stays on an item', start: 1 },
      { name: 'moves between items', start: 0 },
    ])('restores the highlight and tab stop when focus $name while disabled', async ({ start }) => {
      function App(props: { disabled: boolean; value: string }) {
        return (
          <Listbox.Root {...props}>
            <Listbox.List>
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      const { setProps, user } = render(App, { disabled: false, value: 'a' });
      const items = screen.getAllByRole('option');
      const [, b, c] = items;
      await focus(items[start]);
      expect(items[start]).toHaveAttribute('data-highlighted');
      await setProps({ disabled: true });
      expect(items[start]).not.toHaveAttribute('data-highlighted');
      await focus(b);
      expect(b).not.toHaveAttribute('data-highlighted');
      expect(b.tabIndex).toBe(-1);
      await setProps({ disabled: true, value: 'c' });
      await setProps({ disabled: false, value: 'c' });
      expect(b).toHaveFocus();
      expect(b).toHaveAttribute('data-highlighted');
      expect(b.tabIndex).toBe(0);
      await user.keyboard('{ArrowDown}');
      expect(c).toHaveFocus();
    });

    function renderDisabledList(props: Partial<Listbox.Root.Props<string, true>> = {}) {
      return render(() => (
        <Listbox.Root multiple disabled defaultValue={['a']} {...props}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
    }

    it('does not select an item on click', async () => {
      const handleValueChange = vi.fn();
      const { user } = renderDisabledList({ onValueChange: handleValueChange });

      await user.click(screen.getByRole('option', { name: 'b' }));

      expect(handleValueChange).not.toHaveBeenCalled();
    });

    it('marks the list and its items as disabled and takes them out of the tab order', async () => {
      renderDisabledList();

      const list = screen.getByRole('listbox');
      expect(list).toHaveAttribute('data-disabled');
      expect(list).toHaveAttribute('tabindex', '-1');
      const options = screen.getAllByRole('option');
      expect(options.map((option) => option.getAttribute('aria-disabled'))).toEqual([
        'true',
        'true',
        'true',
      ]);
      expect(options.map((option) => option.hasAttribute('data-disabled'))).toEqual([
        true,
        true,
        true,
      ]);
      expect(options.map((option) => option.getAttribute('tabindex'))).toEqual(['-1', '-1', '-1']);
    });

    it.skipIf(isJSDOM)('skips a scrollable disabled list with Shift+Tab and Tab', async () => {
      const { userEvent } = await import('vitest/browser');
      render(() => (
        <div>
          <input />
          <Listbox.Root disabled>
            <Listbox.List style={{ height: '20px', overflow: 'auto' }}>
              <Listbox.Item value="a" style={{ height: '20px' }}>
                a
              </Listbox.Item>
              <Listbox.Item value="b" style={{ height: '20px' }}>
                b
              </Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
          <input />
        </div>
      ));

      const list = screen.getByRole('listbox');
      expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
      const [before, after] = screen.getAllByRole('textbox');
      after.focus();
      expect(after).toHaveFocus();

      await userEvent.tab({ shift: true });
      expect(before).toHaveFocus();
      await userEvent.tab();
      expect(after).toHaveFocus();
    });

    it('keeps focus on the disabled list when focused by script', async () => {
      renderDisabledList();
      const list = screen.getByRole('listbox');
      expect(list).not.toHaveFocus();
      await focus(list);
      expect(list).toHaveFocus();
    });

    it.each([
      { name: 'ArrowDown', init: { key: 'ArrowDown' } },
      { name: 'End', init: { key: 'End' } },
      { name: 'Shift+ArrowDown', init: { key: 'ArrowDown', shiftKey: true } },
      { name: 'a typed character', init: { key: 'c' } },
      { name: 'Ctrl+A', init: { key: 'a', ctrlKey: true } },
      { name: 'Enter', init: { key: 'Enter' } },
      { name: 'Space', init: { key: ' ' } },
    ])('ignores $name', async ({ init }) => {
      const handleValueChange = vi.fn();
      const handleItemHighlighted = vi.fn();
      renderDisabledList({
        onValueChange: handleValueChange,
        onItemHighlighted: handleItemHighlighted,
      });

      // A press can still put focus on an item of a disabled list.
      const itemB = screen.getByRole('option', { name: 'b' });
      await focus(itemB);

      fireEvent.keyDown(itemB, init);
      fireEvent.keyUp(itemB, init);
      await flushMicrotasks();

      expect(itemB).toHaveFocus();
      expect(handleValueChange).not.toHaveBeenCalled();
      expect(handleItemHighlighted).not.toHaveBeenCalled();
    });
  });

  describe('typeahead', () => {
    it('narrows the match as more characters are typed', async () => {
      const { user } = render(() => (
        <Listbox.Root>
          <Listbox.List>
            <Listbox.Item value="apple">Apple</Listbox.Item>
            <Listbox.Item value="cherry">Cherry</Listbox.Item>
            <Listbox.Item value="chocolate">Chocolate</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
      await focus(screen.getByRole('option', { name: 'Apple' }));

      await user.keyboard('c');
      expect(screen.getByRole('option', { name: 'Cherry' })).toHaveFocus();

      await user.keyboard('ho');
      expect(screen.getByRole('option', { name: 'Chocolate' })).toHaveFocus();
    });

    it('matches a selected item by its text without the indicator', async () => {
      const { user } = render(() => (
        <Listbox.Root defaultValue="banana">
          <Listbox.List>
            <Listbox.Item value="apple">Apple</Listbox.Item>
            <Listbox.Item value="banana">
              <Listbox.ItemIndicator>✔️</Listbox.ItemIndicator>
              Banana
            </Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
      await focus(screen.getByRole('option', { name: 'Apple' }));

      await user.keyboard('b');

      expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();
    });

    it('matches the current label prop of an item', async () => {
      function App(props: { label: string }) {
        return (
          <Listbox.Root>
            <Listbox.List>
              <Listbox.Item value="apple">Apple</Listbox.Item>
              <Listbox.Item value="status" label={props.label}>
                Status
              </Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }
      const { user, setProps } = render(App, { label: 'Draft' });
      await setProps({ label: 'Published' });
      await focus(screen.getByRole('option', { name: 'Apple' }));

      await user.keyboard('p');

      expect(screen.getByRole('option', { name: 'Status' })).toHaveFocus();
    });

    it('matches the current text of an item whose content changed', async () => {
      function App(props: { status: string }) {
        return (
          <Listbox.Root>
            <Listbox.List>
              <Listbox.Item value="archived">Archived</Listbox.Item>
              <Listbox.Item value="status">{props.status}</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        );
      }
      const { user, setProps } = render(App, { status: 'Draft' });
      await setProps({ status: 'Published' });
      await focus(screen.getByRole('option', { name: 'Archived' }));

      await user.keyboard('p');

      expect(screen.getByRole('option', { name: 'Published' })).toHaveFocus();
    });

    describe('other key handlers', () => {
      function renderList(props: {
        onListKeyDown?: (event: KeyboardEvent) => void;
        onItemKeyDown?: (event: KeyboardEvent) => void;
      }) {
        return render(() => (
          <Listbox.Root>
            <Listbox.List onKeyDown={props.onListKeyDown}>
              <Listbox.Item value="apple" onKeyDown={props.onItemKeyDown}>
                Apple
              </Listbox.Item>
              <Listbox.Item value="banana">Banana</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
      }

      it('lets a key that matches no item reach handlers on the item, the list and outside', async () => {
        const handleItemKeyDown = vi.fn();
        const handleListKeyDown = vi.fn();
        const handleDocumentKeyDown = vi.fn();
        document.addEventListener('keydown', handleDocumentKeyDown);

        try {
          const { user } = renderList({
            onItemKeyDown: handleItemKeyDown,
            onListKeyDown: handleListKeyDown,
          });
          await focus(screen.getByRole('option', { name: 'Apple' }));
          await user.keyboard('x');

          expect(handleItemKeyDown).toHaveBeenCalledTimes(1);
          expect(handleListKeyDown).toHaveBeenCalledTimes(1);
          expect(handleDocumentKeyDown).toHaveBeenCalledTimes(1);
        } finally {
          document.removeEventListener('keydown', handleDocumentKeyDown);
        }
      });

      it('keeps a key that matches an item from reaching handlers outside the list', async () => {
        const handleDocumentKeyDown = vi.fn();
        document.addEventListener('keydown', handleDocumentKeyDown);

        try {
          const { user } = renderList({});
          await focus(screen.getByRole('option', { name: 'Apple' }));
          await user.keyboard('b');

          expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();
          expect(handleDocumentKeyDown).not.toHaveBeenCalled();
        } finally {
          document.removeEventListener('keydown', handleDocumentKeyDown);
        }
      });

      it.each([
        { name: 'does not match', prevent: true, focused: 'Apple' },
        { name: 'matches', prevent: false, focused: 'Banana' },
      ])(
        '$name an item when an item handler calls preventBaseUIHandler: $prevent',
        async ({ prevent, focused }) => {
          const { user } = renderList({
            onItemKeyDown(event) {
              if (prevent) {
                (event as BaseUIEvent<KeyboardEvent>).preventBaseUIHandler();
              }
            },
          });
          await focus(screen.getByRole('option', { name: 'Apple' }));
          await user.keyboard('b');

          expect(screen.getByRole('option', { name: focused })).toHaveFocus();
        },
      );

      // A list handler that prevents skips the list's whole key handler (mergeProps), so this
      // fails if the list merges its own handler before the user's. The item handler test above
      // is the one that reaches the `prevented` check before typeahead.
      it.each([
        { name: 'does not match', prevent: true, focused: 'Apple' },
        { name: 'matches', prevent: false, focused: 'Banana' },
      ])(
        '$name an item when a list handler calls preventBaseUIHandler: $prevent',
        async ({ prevent, focused }) => {
          const { user } = renderList({
            onListKeyDown(event) {
              if (prevent) {
                (event as BaseUIEvent<KeyboardEvent>).preventBaseUIHandler();
              }
            },
          });
          await focus(screen.getByRole('option', { name: 'Apple' }));
          await user.keyboard('b');

          expect(screen.getByRole('option', { name: focused })).toHaveFocus();
        },
      );
    });

    describe('typing session', () => {
      beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
      });

      afterEach(async () => {
        await vi.runOnlyPendingTimersAsync();
        vi.useRealTimers();
      });

      function renderFruits(rootProps: Listbox.Root.Props<string> = {}) {
        return render(() => (
          <Listbox.Root {...rootProps}>
            <Listbox.List>
              <Listbox.Item value="apple">Apple</Listbox.Item>
              <Listbox.Item value="banana">Banana</Listbox.Item>
              <Listbox.Item value="cherry">Cherry</Listbox.Item>
              <Listbox.Item value="bacon">Bacon</Listbox.Item>
              <Listbox.Item value="banana split">Banana split</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
      }

      async function type(key: string) {
        fireEvent.keyDown(document.activeElement as HTMLElement, { key });
        await flushMicrotasks();
      }

      it('keeps the first match while it matches the whole search', async () => {
        renderFruits();
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();

        await type('a');
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();
      });

      it('starts a new search from the focused item after a pause', async () => {
        renderFruits();
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();

        // Without the pause, "ba" would keep Banana.
        vi.advanceTimersByTime(500);
        await type('a');
        expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
      });

      it('selects with Space and starts a new search once the search has ended', async () => {
        const handleValueChange = vi.fn();
        renderFruits({ onValueChange: handleValueChange });
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();

        vi.advanceTimersByTime(500);
        await type(' ');
        fireEvent.keyUp(document.activeElement as HTMLElement, { key: ' ' });
        expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual(['banana']);

        await type('c');
        expect(screen.getByRole('option', { name: 'Cherry' })).toHaveFocus();
      });

      it('cycles through matches when the same letter is typed again', async () => {
        renderFruits();
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        await type('b');
        expect(screen.getByRole('option', { name: 'Bacon' })).toHaveFocus();
      });

      it('continues a multi-word search without selecting the focused item on Space', async () => {
        const handleValueChange = vi.fn();
        const handleClick = vi.fn();
        render(() => (
          <Listbox.Root defaultValue="chicago" onValueChange={handleValueChange}>
            <Listbox.List>
              <Listbox.Item value="chicago">Chicago</Listbox.Item>
              <Listbox.Item value="new-york" onClick={handleClick}>
                New York
              </Listbox.Item>
              <Listbox.Item value="new-jersey">New Jersey</Listbox.Item>
              <Listbox.Item value="japan">Japan</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
        const chicago = screen.getByRole('option', { name: 'Chicago' });
        await focus(chicago);
        expect(chicago).toHaveAttribute('aria-selected', 'true');

        await type('n');
        await type('e');
        await type('w');
        const newYork = screen.getByRole('option', { name: 'New York' });
        expect(newYork).toHaveFocus();
        await type(' ');
        fireEvent.keyUp(newYork, { key: ' ' });
        await type('j');

        expect(screen.getByRole('option', { name: 'New Jersey' })).toHaveFocus();
        expect(chicago).toHaveAttribute('aria-selected', 'true');
        expect(handleClick).not.toHaveBeenCalled();
        expect(handleValueChange).not.toHaveBeenCalled();
      });

      it('moves focus on Space when only a longer label matches the search', async () => {
        const handleValueChange = vi.fn();
        renderFruits({ onValueChange: handleValueChange });
        await focus(screen.getByRole('option', { name: 'Apple' }));

        for (const key of 'banana') {
          // eslint-disable-next-line no-await-in-loop
          await type(key);
        }
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();
        await type(' ');
        fireEvent.keyUp(document.activeElement as HTMLElement, { key: ' ' });

        expect(screen.getByRole('option', { name: 'Banana split' })).toHaveFocus();
        expect(handleValueChange).not.toHaveBeenCalled();
      });

      it('cycles through matches even when another label starts with a different doubled letter', async () => {
        render(() => (
          <Listbox.Root>
            <Listbox.List>
              <Listbox.Item value="aaron">Aaron</Listbox.Item>
              <Listbox.Item value="bob">Bob</Listbox.Item>
              <Listbox.Item value="bill">Bill</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
        await focus(screen.getByRole('option', { name: 'Aaron' }));
        await type('b');
        expect(screen.getByRole('option', { name: 'Bob' })).toHaveFocus();
        await type('b');
        expect(screen.getByRole('option', { name: 'Bill' })).toHaveFocus();
      });

      it.each([
        { name: 'propagates', allow: true, calls: 1 },
        { name: 'stops', allow: false, calls: 0 },
      ])(
        '$name a matching key in opt-in mode when allowPropagation is called: $allow',
        async ({ allow, calls }) => {
          const onKeyDown = vi.fn();
          render(() => (
            <div onKeyDown={onKeyDown}>
              <Listbox.Root
                multiple="opt-in"
                activateOnFocus
                onValueChange={(_, details) => {
                  if (allow) {
                    details.allowPropagation();
                  }
                }}
              >
                <Listbox.List>
                  <Listbox.Item value="a">Apple</Listbox.Item>
                  <Listbox.Item value="b">Banana</Listbox.Item>
                </Listbox.List>
              </Listbox.Root>
            </div>
          ));
          await focus(screen.getByRole('option', { name: 'Apple' }));
          await type('b');
          expect(screen.getByRole('option', { name: 'Banana' })).toHaveAttribute('data-selected');
          expect(onKeyDown).toHaveBeenCalledTimes(calls);
        },
      );

      it('starts a new search after Enter pressed the match', async () => {
        const handleValueChange = vi.fn();
        renderFruits({ onValueChange: handleValueChange });
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        const banana = screen.getByRole('option', { name: 'Banana' });
        expect(banana).toHaveFocus();

        await type('Enter');
        fireEvent.keyUp(banana, { key: 'Enter' });
        expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual(['banana']);

        // Without the press, "ba" would keep Banana.
        await type('a');
        expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
      });

      it.each([
        { name: 'onKeyDown prop', useRender: false },
        { name: 'render prop onKeyDown', useRender: true },
      ])(
        'starts a new search after an item handler prevents a key when the list has $name',
        async ({ useRender }) => {
          const handleListKeyDown = vi.fn();
          render(() => (
            <Listbox.Root>
              <Listbox.List
                onKeyDown={useRender ? undefined : handleListKeyDown}
                render={
                  useRender
                    ? (props) => <div {...mergeProps(props, { onKeyDown: handleListKeyDown })} />
                    : undefined
                }
              >
                <Listbox.Item value="apple">Apple</Listbox.Item>
                <Listbox.Item
                  value="banana"
                  onKeyDown={(event: KeyboardEvent) => {
                    if (event.key === 'x') {
                      (event as BaseUIEvent<KeyboardEvent>).preventBaseUIHandler();
                    }
                  }}
                >
                  Banana
                </Listbox.Item>
              </Listbox.List>
            </Listbox.Root>
          ));
          await focus(screen.getByRole('option', { name: 'Apple' }));

          await type('b');
          const banana = screen.getByRole('option', { name: 'Banana' });
          expect(banana).toHaveFocus();

          await type('x');
          expect(handleListKeyDown).toHaveBeenCalled();

          // Without ending the session on "x", "ba" would keep Banana.
          await type('a');
          expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
        },
      );

      it.each([
        {
          name: 'Ctrl+A',
          keyEvent: { key: 'a', ctrlKey: true },
          disabledApple: false,
        },
        {
          name: 'ArrowUp at the first item',
          keyEvent: { key: 'ArrowUp' },
          disabledApple: false,
        },
        {
          name: 'Home at the first item',
          keyEvent: { key: 'Home' },
          disabledApple: false,
        },
        {
          name: 'Escape',
          keyEvent: { key: 'Escape' },
          disabledApple: false,
        },
        {
          name: 'Enter on a disabled item',
          keyEvent: { key: 'Enter' },
          disabledApple: true,
        },
      ])(
        'starts a new search after $name keeps focus on the match',
        async ({ keyEvent, disabledApple }) => {
          render(() => (
            <Listbox.Root multiple>
              <Listbox.List>
                <Listbox.Item value="apple" disabled={disabledApple}>
                  Apple
                </Listbox.Item>
                <Listbox.Item value="banana">Banana</Listbox.Item>
                <Listbox.Item value="cherry">Cherry</Listbox.Item>
              </Listbox.List>
            </Listbox.Root>
          ));
          const apple = screen.getByRole('option', { name: 'Apple' });
          const banana = screen.getByRole('option', { name: 'Banana' });
          await focus(banana);

          await type('a');
          expect(apple).toHaveFocus();

          fireEvent.keyDown(apple, keyEvent);
          await flushMicrotasks();
          expect(apple).toHaveFocus();

          // Without ending the session, "ab" would fail to match Banana.
          await type('b');
          expect(banana).toHaveFocus();
        },
      );

      it('keeps the typing session across Shift when typing an uppercase letter', async () => {
        renderFruits();
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        const banana = screen.getByRole('option', { name: 'Banana' });
        expect(banana).toHaveFocus();

        fireEvent.keyDown(banana, { key: 'Shift', shiftKey: true });
        fireEvent.keyDown(banana, { key: 'A', shiftKey: true });
        await flushMicrotasks();

        // "bA" continues matching Banana instead of jumping to Apple.
        expect(banana).toHaveFocus();
      });

      it.each([
        {
          name: 'Enter',
          press: (item: HTMLElement) => {
            fireEvent.keyDown(item, { key: 'Enter' });
            fireEvent.keyUp(item, { key: 'Enter' });
          },
        },
        {
          name: 'Ctrl+Space',
          press: (item: HTMLElement) => {
            fireEvent.keyDown(item, { key: ' ', ctrlKey: true });
            fireEvent.keyUp(item, { key: ' ', ctrlKey: true });
          },
        },
        {
          name: 'a click',
          press: (item: HTMLElement) => {
            fireEvent.click(item, { detail: 1 });
          },
        },
      ])('toggles the match with Space after $name pressed it', async ({ press }) => {
        const handleValueChange = vi.fn();
        render(() => (
          <Listbox.Root multiple onValueChange={handleValueChange}>
            <Listbox.List>
              <Listbox.Item value="apple">Apple</Listbox.Item>
              <Listbox.Item value="banana">Banana</Listbox.Item>
              <Listbox.Item value="cherry">Cherry</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        const banana = screen.getByRole('option', { name: 'Banana' });
        expect(banana).toHaveFocus();

        press(banana);
        await flushMicrotasks();
        expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['banana']]);

        await type(' ');
        fireEvent.keyUp(banana, { key: ' ' });

        expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['banana'], []]);
      });

      it.each([
        { name: 'an arrow key', moveFocus: async () => type('ArrowDown') },
        {
          name: 'another way',
          moveFocus: async () => focus(screen.getByRole('option', { name: 'Cherry' })),
        },
      ])('selects with Space once $name moved focus off the match', async ({ moveFocus }) => {
        const handleValueChange = vi.fn();
        render(() => (
          <Listbox.Root multiple onValueChange={handleValueChange}>
            <Listbox.List>
              <Listbox.Item value="apple">Apple</Listbox.Item>
              <Listbox.Item value="banana">Banana</Listbox.Item>
              <Listbox.Item value="cherry">Cherry</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();

        await moveFocus();
        const cherry = screen.getByRole('option', { name: 'Cherry' });
        expect(cherry).toHaveFocus();

        await type(' ');
        fireEvent.keyUp(cherry, { key: ' ' });

        expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['cherry']]);
      });

      it('selects with Space after focus left the match and came back', async () => {
        const handleValueChange = vi.fn();
        renderFruits({ onValueChange: handleValueChange });
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        const banana = screen.getByRole('option', { name: 'Banana' });
        expect(banana).toHaveFocus();

        await focus(screen.getByRole('option', { name: 'Cherry' }));
        await focus(banana);
        await type(' ');
        fireEvent.keyUp(banana, { key: ' ' });

        expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual(['banana']);
      });

      it('starts a new search after an arrow key moved focus off the match', async () => {
        renderFruits();
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();

        await type('ArrowDown');
        expect(screen.getByRole('option', { name: 'Cherry' })).toHaveFocus();

        // Continuing the search as "ba" would go back to Banana.
        await type('a');
        expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
      });

      it('starts a new search after focus leaves the list', async () => {
        render(() => (
          <div>
            <button>Outside</button>
            <Listbox.Root>
              <Listbox.List>
                <Listbox.Item value="apple">Apple</Listbox.Item>
                <Listbox.Item value="banana">Banana</Listbox.Item>
                <Listbox.Item value="cherry">Cherry</Listbox.Item>
              </Listbox.List>
            </Listbox.Root>
          </div>
        ));
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('b');
        expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();

        await focus(screen.getByRole('button', { name: 'Outside' }));
        await focus(screen.getByRole('option', { name: 'Banana' }));
        // Without the clock moving, this would continue the search as "bc" and match nothing.
        await type('c');

        expect(screen.getByRole('option', { name: 'Cherry' })).toHaveFocus();
      });

      it.each([
        {
          name: 'Shift+Space selects a range with multiple selection',
          multiple: true as const,
          modifier: { shiftKey: true },
          expected: ['apple', 'banana', 'cherry'],
        },
        {
          name: 'Ctrl+Space toggles the focused item in opt-in mode',
          multiple: 'opt-in' as const,
          modifier: { ctrlKey: true },
          expected: ['apple', 'cherry'],
        },
      ])('$name while a search is in progress', async ({ multiple, modifier, expected }) => {
        const handleValueChange = vi.fn();
        render(() => (
          <Listbox.Root
            multiple={multiple}
            defaultValue={['apple']}
            onValueChange={handleValueChange}
          >
            <Listbox.List>
              <Listbox.Item value="apple">Apple</Listbox.Item>
              <Listbox.Item value="banana">Banana</Listbox.Item>
              <Listbox.Item value="cherry">Cherry</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
        await focus(screen.getByRole('option', { name: 'Apple' }));

        await type('c');
        expect(screen.getByRole('option', { name: 'Cherry' })).toHaveFocus();
        expect(handleValueChange).not.toHaveBeenCalled();

        const cherry = screen.getByRole('option', { name: 'Cherry' });
        fireEvent.keyDown(cherry, { key: ' ', ...modifier });
        fireEvent.keyUp(cherry, { key: ' ', ...modifier });
        await flushMicrotasks();

        expect(handleValueChange).toHaveBeenCalledTimes(1);
        expect(handleValueChange.mock.calls[0][0]).toEqual(expected);
      });
    });
  });

  describe('an item with a null value', () => {
    function NoneList(props: Listbox.Root.Props<string | null>) {
      return (
        <Listbox.Root {...props}>
          <Listbox.List>
            <Listbox.Item value={null}>None</Listbox.Item>
            <Listbox.Item value="a">a</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    it.each([
      {
        name: 'not selected while the value is another item',
        props: { defaultValue: 'a' },
        expected: 'false',
      },
      { name: 'selected while the value is null', props: { value: null }, expected: 'true' },
    ])('is $name', async ({ props, expected }) => {
      render(() => <NoneList {...props} />);
      expect(screen.getByRole('option', { name: 'None' })).toHaveAttribute(
        'aria-selected',
        expected,
      );
    });

    it('becomes selected when pressed', async () => {
      const handleValueChange = vi.fn();
      const { user } = render(() => (
        <NoneList defaultValue="a" onValueChange={handleValueChange} />
      ));

      await user.click(screen.getByRole('option', { name: 'None' }));

      expect(handleValueChange.mock.calls[0][0]).toBe(null);
      expect(screen.getByRole('option', { name: 'None' })).toHaveAttribute('aria-selected', 'true');
    });
  });

  describe('selected values that no item has', () => {
    function FilteredList(props: Partial<Listbox.Root.Props<string, true>>) {
      const items = ['c', 'd', 'e'];
      return (
        <Listbox.Root multiple defaultValue={['a']} {...props}>
          <Listbox.List>
            <For each={items}>{(item) => <Listbox.Item value={item}>{item}</Listbox.Item>}</For>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    it('drops them when Ctrl+A selects every item', async () => {
      const handleValueChange = vi.fn();
      render(() => <FilteredList onValueChange={handleValueChange} />);

      await focus(screen.getByRole('option', { name: 'c' }));
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'a', ctrlKey: true });

      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['c', 'd', 'e']);
    });

    it('keeps them when Shift+Click selects and shrinks a range', async () => {
      const handleValueChange = vi.fn();
      const { user } = render(() => <FilteredList onValueChange={handleValueChange} />);

      await user.click(screen.getByRole('option', { name: 'c' }));
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'c']);
      await user.keyboard('{Shift>}');
      await user.click(screen.getByRole('option', { name: 'd' }));
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'c', 'd']);
      await user.click(screen.getByRole('option', { name: 'c' }));
      await user.keyboard('{/Shift}');
      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'c']);
    });

    it('keeps them when Ctrl+Shift+End adds a range to the selection', async () => {
      const handleValueChange = vi.fn();
      render(() => <FilteredList onValueChange={handleValueChange} />);

      await focus(screen.getByRole('option', { name: 'd' }));
      fireEvent.keyDown(document.activeElement as HTMLElement, {
        key: 'End',
        ctrlKey: true,
        shiftKey: true,
      });

      expect(handleValueChange.mock.lastCall?.[0]).toEqual(['a', 'd', 'e']);
    });
  });

  describe.skipIf(isJSDOM)('scroll position', () => {
    it('scrolls by one item when an arrow key moves past the visible items', async () => {
      const names = Array.from({ length: 40 }, (_, index) => `item ${index}`);
      const { user } = render(() => (
        <Listbox.Root defaultValue="item 0">
          <Listbox.List style={{ height: '100px', overflow: 'auto' }}>
            <For each={names}>
              {(name) => (
                <Listbox.Item value={name} style={{ height: '20px' }}>
                  {name}
                </Listbox.Item>
              )}
            </For>
          </Listbox.List>
        </Listbox.Root>
      ));

      const list = screen.getByRole('listbox');
      await focus(screen.getByRole('option', { name: 'item 0' }));

      // The first five items fit, so the list stays where it is until the sixth.
      await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
      expect(screen.getByRole('option', { name: 'item 4' })).toHaveFocus();
      expect(list.scrollTop).toBe(0);

      await user.keyboard('{ArrowDown}');
      expect(screen.getByRole('option', { name: 'item 5' })).toHaveFocus();
      expect(list.scrollTop).toBe(20);

      await user.keyboard('{ArrowDown}');
      expect(list.scrollTop).toBe(40);
    });
  });

  describe('range selection when the items change', () => {
    function ChangingList(props: {
      names: string[];
      disabled?: string;
      defaultValue?: string[];
      multiple: true | 'opt-in';
    }) {
      return (
        <Listbox.Root multiple={props.multiple} defaultValue={props.defaultValue}>
          <Listbox.List>
            <For each={props.names}>
              {(name) => (
                <Listbox.Item value={name} disabled={props.disabled === name}>
                  {name}
                </Listbox.Item>
              )}
            </For>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    const option = (name: string) => screen.getByRole('option', { name });
    const selected = () =>
      screen.getAllByRole('option', { selected: true }).map((item) => item.textContent);

    it.each(multipleModes)(
      'keeps a selection revealed between the endpoints when shrinking a filtered range in $name mode',
      async ({ multiple }) => {
        const { setProps, user } = render(ChangingList, {
          names: ['a', 'b', 'c'],
          multiple,
          defaultValue: ['b'],
        });
        expect(selected()).toEqual(['b']);
        await setProps({ names: ['a', 'c'] });

        if (multiple === 'opt-in') {
          await user.keyboard('{Control>}');
        }
        await user.click(option('a'));
        if (multiple === 'opt-in') {
          await user.keyboard('{/Control}');
        }
        await user.keyboard('{Shift>}');
        await user.click(option('c'));
        expect(selected()).toEqual(['a', 'c']);
        await setProps({ names: ['a', 'b', 'c'] });
        expect(selected()).toEqual(['a', 'b', 'c']);

        await user.click(option('a'));
        await user.keyboard('{/Shift}');
        expect(selected()).toEqual(['a', 'b']);
      },
    );

    // Skipped: Solid's reconciler swaps [c, d] -> [d, c] by moving both nodes (React moves only
    // `c`), and moving the focused `d` node blurs it, so the reorder itself loses focus.
    it.skip('shrinks a Shift+click range with Shift+Arrow after its members move', async () => {
      const { setProps, user } = render(ChangingList, {
        names: ['a', 'b', 'c', 'd'],
        multiple: true,
      });
      await user.click(option('a'));
      await user.keyboard('{Shift>}');
      await user.click(option('d'));
      expect(selected()).toEqual(['a', 'b', 'c', 'd']);

      // The old range included c, even though it has moved past the endpoint.
      await setProps({ names: ['a', 'b', 'd', 'c'] });
      expect(option('d')).toHaveFocus();
      await user.keyboard('{ArrowUp}{/Shift}');
      expect(option('b')).toHaveFocus();
      expect(selected()).toEqual(['a', 'b']);
    });

    it('keeps range members that became disabled or filtered out before shrinking', async () => {
      const { setProps, user } = render(ChangingList, {
        names: ['a', 'b', 'c', 'd'],
        multiple: true,
      });
      await user.click(option('a'));
      await user.keyboard('{Shift>}');
      await user.click(option('d'));
      expect(selected()).toEqual(['a', 'b', 'c', 'd']);

      await setProps({ names: ['a', 'c', 'd'], disabled: 'c' });
      await user.click(option('a'));
      await user.keyboard('{/Shift}');
      expect(selected()).toEqual(['a', 'c']);
      await setProps({ names: ['a', 'b', 'c', 'd'] });
      expect(selected()).toEqual(['a', 'b', 'c']);
    });

    it('extends a Shift+press range from the pressed item after earlier items are removed', async () => {
      const { setProps, user } = render(ChangingList, {
        names: ['a', 'b', 'c', 'd', 'e', 'f'],
        multiple: true,
        defaultValue: ['f'],
      });
      await user.click(option('c'));
      await setProps({ names: ['c', 'd', 'e', 'f'] });
      expect(selected()).toEqual(['c', 'f']);
      await user.keyboard('{Shift>}');
      await user.click(option('e'));
      await user.keyboard('{/Shift}');

      expect(selected()).toEqual(['c', 'd', 'e', 'f']);
    });
  });

  it('keeps focus on the focused item when another item is removed', async () => {
    function App(props: { names: string[] }) {
      return (
        <Listbox.Root>
          <Listbox.List>
            <For each={props.names}>
              {(name) => <Listbox.Item value={name}>{name}</Listbox.Item>}
            </For>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    const { setProps } = render(App, { names: ['a', 'b', 'c', 'd', 'e'] });
    // Neither the default tab stop nor the item that takes the removed item's position, which
    // are where focus would go if the list took it.
    const itemD = screen.getByRole('option', { name: 'd' });
    await focus(itemD);
    expect(itemD).toHaveFocus();

    await setProps({ names: ['a', 'c', 'd', 'e'] });

    expect(itemD).toHaveFocus();
    expect(itemD).toHaveAttribute('data-highlighted');
    expect(itemD).toHaveAttribute('tabindex', '0');

    // A press between items focuses the list, which passes focus on unless it's holding it for a
    // removed item.
    await focus(screen.getByRole('listbox'));

    expect(itemD).toHaveFocus();
  });

  describe('focus when the items change', () => {
    it.each([
      {
        name: 'the item that took its position, with the selected item before it',
        selected: 'a',
        removed: 'b',
        expected: 'c',
        previous: 'a',
      },
      {
        name: 'the item that took its position, with the selected item right after it',
        selected: 'c',
        removed: 'b',
        expected: 'c',
        previous: 'a',
      },
      {
        name: 'the item that took its position, with the selected item further after it',
        selected: 'e',
        removed: 'b',
        expected: 'c',
        previous: 'a',
      },
      {
        name: 'the last item when the focused item was the last one',
        selected: undefined,
        removed: 'e',
        expected: 'd',
        previous: 'c',
      },
    ])('moves focus to $name', async ({ selected, removed, expected, previous }) => {
      function App(props: { names: string[] }) {
        return (
          <Listbox.Root defaultValue={selected}>
            <Listbox.List>
              <For each={props.names}>
                {(name) => <Listbox.Item value={name}>{name}</Listbox.Item>}
              </For>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      const names = ['a', 'b', 'c', 'd', 'e'];
      const { setProps, user } = render(App, { names });
      await focus(screen.getByRole('option', { name: removed }));
      expect(screen.getByRole('option', { name: removed })).toHaveFocus();

      await setProps({ names: names.filter((name) => name !== removed) });

      const nextItem = screen.getByRole('option', { name: expected });
      expect(nextItem).toHaveFocus();
      expect(
        screen.getAllByRole('option').filter((option) => option.getAttribute('tabindex') === '0'),
      ).toEqual([nextItem]);

      await user.keyboard('{ArrowUp}');

      expect(screen.getByRole('option', { name: previous })).toHaveFocus();
    });

    // Solid: `<For>` over the keys stands in for React's `key`, so a changed `keyPrefix`
    // remounts every item.
    function NamedList(props: { names: string[]; keyPrefix?: string; disabled?: boolean }) {
      const keyPrefix = () => props.keyPrefix ?? '';
      return (
        <Listbox.Root disabled={props.disabled}>
          <Listbox.List>
            <For each={props.names.map((name) => keyPrefix() + name)}>
              {(key) => {
                // The prefix the item was created with.
                const name = key.slice(untrack(keyPrefix).length);
                return <Listbox.Item value={name}>{name}</Listbox.Item>;
              }}
            </For>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    it.skipIf(isJSDOM).each([
      { name: 'an earlier item is removed', next: ['b', 'c', 'd'], focused: 'b', down: 'c' },
      { name: 'the focused item is removed', next: ['a', 'c', 'd'], focused: 'c', down: 'd' },
      {
        name: 'the items remount',
        next: ['a', 'b', 'c', 'd'],
        keyPrefix: 'new-',
        focused: 'b',
        down: 'c',
      },
    ])(
      'keeps focus, highlight and keyboard navigation in sync in a closed shadow root when $name',
      async ({ next, keyPrefix, focused, down }) => {
        const { userEvent } = await import('vitest/browser');
        const host = document.body.appendChild(document.createElement('div'));
        const root = host.attachShadow({ mode: 'closed' });
        const container = root.appendChild(document.createElement('div'));
        onTestFinished(() => host.remove());
        const [props, setProps] = signal<{ names: string[]; keyPrefix?: string }>({
          names: ['a', 'b', 'c', 'd'],
        });
        baseRender(() => <NamedList names={props().names} keyPrefix={props().keyPrefix} />, {
          container: container as HTMLElement,
        });
        const option = (name: string) => within(container).getByRole('option', { name });
        const itemB = option('b');
        await focus(itemB);
        expect(root.activeElement).toBe(itemB);

        setProps({ names: next, keyPrefix });
        await flushMicrotasks();

        const current = option(focused);
        expect(root.activeElement).toBe(current);
        expect(current).toHaveAttribute('data-highlighted');
        expect(current.tabIndex).toBe(0);

        // Native keyboard input reaches the focused option inside the closed root.
        await userEvent.keyboard('{ArrowDown}');
        await flushMicrotasks();
        expect(root.activeElement).toBe(option(down));
      },
    );

    it('keeps the highlight and tab stop on a focused slotted item when an earlier item is removed', async () => {
      const host = document.body.appendChild(document.createElement('div'));
      const root = host.attachShadow({ mode: 'open' });
      const container = root.appendChild(document.createElement('div'));
      onTestFinished(() => host.remove());

      const [names, setNames] = signal(['a', 'b', 'c', 'd']);
      function SlottedList() {
        return (
          <Listbox.Root>
            <Listbox.List>
              <slot />
              <Portal mount={host}>
                <For each={names()}>
                  {(name) => <Listbox.Item value={name}>{name}</Listbox.Item>}
                </For>
              </Portal>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      const user = setupUser();
      baseRender(() => <SlottedList />, { container: container as HTMLElement });
      const [, itemB, itemC] = within(host).getAllByRole('option');
      await focus(itemB);
      expect(itemB).toHaveFocus();
      expect(root.activeElement).toBeNull();
      expect(itemB).toHaveAttribute('data-highlighted');

      setNames(['b', 'c', 'd']);
      await flushMicrotasks();

      expect(itemB).toHaveFocus();
      expect(itemB).toHaveAttribute('data-highlighted');
      expect(itemB.tabIndex).toBe(0);

      await user.keyboard('{ArrowDown}');
      expect(itemC).toHaveFocus();
    });

    it('keeps focus on the list when the focused item is removed while disabled', async () => {
      const { setProps } = render(NamedList, { names: ['a', 'b'], disabled: true });
      const itemA = screen.getByRole('option', { name: 'a' });
      await focus(itemA);
      expect(itemA).toHaveFocus();

      await setProps({ names: ['b'] });

      expect(screen.getByRole('listbox')).toHaveFocus();
    });

    it('moves focus to the tab stop when the window does not have focus', async () => {
      const { setProps } = render(NamedList, { names: ['a', 'b', 'c'] });
      const itemB = screen.getByRole('option', { name: 'b' });
      await focus(itemB);
      // The document keeps its focused element while the window doesn't have focus.
      // Solid: React's `onBlur`/`onFocus` listen to `focusout`/`focusin`, which the list's
      // handlers use here, so those are dispatched along with `blur`/`focus`.
      fireEvent.blur(itemB);
      fireEvent.focusOut(itemB);
      await flushMicrotasks();
      expect(itemB).toHaveFocus();

      await setProps({ names: ['a', 'c'] });
      // The window gets focus back, which the document's focused element receives.
      fireEvent.focus(document.activeElement as HTMLElement);
      fireEvent.focusIn(document.activeElement as HTMLElement);
      await flushMicrotasks();

      const itemA = screen.getByRole('option', { name: 'a' });
      expect(itemA).toHaveFocus();
      expect(itemA).toHaveAttribute('data-highlighted');
    });

    it.each([
      { name: 'at the same position', next: ['a', 'b', 'c'], index: 1 },
      { name: 'at another position', next: ['b', 'a', 'c'], index: 0 },
    ])('returns focus to the item when it renders again $name', async ({ next, index }) => {
      const { setProps, user } = render<Parameters<typeof NamedList>[0]>(NamedList, {
        names: ['a', 'b', 'c'],
      });
      const itemB = screen.getByRole('option', { name: 'b' });
      await focus(itemB);
      expect(itemB).toHaveFocus();

      // Another key makes React replace every item's element.
      await setProps({ names: next, keyPrefix: 'next-' });

      const nextItemB = screen.getByRole('option', { name: 'b' });
      expect(nextItemB).not.toBe(itemB);
      expect(nextItemB).toHaveFocus();
      expect(nextItemB).toHaveAttribute('tabindex', '0');

      await user.keyboard('{ArrowDown}');
      expect(screen.getAllByRole('option')[index + 1]).toHaveFocus();
    });
  });
});
