// Port of packages/react/src/internals/composite/root/CompositeRoot.test.tsx
// Solid:
// - `render(() => ...)`; `setProps`/`rerender` become signals; `act(() => el.focus())` is
//   `focus(el)`; `flushMicrotasks` also flushes Solid.
// - `render={<el />}` becomes the render function form; `ReactDOM.createPortal` is `<Portal>`.
// - React's `autoFocus` focuses an element during commit. Solid has no counterpart (the DOM
//   attribute only applies on page load), so the `autoFocus` cases focus the element from a ref
//   once it is connected (`autoFocusRef`).
// - `{ strict: false }` render options are dropped (no StrictMode).
// Dropped:
// - 'nested Composite items (strict: true)': React StrictMode double-invocation.
import { expect, vi, describe, it } from 'vitest';
import { createMemo, createSignal, For, omit, onSettled, Show } from 'solid-js';
import { Portal } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor, isJSDOM } from 'test-utils';
import { DirectionProvider } from '../../../direction-provider';
import { CompositeItem } from '../item/CompositeItem';
import type { CompositeMetadata } from '../list/CompositeList';
import { useCompositeListItem } from '../list/useCompositeListItem';
import { CompositeRoot } from './CompositeRoot';
import { gridNavigation } from './gridNavigation';

async function flushMicrotasks() {
  await Promise.resolve();
  flush();
  await Promise.resolve();
  flush();
}

function act(fn: () => void) {
  fn();
  flush();
}

// Solid: stands in for React's `autoFocus` (see the header).
function autoFocusRef(element: HTMLElement) {
  queueMicrotask(() => element.focus());
}

// Solid: delegated events walk `composedPath()` to find handlers, so a stubbed path continues
// from the host up to the window, as a real shadow-DOM path does (upstream stubs `[input, host]`,
// which React never walks).
function pathFrom(node: Node): EventTarget[] {
  const path: EventTarget[] = [];
  for (let current: Node | null = node; current; current = current.parentNode) {
    path.push(current);
  }
  path.push(window);
  return path;
}

const threeColsGrid = gridNavigation({ cols: 3 });

describe('Composite', () => {
  const user = userEvent.setup();
  const gridItems = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  function IndexedItem(props: {
    index: number;
    active?: boolean;
    disabled?: boolean;
    testId: string;
  }) {
    const { ref } = useCompositeListItem({
      get index() {
        return props.index;
      },
    });
    return (
      <div
        ref={ref}
        data-testid={props.testId}
        data-composite-item-active={props.active ? '' : undefined}
        aria-disabled={props.disabled ? 'true' : undefined}
      />
    );
  }

  function TestGridItems() {
    return (
      <For each={gridItems}>
        {(i) => <CompositeItem data-testid={i}>{i}</CompositeItem>}
      </For>
    );
  }

  describe('list', () => {
    it('does not add aria-orientation when orientation is set', async () => {
      const { container } = render(() => (
        <CompositeRoot orientation="horizontal">
          <CompositeItem>1</CompositeItem>
          <CompositeItem>2</CompositeItem>
        </CompositeRoot>
      ));

      expect(container.firstElementChild as HTMLElement).not.toHaveAttribute('aria-orientation');
    });

    it('controlled mode', async () => {
      function App() {
        const [highlightedIndex, setHighlightedIndex] = createSignal(0, { ownedWrite: true });
        return (
          <CompositeRoot
            highlightedIndex={highlightedIndex()}
            onHighlightedIndexChange={setHighlightedIndex}
          >
            <CompositeItem data-testid="1">1</CompositeItem>
            <CompositeItem data-testid="2">2</CompositeItem>
            <CompositeItem data-testid="3">3</CompositeItem>
          </CompositeRoot>
        );
      }

      render(() => <App />);

      const item1 = screen.getByTestId('1');
      const item2 = screen.getByTestId('2');
      const item3 = screen.getByTestId('3');

      act(() => item1.focus());

      expect(item1).toHaveAttribute('tabindex', '0');

      fireEvent.keyDown(item1, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(item2).toHaveAttribute('tabindex', '0');
      expect(item2).toHaveFocus();

      fireEvent.keyDown(item2, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(item3).toHaveAttribute('tabindex', '0');
      expect(item3).toHaveFocus();

      fireEvent.keyDown(item3, { key: 'ArrowUp' });
      await flushMicrotasks();

      expect(item2).toHaveAttribute('tabindex', '0');
      expect(item2).toHaveFocus();

      fireEvent.keyDown(item2, { key: 'ArrowUp' });
      await flushMicrotasks();

      expect(item1).toHaveAttribute('tabindex', '0');
      expect(item1).toHaveFocus();
    });

    it('uncontrolled mode', async () => {
      render(() => (
        <CompositeRoot>
          <CompositeItem data-testid="1">1</CompositeItem>
          <CompositeItem data-testid="2">2</CompositeItem>
          <CompositeItem data-testid="3">3</CompositeItem>
        </CompositeRoot>
      ));

      const item1 = screen.getByTestId('1');
      const item2 = screen.getByTestId('2');
      const item3 = screen.getByTestId('3');

      act(() => item1.focus());

      fireEvent.keyDown(item1, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(item2).toHaveAttribute('tabindex', '0');
      expect(item2).toHaveFocus();

      fireEvent.keyDown(item2, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(item3).toHaveAttribute('tabindex', '0');
      expect(item3).toHaveFocus();

      fireEvent.keyDown(item3, { key: 'ArrowUp' });
      await flushMicrotasks();

      expect(item2).toHaveAttribute('tabindex', '0');
      expect(item2).toHaveFocus();

      fireEvent.keyDown(item2, { key: 'ArrowUp' });
      await flushMicrotasks();

      expect(item1).toHaveAttribute('tabindex', '0');
      expect(item1).toHaveFocus();
    });

    it('uses an active item explicit index as the initial highlighted index', async () => {
      const onHighlightedIndexChange = vi.fn();

      render(() => (
        <CompositeRoot highlightedIndex={0} onHighlightedIndexChange={onHighlightedIndexChange}>
          <IndexedItem testId="two" index={2} active />
          <IndexedItem testId="zero" index={0} />
          <IndexedItem testId="one" index={1} />
        </CompositeRoot>
      ));

      expect(onHighlightedIndexChange).toHaveBeenCalledWith(2);
    });

    // Portaled children still bubble React events to the root, but they aren't part of it.
    it('ignores focus and arrow keys from children portaled outside the root', async () => {
      render(() => (
        <CompositeRoot>
          <CompositeItem data-testid="1">1</CompositeItem>
          <CompositeItem data-testid="2">2</CompositeItem>
          <Portal mount={document.body}>
            <input data-testid="portaled" value="ab" />
          </Portal>
        </CompositeRoot>
      ));

      const item2 = screen.getByTestId('2');
      const input = screen.getByTestId<HTMLInputElement>('portaled');
      input.setSelectionRange(2, 2);
      act(() => input.focus());

      expect(input.selectionStart).toBe(2);

      fireEvent.keyDown(input, { key: 'ArrowRight' });
      await flushMicrotasks();

      expect(input).toHaveFocus();
      expect(item2).toHaveAttribute('tabindex', '-1');
    });

    it('keeps native input behavior when the native target differs from the synthetic target', async () => {
      render(() => (
        <CompositeRoot orientation="horizontal">
          <CompositeItem data-testid="1">1</CompositeItem>
          <div data-testid="host" />
          <CompositeItem data-testid="2">2</CompositeItem>
        </CompositeRoot>
      ));

      const item1 = screen.getByTestId('1');
      const item2 = screen.getByTestId('2');
      const host = screen.getByTestId('host');
      const input = document.createElement('input');

      // Solid: the delegated handler sets `event.target` to `composedPath()[0]`, so the input lives
      // in the host's shadow root, where the stubbed path places it.
      host.attachShadow({ mode: 'open' }).appendChild(input);
      input.type = 'text';
      input.value = 'abcd';
      input.setSelectionRange(2, 2);

      const focusEvent = new FocusEvent('focusin', { bubbles: true });
      Object.defineProperty(focusEvent, 'composedPath', {
        configurable: true,
        value: () => [input, ...pathFrom(host)],
      });

      fireEvent(host, focusEvent);

      // Focusing a native input within a composite selects the whole value so
      // the first arrow key returns control to the textbox before moving focus.
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe(4);

      act(() => item1.focus());

      input.setSelectionRange(1, 1);

      const keyDownEvent = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(keyDownEvent, 'composedPath', {
        configurable: true,
        value: () => [input, ...pathFrom(host)],
      });

      fireEvent(host, keyDownEvent);
      await flushMicrotasks();

      expect(item1).toHaveFocus();
      expect(item2).not.toHaveFocus();
    });

    it.each([
      { orientation: 'horizontal' as const, key: 'ArrowRight', prevented: true },
      { orientation: 'horizontal' as const, key: 'ArrowDown', prevented: false },
      { orientation: 'vertical' as const, key: 'ArrowDown', prevented: true },
      { orientation: 'vertical' as const, key: 'ArrowRight', prevented: false },
      { orientation: 'both' as const, key: 'ArrowRight', prevented: true },
      { orientation: 'both' as const, key: 'ArrowDown', prevented: true },
    ])(
      'sets default prevention to $prevented for $key with $orientation orientation',
      async ({ orientation, key, prevented }) => {
        render(() => (
          <CompositeRoot orientation={orientation}>
            <CompositeItem data-testid="1">1</CompositeItem>
            <CompositeItem data-testid="2">2</CompositeItem>
          </CompositeRoot>
        ));

        const item1 = screen.getByTestId('1');
        act(() => item1.focus());

        const allowed = fireEvent.keyDown(item1, { key });
        await flushMicrotasks();

        expect(allowed).toBe(!prevented);
      },
    );

    it.skipIf(isJSDOM)('updates the order of items', async () => {
      const [items, setItems] = createSignal(['1', '2', '3']);
      function App() {
        return (
          <CompositeRoot>
            <For each={items()}>
              {(item) => <CompositeItem data-testid={item}>{item}</CompositeItem>}
            </For>
          </CompositeRoot>
        );
      }
      render(() => <App />);
      setItems(['1', '3', '2']);
      await flushMicrotasks();

      const item1 = screen.getByTestId('1');
      const item3 = screen.getByTestId('3');

      act(() => item1.focus());
      await user.keyboard('{ArrowDown}');
      expect(item3).toHaveFocus();
    });

    it.skipIf(isJSDOM)(
      'updates the order of items when their containers are reordered',
      async () => {
        const [groups, setGroups] = createSignal(['a', 'b', 'c']);
        function App() {
          return (
            <CompositeRoot>
              <For each={groups()}>
                {(group) => (
                  <div role="group">
                    <CompositeItem data-testid={group}>{group}</CompositeItem>
                  </div>
                )}
              </For>
            </CompositeRoot>
          );
        }
        render(() => <App />);
        setGroups(['b', 'a', 'c']);
        flush();

        const itemA = screen.getByTestId('a');
        const itemB = screen.getByTestId('b');

        // The re-sort commits asynchronously (MutationObserver); once it does,
        // the roving tab stop (highlighted index 0) belongs to the first item in
        // the new DOM order.
        await waitFor(() => {
          expect(itemB).toHaveAttribute('tabindex', '0');
        });

        act(() => itemB.focus());
        await user.keyboard('{ArrowDown}');
        expect(itemA).toHaveFocus();
      },
    );

    it.skipIf(isJSDOM)(
      'scrolls the active item into view on mount when the root is not positioned',
      async () => {
        render(() => (
          <CompositeRoot
            data-testid="root"
            orientation="horizontal"
            style={{ 'overflow-x': 'auto', width: '100px', 'margin-left': '400px', border: '4px solid' }}
          >
            <div style={{ display: 'flex', position: 'relative', 'border-left': '6px solid' }}>
              <For each={['1', '2', '3', '4', '5', '6']}>
                {(item) => (
                  <CompositeItem
                    data-composite-item-active={item === '3' ? '' : undefined}
                    style={{ 'flex-shrink': 0, width: '80px' }}
                  >
                    {item}
                  </CompositeItem>
                )}
              </For>
            </div>
          </CompositeRoot>
        ));
        await flushMicrotasks();

        // The third item ends 246px into the content: the 6px wrapper border plus 3 × 80px.
        expect(screen.getByTestId('root').scrollLeft).toBe(146);
      },
    );

    describe('Home and End keys', () => {
      it('Home key moves focus to the first item', async () => {
        render(() => (
          <CompositeRoot enableHomeAndEndKeys>
            <CompositeItem data-testid="1">1</CompositeItem>
            <CompositeItem data-testid="2">2</CompositeItem>
            <CompositeItem data-testid="3">3</CompositeItem>
          </CompositeRoot>
        ));

        const item1 = screen.getByTestId('1');
        const item3 = screen.getByTestId('3');

        act(() => item3.focus());

        fireEvent.keyDown(item3, { key: 'Home' });
        await flushMicrotasks();

        expect(item1).toHaveAttribute('tabindex', '0');
        expect(item1).toHaveFocus();
      });

      it('End key moves focus to the last item', async () => {
        render(() => (
          <CompositeRoot enableHomeAndEndKeys>
            <CompositeItem data-testid="1">1</CompositeItem>
            <CompositeItem data-testid="2">2</CompositeItem>
            <CompositeItem data-testid="3">3</CompositeItem>
          </CompositeRoot>
        ));

        const item1 = screen.getByTestId('1');
        const item3 = screen.getByTestId('3');

        act(() => item1.focus());

        fireEvent.keyDown(item1, { key: 'End' });
        await flushMicrotasks();

        expect(item3).toHaveAttribute('tabindex', '0');
        expect(item3).toHaveFocus();
      });
    });

    it('calls onLoop and uses its return value', async () => {
      const onLoop = vi.fn(
        (
          _event: KeyboardEvent,
          _prevIndex: number,
          _nextIndex: number,
          _elementsRef: { current: Array<HTMLElement | null> },
        ) => 1,
      );

      function App() {
        return (
          <CompositeRoot onLoop={onLoop}>
            <TestGridItems />
          </CompositeRoot>
        );
      }

      render(() => <App />);

      act(() => screen.getByTestId('9').focus());

      fireEvent.keyDown(screen.getByTestId('9'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(onLoop).toHaveBeenCalledOnce();

      const [event, prevIndex, nextIndex, elementsRef] = onLoop.mock.calls[0]!;
      expect(event.key).toBe('ArrowDown');
      expect(prevIndex).toBe(8);
      expect(nextIndex).toBe(0);
      expect(elementsRef.current[8]).toBe(screen.getByTestId('9'));
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('2')).toHaveFocus();
    });

    it('does not loop or call onLoop when loopFocus is disabled', async () => {
      const onLoop = vi.fn(
        (
          _event: KeyboardEvent,
          _prevIndex: number,
          nextIndex: number,
          _elementsRef: { current: Array<HTMLElement | null> },
        ) => nextIndex,
      );

      render(() => (
        <CompositeRoot loopFocus={false} onLoop={onLoop}>
          <TestGridItems />
        </CompositeRoot>
      ));

      act(() => screen.getByTestId('9').focus());

      fireEvent.keyDown(screen.getByTestId('9'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(onLoop).not.toHaveBeenCalled();
      expect(screen.getByTestId('9')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('9')).toHaveFocus();
    });

    describe.skipIf(isJSDOM)('rtl', () => {
      it('horizontal orientation', async () => {
        render(() => (
          <div dir="rtl">
            <DirectionProvider direction="rtl">
              <CompositeRoot orientation="horizontal">
                <CompositeItem data-testid="1">1</CompositeItem>
                <CompositeItem data-testid="2">2</CompositeItem>
                <CompositeItem data-testid="3">3</CompositeItem>
              </CompositeRoot>
            </DirectionProvider>
          </div>
        ));

        const item1 = screen.getByTestId('1');
        const item2 = screen.getByTestId('2');
        const item3 = screen.getByTestId('3');

        act(() => item1.focus());

        fireEvent.keyDown(item1, { key: 'ArrowDown' });
        await flushMicrotasks();

        fireEvent.keyDown(item1, { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(item2).toHaveAttribute('tabindex', '0');
        expect(item2).toHaveFocus();

        fireEvent.keyDown(item2, { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(item3).toHaveAttribute('tabindex', '0');
        expect(item3).toHaveFocus();

        fireEvent.keyDown(item3, { key: 'ArrowRight' });
        await flushMicrotasks();

        expect(item2).toHaveAttribute('tabindex', '0');
        expect(item2).toHaveFocus();

        fireEvent.keyDown(item2, { key: 'ArrowRight' });
        await flushMicrotasks();

        expect(item1).toHaveAttribute('tabindex', '0');
        expect(item1).toHaveFocus();

        // loop backward
        fireEvent.keyDown(item1, { key: 'ArrowRight' });
        await flushMicrotasks();

        expect(item3).toHaveAttribute('tabindex', '0');
        expect(item3).toHaveFocus();
      });

      it('both horizontal and vertical orientation', async () => {
        render(() => (
          <div dir="rtl">
            <DirectionProvider direction="rtl">
              <CompositeRoot orientation="both">
                <CompositeItem data-testid="1">1</CompositeItem>
                <CompositeItem data-testid="2">2</CompositeItem>
                <CompositeItem data-testid="3">3</CompositeItem>
              </CompositeRoot>
            </DirectionProvider>
          </div>
        ));

        const item1 = screen.getByTestId('1');
        const item2 = screen.getByTestId('2');
        const item3 = screen.getByTestId('3');

        act(() => item1.focus());

        fireEvent.keyDown(item1, { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(item2).toHaveAttribute('tabindex', '0');
        expect(item2).toHaveFocus();

        fireEvent.keyDown(item2, { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(item3).toHaveAttribute('tabindex', '0');
        expect(item3).toHaveFocus();

        fireEvent.keyDown(item3, { key: 'ArrowRight' });
        await flushMicrotasks();

        expect(item2).toHaveAttribute('tabindex', '0');
        expect(item2).toHaveFocus();

        fireEvent.keyDown(item2, { key: 'ArrowRight' });
        await flushMicrotasks();

        expect(item1).toHaveAttribute('tabindex', '0');
        expect(item1).toHaveFocus();

        fireEvent.keyDown(item1, { key: 'ArrowDown' });
        await flushMicrotasks();

        expect(item2).toHaveAttribute('tabindex', '0');
        expect(item2).toHaveFocus();

        fireEvent.keyDown(item2, { key: 'ArrowDown' });
        await flushMicrotasks();

        expect(item3).toHaveAttribute('tabindex', '0');
        expect(item3).toHaveFocus();
      });
    });
  });

  describe('grid', () => {
    it('prevents default for grid navigation outside the configured orientation', async () => {
      render(() => (
        <CompositeRoot grid={threeColsGrid} orientation="horizontal">
          <TestGridItems />
        </CompositeRoot>
      ));

      const item1 = screen.getByTestId('1');
      act(() => item1.focus());

      const allowed = fireEvent.keyDown(item1, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(allowed).toBe(false);
    });

    it('uniform 1x1 items', async () => {
      function App() {
        return (
          <CompositeRoot grid={threeColsGrid} enableHomeAndEndKeys>
            <TestGridItems />
          </CompositeRoot>
        );
      }

      render(() => <App />);

      act(() => screen.getByTestId('1').focus());

      fireEvent.keyDown(screen.getByTestId('1'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('4')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('4')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('4'), { key: 'ArrowRight' });
      await flushMicrotasks();

      expect(screen.getByTestId('5')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('5')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('5'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('8')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('8')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('8'), { key: 'ArrowLeft' });
      await flushMicrotasks();

      expect(screen.getByTestId('7')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('7')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('7'), { key: 'ArrowUp' });
      await flushMicrotasks();

      expect(screen.getByTestId('4')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('4')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('4'), { key: 'ArrowLeft' });
      await flushMicrotasks();

      expect(screen.getByTestId('6')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('6')).toHaveFocus();

      act(() => screen.getByTestId('9').focus());
      await flushMicrotasks();

      expect(screen.getByTestId('9')).toHaveAttribute('tabindex', '0');

      fireEvent.keyDown(screen.getByTestId('9'), { key: 'Home' });
      await flushMicrotasks();

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '0');

      fireEvent.keyDown(screen.getByTestId('1'), { key: 'End' });
      await flushMicrotasks();

      expect(screen.getByTestId('9')).toHaveAttribute('tabindex', '0');
    });

    it('calls onLoop while navigating through grid cells', async () => {
      const onLoop = vi.fn(
        (
          _event: KeyboardEvent,
          _prevIndex: number,
          _nextIndex: number,
          _elementsRef: { current: Array<HTMLElement | null> },
        ) => 4,
      );

      function App() {
        return (
          <CompositeRoot grid={threeColsGrid} onLoop={onLoop}>
            <TestGridItems />
          </CompositeRoot>
        );
      }

      render(() => <App />);

      act(() => screen.getByTestId('6').focus());

      fireEvent.keyDown(screen.getByTestId('6'), { key: 'ArrowRight' });
      await flushMicrotasks();

      expect(onLoop).toHaveBeenCalledOnce();

      const [event, prevIndex, nextIndex, elementsRef] = onLoop.mock.calls[0]!;
      expect(event.key).toBe('ArrowRight');
      expect(prevIndex).toBe(5);
      expect(nextIndex).toBe(3);
      expect(elementsRef.current[5]).toBe(screen.getByTestId('6'));
      expect(screen.getByTestId('5')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('5')).toHaveFocus();
    });

    it('calls onLoop when looping vertically between rows', async () => {
      const onLoop = vi.fn(
        (
          _event: KeyboardEvent,
          _prevIndex: number,
          nextIndex: number,
          _elementsRef: { current: Array<HTMLElement | null> },
        ) => nextIndex,
      );

      render(() => (
        <CompositeRoot grid={threeColsGrid} onLoop={onLoop}>
          <TestGridItems />
        </CompositeRoot>
      ));

      act(() => screen.getByTestId('9').focus());

      fireEvent.keyDown(screen.getByTestId('9'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(onLoop).toHaveBeenCalledTimes(1);

      const [downEvent, downPrevIndex, downNextIndex] = onLoop.mock.calls[0]!;
      expect(downEvent.key).toBe('ArrowDown');
      expect(downPrevIndex).toBe(8);
      expect(downNextIndex).toBe(2);
      expect(screen.getByTestId('3')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('3'), { key: 'ArrowUp' });
      await flushMicrotasks();

      expect(onLoop).toHaveBeenCalledTimes(2);

      const [upEvent, upPrevIndex, upNextIndex] = onLoop.mock.calls[1]!;
      expect(upEvent.key).toBe('ArrowUp');
      expect(upPrevIndex).toBe(2);
      expect(upNextIndex).toBe(8);
      expect(screen.getByTestId('9')).toHaveFocus();
    });

    it('stays on the current item when onLoop returns prevIndex', async () => {
      const onLoop = vi.fn(
        (
          _event: KeyboardEvent,
          prevIndex: number,
          _nextIndex: number,
          _elementsRef: { current: Array<HTMLElement | null> },
        ) => prevIndex,
      );

      render(() => (
        <CompositeRoot grid={threeColsGrid} orientation="horizontal" onLoop={onLoop}>
          <TestGridItems />
        </CompositeRoot>
      ));

      act(() => screen.getByTestId('9').focus());

      fireEvent.keyDown(screen.getByTestId('9'), { key: 'ArrowRight' });
      await flushMicrotasks();

      expect(onLoop).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('9')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('9')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('9'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(onLoop).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('9')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('9')).toHaveFocus();
    });

    it('does not loop or call onLoop when loopFocus is disabled', async () => {
      const onLoop = vi.fn(
        (
          _event: KeyboardEvent,
          _prevIndex: number,
          nextIndex: number,
          _elementsRef: { current: Array<HTMLElement | null> },
        ) => nextIndex,
      );

      render(() => (
        <CompositeRoot grid={threeColsGrid} loopFocus={false} onLoop={onLoop}>
          <TestGridItems />
        </CompositeRoot>
      ));

      act(() => screen.getByTestId('9').focus());

      fireEvent.keyDown(screen.getByTestId('9'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('9')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('9'), { key: 'ArrowRight' });
      await flushMicrotasks();

      expect(onLoop).not.toHaveBeenCalled();
      expect(screen.getByTestId('9')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('9')).toHaveFocus();
    });

    it('skips disabled indices', async () => {
      function App() {
        return (
          <CompositeRoot grid={threeColsGrid} disabledIndices={[4]}>
            <TestGridItems />
          </CompositeRoot>
        );
      }

      render(() => <App />);

      act(() => screen.getByTestId('2').focus());

      fireEvent.keyDown(screen.getByTestId('2'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('8')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('8')).toHaveFocus();
    });

    it('packs items into earlier gaps when dense', async () => {
      render(() => (
        <CompositeRoot
          grid={gridNavigation({
            cols: 2,
            dense: true,
            itemSizes: [
              { width: 1, height: 1 },
              { width: 2, height: 1 },
              { width: 1, height: 1 },
            ],
          })}
        >
          <CompositeItem data-testid="1">1</CompositeItem>
          <CompositeItem data-testid="2">2</CompositeItem>
          <CompositeItem data-testid="3">3</CompositeItem>
        </CompositeRoot>
      ));

      // Item 2 is too wide for the first row, so dense packing backfills
      // item 3 into the gap next to item 1. Without `dense`, that cell stays
      // empty and item 3 is placed below item 2.
      act(() => screen.getByTestId('1').focus());

      fireEvent.keyDown(screen.getByTestId('1'), { key: 'ArrowRight' });
      await flushMicrotasks();

      expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('3')).toHaveFocus();

      fireEvent.keyDown(screen.getByTestId('3'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('2')).toHaveFocus();
    });

    describe.skipIf(isJSDOM)('rtl', () => {
      it('horizontal orientation', async () => {
        render(() => (
          <div dir="rtl">
            <DirectionProvider direction="rtl">
              <CompositeRoot grid={threeColsGrid} orientation="horizontal" enableHomeAndEndKeys>
                <TestGridItems />
              </CompositeRoot>
            </DirectionProvider>
          </div>
        ));

        act(() => screen.getByTestId('1').focus());

        fireEvent.keyDown(screen.getByTestId('1'), { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('2')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('2'), { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('3')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('3'), { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(screen.getByTestId('4')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('4')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('4'), { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(screen.getByTestId('5')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('5')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('5'), { key: 'Home' });
        await flushMicrotasks();

        expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '0');

        fireEvent.keyDown(screen.getByTestId('1'), { key: 'End' });
        await flushMicrotasks();

        expect(screen.getByTestId('9')).toHaveAttribute('tabindex', '0');
      });

      it('both horizontal and vertical orientation', async () => {
        render(() => (
          <div dir="rtl">
            <DirectionProvider direction="rtl">
              <CompositeRoot grid={threeColsGrid} orientation="both" enableHomeAndEndKeys>
                <TestGridItems />
              </CompositeRoot>
            </DirectionProvider>
          </div>
        ));

        act(() => screen.getByTestId('1').focus());

        fireEvent.keyDown(screen.getByTestId('1'), { key: 'ArrowDown' });
        await flushMicrotasks();

        expect(screen.getByTestId('4')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('4')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('4'), { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(screen.getByTestId('5')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('5')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('5'), { key: 'ArrowDown' });
        await flushMicrotasks();

        expect(screen.getByTestId('8')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('8')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('8'), { key: 'ArrowRight' });
        await flushMicrotasks();

        expect(screen.getByTestId('7')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('7')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('7'), { key: 'ArrowUp' });
        await flushMicrotasks();

        expect(screen.getByTestId('4')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('4')).toHaveFocus();

        fireEvent.keyDown(screen.getByTestId('4'), { key: 'End' });
        await flushMicrotasks();

        expect(screen.getByTestId('9')).toHaveAttribute('tabindex', '0');

        fireEvent.keyDown(screen.getByTestId('9'), { key: 'Home' });
        await flushMicrotasks();

        expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '0');
      });

      it('uses the forward edge when navigating from a spanning item', async () => {
        render(() => (
          <div dir="rtl">
            <DirectionProvider direction="rtl">
              <CompositeRoot
                grid={gridNavigation({
                  cols: 3,
                  itemSizes: [
                    { width: 1, height: 1 },
                    { width: 2, height: 1 },
                    { width: 1, height: 1 },
                  ],
                })}
                orientation="both"
              >
                <CompositeItem data-testid="1">1</CompositeItem>
                <CompositeItem data-testid="2">2</CompositeItem>
                <CompositeItem data-testid="3">3</CompositeItem>
              </CompositeRoot>
            </DirectionProvider>
          </div>
        ));

        act(() => screen.getByTestId('2').focus());

        fireEvent.keyDown(screen.getByTestId('2'), { key: 'ArrowLeft' });
        await flushMicrotasks();

        expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '0');
        expect(screen.getByTestId('1')).toHaveFocus();
      });
    });
  });

  describe('prop: disabledIndices', () => {
    it('moves the initial tab stop to the first enabled item when the default item is disabled', async () => {
      render(() => (
        <CompositeRoot disabledIndices={[0]}>
          <CompositeItem data-testid="1" />
          <CompositeItem data-testid="2" />
          <CompositeItem data-testid="3" />
        </CompositeRoot>
      ));

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '-1');
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '-1');
    });

    it('keeps the initial tab stop when all items are disabled', async () => {
      render(() => (
        <CompositeRoot disabledIndices={[0, 1]}>
          <CompositeItem data-testid="1" />
          <CompositeItem data-testid="2" />
        </CompositeRoot>
      ));

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '-1');
    });

    it('disables navigating item when their index is included', async () => {
      function App() {
        const [highlightedIndex, setHighlightedIndex] = createSignal(0, { ownedWrite: true });
        return (
          <CompositeRoot
            highlightedIndex={highlightedIndex()}
            onHighlightedIndexChange={setHighlightedIndex}
            disabledIndices={[1]}
          >
            <CompositeItem data-testid="1" />
            <CompositeItem data-testid="2" />
            <CompositeItem data-testid="3" />
          </CompositeRoot>
        );
      }

      render(() => <App />);

      const item1 = screen.getByTestId('1');
      const item3 = screen.getByTestId('3');

      act(() => item1.focus());

      fireEvent.keyDown(item1, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(item3).toHaveAttribute('tabindex', '0');
      expect(item3).toHaveFocus();

      fireEvent.keyDown(item3, { key: 'ArrowUp' });
      await flushMicrotasks();

      expect(item1).toHaveAttribute('tabindex', '0');
      expect(item1).toHaveFocus();
    });

    it('allows navigating items disabled in the DOM when their index is excluded', async () => {
      function App() {
        const [highlightedIndex, setHighlightedIndex] = createSignal(0, { ownedWrite: true });
        return (
          <CompositeRoot
            highlightedIndex={highlightedIndex()}
            onHighlightedIndexChange={setHighlightedIndex}
            disabledIndices={[]}
          >
            <CompositeItem
              data-testid="1"
              render={(props) => (
                // @ts-expect-error A span has no disabled prop; exercise focus on an aria-disabled non-interactive element.
                <span {...props} data-disabled aria-disabled="true" disabled />
              )}
            />
            <CompositeItem
              data-testid="2"
              render={(props) => (
                // @ts-expect-error A span has no disabled prop; exercise focus on an aria-disabled non-interactive element.
                <span {...props} data-disabled aria-disabled="true" disabled />
              )}
            />
            <CompositeItem
              data-testid="3"
              render={(props) => (
                // @ts-expect-error A span has no disabled prop; exercise focus on an aria-disabled non-interactive element.
                <span {...props} data-disabled aria-disabled="true" disabled />
              )}
            />
          </CompositeRoot>
        );
      }

      render(() => <App />);

      const item1 = screen.getByTestId('1');
      const item2 = screen.getByTestId('2');
      const item3 = screen.getByTestId('3');

      act(() => item1.focus());

      fireEvent.keyDown(item1, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(item2).toHaveAttribute('tabindex', '0');
      expect(item2).toHaveFocus();

      fireEvent.keyDown(item2, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(item3).toHaveAttribute('tabindex', '0');
      expect(item3).toHaveFocus();

      fireEvent.keyDown(item3, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(item1).toHaveAttribute('tabindex', '0');
      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'ArrowUp' });
      await flushMicrotasks();

      expect(item3).toHaveAttribute('tabindex', '0');
      expect(item3).toHaveFocus();
    });
  });

  describe('tab stop', () => {
    function FocusedInMountEffect() {
      let second: HTMLButtonElement | undefined;
      onSettled(() => {
        second?.focus();
      });
      return (
        <>
          <button type="button">Before</button>
          <CompositeRoot>
            <CompositeItem tag="button">First</CompositeItem>
            <CompositeItem
              tag="button"
              refs={[
                (el: HTMLElement | null) => {
                  second = el as HTMLButtonElement;
                },
              ]}
            >
              Second
            </CompositeItem>
          </CompositeRoot>
        </>
      );
    }

    it.each([
      { name: 'in a mount effect', element: () => <FocusedInMountEffect /> },
      {
        name: 'with autoFocus',
        element: () => (
          <>
            <button type="button">Before</button>
            <CompositeRoot>
              <CompositeItem tag="button">First</CompositeItem>
              <CompositeItem
                render={(props) => (
                  <button {...props} type="button" ref={[props.ref, autoFocusRef] as any} />
                )}
              >
                Second
              </CompositeItem>
            </CompositeRoot>
          </>
        ),
      },
    ])('keeps the tab stop on an item focused $name', async ({ element }) => {
      render(element);
      await flushMicrotasks();

      const second = screen.getByRole('button', { name: 'Second' });
      expect(second).toHaveFocus();
      expect(second).toHaveAttribute('tabindex', '0');

      screen.getByRole('button', { name: 'Before' }).focus();
      await user.keyboard('[Tab]');
      expect(second).toHaveFocus();
    });

    it('moves the initial tab stop from a disabled active item to the first enabled item', async () => {
      render(() => (
        <CompositeRoot>
          <CompositeItem data-testid="1" aria-disabled="true" />
          <CompositeItem data-testid="2" aria-disabled="true" data-composite-item-active="" />
          <CompositeItem data-testid="3" />
        </CompositeRoot>
      ));

      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '-1');
      expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '0');
    });

    it('keeps the initial tab stop on a disabled active item when every item is disabled', async () => {
      render(() => (
        <CompositeRoot>
          <CompositeItem data-testid="1" aria-disabled="true" />
          <CompositeItem data-testid="2" aria-disabled="true" data-composite-item-active="" />
        </CompositeRoot>
      ));

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '-1');
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '0');
    });

    it.each([{ active: 'enabled' }, { active: 'disabled' }])(
      'resolves the initial tab stop by explicit index when the $active item is active',
      async ({ active }) => {
        const onHighlightedIndexChange = vi.fn();

        render(() => (
          <CompositeRoot highlightedIndex={0} onHighlightedIndexChange={onHighlightedIndexChange}>
            <IndexedItem testId="one" index={1} active={active === 'enabled'} />
            <IndexedItem testId="three" index={3} active={active === 'disabled'} disabled />
          </CompositeRoot>
        ));

        expect(onHighlightedIndexChange).toHaveBeenLastCalledWith(1);
      },
    );

    it('finds a focusable item for the initial tab stop when the root has no box', async () => {
      render(() => (
        <CompositeRoot style={{ display: 'contents' }}>
          <CompositeItem data-testid="1" aria-disabled="true" data-composite-item-active="" />
          <CompositeItem data-testid="2" style={{ display: 'none' }} />
          <CompositeItem data-testid="3" />
        </CompositeRoot>
      ));

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '-1');
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '-1');
      expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '0');
    });

    // jsdom does not compute visibility from ancestors.
    it.skipIf(isJSDOM)(
      'skips disabled and `hidden` items for the initial tab stop while an ancestor hides the composite',
      async () => {
        render(() => (
          <div hidden>
            <CompositeRoot>
              <CompositeItem data-testid="1" aria-disabled="true" data-composite-item-active="" />
              <CompositeItem data-testid="2" render={(props) => <div {...props} hidden />} />
              <CompositeItem data-testid="3" />
            </CompositeRoot>
          </div>
        ));

        expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '-1');
        expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '-1');
        expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '0');
      },
    );

    it('moves the tab stop to an item that mounts later with autoFocus', async () => {
      const [showSecond, setShowSecond] = createSignal(false);
      function App() {
        return (
          <>
            <button type="button">Before</button>
            <CompositeRoot>
              <CompositeItem tag="button">First</CompositeItem>
              <Show when={showSecond()}>
                <CompositeItem
                  render={(props) => (
                    <button {...props} type="button" ref={[props.ref, autoFocusRef] as any} />
                  )}
                >
                  Second
                </CompositeItem>
              </Show>
            </CompositeRoot>
          </>
        );
      }

      render(() => <App />);
      expect(screen.getByRole('button', { name: 'First' })).toHaveAttribute('tabindex', '0');

      setShowSecond(true);
      flush();
      await flushMicrotasks();

      const second = screen.getByRole('button', { name: 'Second' });
      expect(second).toHaveFocus();
      expect(second).toHaveAttribute('tabindex', '0');
      expect(screen.getByRole('button', { name: 'First' })).toHaveAttribute('tabindex', '-1');

      screen.getByRole('button', { name: 'Before' }).focus();
      await user.keyboard('[Tab]');
      expect(second).toHaveFocus();
    });
  });

  describe('item removal', () => {
    it('keeps the tab stop on the highlighted item when an earlier item is removed', async () => {
      const [showFirst, setShowFirst] = createSignal(true);
      function App() {
        return (
          <CompositeRoot>
            <Show when={showFirst()}>
              <CompositeItem data-testid="1" />
            </Show>
            <CompositeItem data-testid="2" />
            <CompositeItem data-testid="3" />
            <CompositeItem data-testid="4" />
          </CompositeRoot>
        );
      }

      render(() => <App />);

      const item1 = screen.getByTestId('1');
      act(() => item1.focus());

      fireEvent.keyDown(item1, { key: 'ArrowDown' });
      await flushMicrotasks();

      fireEvent.keyDown(screen.getByTestId('2'), { key: 'ArrowDown' });
      await flushMicrotasks();

      const item3 = screen.getByTestId('3');
      expect(item3).toHaveAttribute('tabindex', '0');

      setShowFirst(false);
      await flushMicrotasks();

      expect(item3).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '-1');
      expect(screen.getByTestId('4')).toHaveAttribute('tabindex', '-1');

      // navigation continues from the item that holds the tab stop
      fireEvent.keyDown(item3, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('4')).toHaveFocus();
    });

    it('moves the tab stop back into range when the highlighted item is removed', async () => {
      const [showLast, setShowLast] = createSignal(true);
      function App() {
        return (
          <CompositeRoot>
            <CompositeItem data-testid="1" />
            <CompositeItem data-testid="2" />
            <Show when={showLast()}>
              <CompositeItem data-testid="3" />
            </Show>
          </CompositeRoot>
        );
      }

      render(() => <App />);

      const item1 = screen.getByTestId('1');
      act(() => item1.focus());

      fireEvent.keyDown(item1, { key: 'ArrowDown' });
      await flushMicrotasks();

      fireEvent.keyDown(screen.getByTestId('2'), { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '0');

      setShowLast(false);
      await flushMicrotasks();

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '-1');
    });

    it('moves the tab stop to the active item when the highlighted item is removed', async () => {
      const [showLast, setShowLast] = createSignal(true);
      function App() {
        return (
          <CompositeRoot>
            <CompositeItem data-testid="1" />
            <CompositeItem data-testid="2" />
            <CompositeItem data-testid="3" data-composite-item-active="" />
            <Show when={showLast()}>
              <CompositeItem data-testid="4" />
            </Show>
          </CompositeRoot>
        );
      }

      render(() => <App />);

      const item3 = screen.getByTestId('3');
      expect(item3).toHaveAttribute('tabindex', '0');

      act(() => item3.focus());

      fireEvent.keyDown(item3, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('4')).toHaveAttribute('tabindex', '0');

      setShowLast(false);
      await flushMicrotasks();

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '-1');
      expect(item3).toHaveAttribute('tabindex', '0');
    });

    it('skips items that cannot hold the tab stop', async () => {
      const [showLast, setShowLast] = createSignal(true);
      function App() {
        return (
          <CompositeRoot>
            <CompositeItem data-testid="1" style={{ display: 'none' }} />
            <CompositeItem data-testid="2" aria-disabled="true" />
            <CompositeItem data-testid="3" />
            <Show when={showLast()}>
              <CompositeItem data-testid="4" />
            </Show>
          </CompositeRoot>
        );
      }

      render(() => <App />);

      const item3 = screen.getByTestId('3');
      expect(item3).toHaveAttribute('tabindex', '0');

      act(() => item3.focus());

      fireEvent.keyDown(item3, { key: 'ArrowDown' });
      await flushMicrotasks();

      expect(screen.getByTestId('4')).toHaveAttribute('tabindex', '0');

      setShowLast(false);
      await flushMicrotasks();

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '-1');
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '-1');
      expect(item3).toHaveAttribute('tabindex', '0');
    });

    it('keeps the tab stop in range when no item can hold it', async () => {
      const [showLast, setShowLast] = createSignal(true);
      function App() {
        return (
          <CompositeRoot>
            <CompositeItem data-testid="1" aria-disabled="true" />
            <CompositeItem data-testid="2" aria-disabled="true" />
            <Show when={showLast()}>
              <CompositeItem data-testid="3" />
            </Show>
          </CompositeRoot>
        );
      }

      render(() => <App />);

      expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '0');

      setShowLast(false);
      await flushMicrotasks();

      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '-1');
    });
  });

  describe('prop: modifierKeys', () => {
    it('prevents arrow key navigation when any modifier key is pressed by default', async () => {
      render(() => (
        <CompositeRoot>
          <CompositeItem data-testid="1">1</CompositeItem>
          <CompositeItem data-testid="2">2</CompositeItem>
        </CompositeRoot>
      ));

      const item1 = screen.getByTestId('1');

      act(() => item1.focus());

      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'ArrowDown', shiftKey: true });
      await flushMicrotasks();
      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'ArrowDown', ctrlKey: true });
      await flushMicrotasks();
      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'ArrowDown', altKey: true });
      await flushMicrotasks();
      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'ArrowDown', metaKey: true });
      await flushMicrotasks();
      expect(item1).toHaveFocus();
    });

    it('specifies allowed modifier keys that do not prevent arrow key navigation when pressed', async () => {
      render(() => (
        <CompositeRoot modifierKeys={['Alt', 'Meta']}>
          <CompositeItem data-testid="1">1</CompositeItem>
          <CompositeItem data-testid="2">2</CompositeItem>
          <CompositeItem data-testid="3">3</CompositeItem>
        </CompositeRoot>
      ));

      const item1 = screen.getByTestId('1');
      const item2 = screen.getByTestId('2');
      const item3 = screen.getByTestId('3');

      act(() => item1.focus());

      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'ArrowDown', shiftKey: true });
      await flushMicrotasks();
      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'ArrowDown', ctrlKey: true });
      await flushMicrotasks();
      expect(item1).toHaveFocus();

      fireEvent.keyDown(item1, { key: 'ArrowDown', altKey: true });
      await flushMicrotasks();
      expect(item2).toHaveFocus();

      fireEvent.keyDown(item2, { key: 'ArrowDown', metaKey: true });
      await flushMicrotasks();
      expect(item3).toHaveFocus();
    });
  });
});

interface NestedItemMetadata {
  disabled: boolean;
  focusableWhenDisabled: boolean;
}

const FOCUSABLE_DISABLED: NestedItemMetadata = {
  disabled: true,
  focusableWhenDisabled: true,
};

const UNFOCUSABLE_DISABLED: NestedItemMetadata = {
  disabled: true,
  focusableWhenDisabled: false,
};

// Solid: `forwardRef` is a `ref` prop, merged into the inner item's `refs`.
function NestedItem(props: Record<string, any>) {
  const other = omit(props, 'ref');
  return (
    <CompositeItem
      tag="button"
      metadata={UNFOCUSABLE_DISABLED}
      refs={[(el: HTMLElement | null) => props.ref?.(el)]}
      {...other}
    />
  );
}

function NestedItemsRoot() {
  const [itemMap, setItemMap] = createSignal(
    new Map<Node, CompositeMetadata<NestedItemMetadata>>(),
    { ownedWrite: true },
  );
  const disabledIndices = createMemo(() => {
    const output: number[] = [];

    itemMap().forEach((metadata) => {
      if (metadata.disabled && !metadata.focusableWhenDisabled) {
        output.push(metadata.index);
      }
    });

    return output;
  });

  return (
    <CompositeRoot
      orientation="horizontal"
      disabledIndices={disabledIndices()}
      onMapChange={(map) => setItemMap(() => map as Map<Node, CompositeMetadata<NestedItemMetadata>>)}
    >
      <CompositeItem tag="button" metadata={FOCUSABLE_DISABLED} data-testid="first" />
      <CompositeItem
        tag="button"
        render={(props) => <NestedItem {...props} data-testid="second" />}
        metadata={FOCUSABLE_DISABLED}
      />
      <CompositeItem
        tag="button"
        render={(props) => <NestedItem {...props} data-testid="third" />}
        metadata={FOCUSABLE_DISABLED}
      />
    </CompositeRoot>
  );
}

function DynamicNestedItem(
  props: Record<string, any> & { revision: number },
) {
  const other = omit(props, 'ref', 'revision');
  // Only the inner registration data changes; the outer item's stays put.
  const metadata = createMemo(() => ({ ...UNFOCUSABLE_DISABLED, revision: props.revision }));

  return (
    <CompositeItem
      tag="button"
      metadata={metadata()}
      refs={[(el: HTMLElement | null) => props.ref?.(el)]}
      {...other}
    />
  );
}

function DynamicNestedRoot(props: { onMapChange: (map: Map<Node, any>) => void }) {
  const [revision, setRevision] = createSignal(0);

  return (
    <>
      <button type="button" onClick={() => setRevision((value) => value + 1)}>
        Update inner
      </button>
      <CompositeRoot orientation="horizontal" onMapChange={props.onMapChange}>
        <CompositeItem
          tag="button"
          render={(itemProps) => (
            <DynamicNestedItem {...itemProps} data-testid="shared" revision={revision()} />
          )}
          metadata={FOCUSABLE_DISABLED}
        />
      </CompositeRoot>
    </>
  );
}

// Solid: only `strict: false` (see the header).
describe.each([false])('nested Composite items (strict: %s)', () => {
  const user = userEvent.setup();

  it('keeps outer metadata and focus navigation when items share a DOM node', async () => {
    render(() => <NestedItemsRoot />);
    const first = screen.getByTestId('first');
    const second = screen.getByTestId('second');
    const third = screen.getByTestId('third');

    await user.tab();
    expect(first).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    await waitFor(() => {
      expect(second).toHaveFocus();
    });

    await user.keyboard('{ArrowRight}');
    await waitFor(() => {
      expect(third).toHaveFocus();
    });
  });

  it('keeps the outer registration when only the inner item updates', async () => {
    const onMapChange = vi.fn();
    render(() => <DynamicNestedRoot onMapChange={onMapChange} />);
    const shared = screen.getByTestId('shared');
    const publishedMetadata = () =>
      (onMapChange.mock.lastCall?.[0] as Map<Node, NestedItemMetadata>)?.get(shared);

    // Both items register the same node; the outer ref attaches last and owns the entry.
    expect(publishedMetadata()).toMatchObject({ focusableWhenDisabled: true });

    // Updating only the inner item must not hand it ownership. Registration precedence comes
    // from ref attachment order, so the inner item cannot republish on its own.
    await user.click(screen.getByRole('button', { name: 'Update inner' }));
    flush();

    expect(publishedMetadata()).toMatchObject({ focusableWhenDisabled: true });
  });
});
