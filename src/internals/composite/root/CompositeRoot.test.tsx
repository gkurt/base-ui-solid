// Port of packages/react/src/internals/composite/root/CompositeRoot.test.tsx (rewritten for Solid
// rendering: the same behaviours, covered with Solid components).
import { describe, expect, it, vi } from 'vitest';
import { createSignal, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render as baseRender, screen, fireEvent, flush } from 'test-utils';
import { CompositeRoot } from './CompositeRoot';
import { CompositeItem } from '../item/CompositeItem';
import { gridNavigation } from './gridNavigation';
import { DirectionContext } from '../../direction-context/DirectionContext';

// The ported `DirectionContext` has no default (Solid 2 throws without a provider), so every test
// renders inside an LTR provider unless it sets its own direction.
function render(ui: () => JSX.Element) {
  return baseRender(() => (
    <DirectionContext value={{ direction: 'ltr' }}>{ui()}</DirectionContext>
  ));
}

// Wait for the focus moved in `queueMicrotask` after a key press.
async function tick() {
  await Promise.resolve();
  flush();
}

async function press(element: Element, key: string, init: KeyboardEventInit = {}) {
  fireEvent.keyDown(element, { key, ...init });
  await tick();
}

function items(count: number, testIdPrefix = '') {
  return Array.from({ length: count }, (_, i) => (
    <CompositeItem data-testid={`${testIdPrefix}${i + 1}`}>{i + 1}</CompositeItem>
  ));
}

describe('Composite', () => {
  describe('list', () => {
    it('controlled mode', async () => {
      function App() {
        const [highlightedIndex, setHighlightedIndex] = createSignal(0, { ownedWrite: true });
        return (
          <CompositeRoot
            highlightedIndex={highlightedIndex()}
            onHighlightedIndexChange={setHighlightedIndex}
          >
            {items(3)}
          </CompositeRoot>
        );
      }

      render(() => <App />);

      const item1 = screen.getByTestId('1');
      const item2 = screen.getByTestId('2');
      const item3 = screen.getByTestId('3');

      item1.focus();
      flush();
      expect(item1).toHaveAttribute('tabindex', '0');
      expect(item2).toHaveAttribute('tabindex', '-1');

      await press(item1, 'ArrowDown');
      expect(item2).toHaveAttribute('tabindex', '0');
      expect(item2).toHaveFocus();

      await press(item2, 'ArrowDown');
      expect(item3).toHaveAttribute('tabindex', '0');
      expect(item3).toHaveFocus();

      await press(item3, 'ArrowDown');
      expect(item1).toHaveAttribute('tabindex', '0');
      expect(item1).toHaveFocus();

      await press(item1, 'ArrowUp');
      expect(item3).toHaveAttribute('tabindex', '0');
      expect(item3).toHaveFocus();
    });

    it('uncontrolled mode', async () => {
      render(() => <CompositeRoot>{items(3)}</CompositeRoot>);

      const item1 = screen.getByTestId('1');
      const item2 = screen.getByTestId('2');
      const item3 = screen.getByTestId('3');

      expect(item1).toHaveAttribute('tabindex', '0');
      expect(item2).toHaveAttribute('tabindex', '-1');
      expect(item3).toHaveAttribute('tabindex', '-1');

      item1.focus();
      flush();
      await press(item1, 'ArrowDown');
      expect(item2).toHaveAttribute('tabindex', '0');
      expect(item1).toHaveAttribute('tabindex', '-1');
      expect(item2).toHaveFocus();

      await press(item2, 'ArrowDown');
      expect(item3).toHaveFocus();

      await press(item3, 'ArrowDown');
      expect(item1).toHaveFocus();

      await press(item1, 'ArrowUp');
      expect(item3).toHaveFocus();
    });

    it('marks the root with the composite root attribute', () => {
      render(() => <CompositeRoot data-testid="root">{items(1)}</CompositeRoot>);
      expect(screen.getByTestId('root')).toHaveAttribute('data-base-ui-composite-root', '');
    });

    it('indexes items by DOM order, including nested ones', () => {
      const onMapChange = vi.fn();
      render(() => (
        <CompositeRoot onMapChange={onMapChange}>
          <CompositeItem data-testid="1" metadata={{ name: 'a' }} />
          <div>
            <CompositeItem data-testid="2" metadata={{ name: 'b' }} />
            <section>
              <CompositeItem data-testid="3" metadata={{ name: 'c' }} />
            </section>
          </div>
          <CompositeItem data-testid="4" metadata={{ name: 'd' }} />
        </CompositeRoot>
      ));

      const map: Map<Element, { index: number; name: string }> =
        onMapChange.mock.calls.at(-1)![0];
      expect(
        ['1', '2', '3', '4'].map((id) => map.get(screen.getByTestId(id))),
      ).toEqual([
        { name: 'a', index: 0 },
        { name: 'b', index: 1 },
        { name: 'c', index: 2 },
        { name: 'd', index: 3 },
      ]);
    });

    it('does not loop when loopFocus is false', async () => {
      render(() => <CompositeRoot loopFocus={false}>{items(2)}</CompositeRoot>);
      const item1 = screen.getByTestId('1');
      const item2 = screen.getByTestId('2');
      item1.focus();
      flush();
      await press(item1, 'ArrowUp');
      expect(item1).toHaveFocus();
      expect(item1).toHaveAttribute('tabindex', '0');
      await press(item1, 'ArrowDown');
      await press(item2, 'ArrowDown');
      expect(item2).toHaveFocus();
    });

    it('calls onLoop with the indexes when looping', async () => {
      const onLoop = vi.fn((_event, _prev, next) => next);
      render(() => <CompositeRoot onLoop={onLoop}>{items(3)}</CompositeRoot>);
      const item1 = screen.getByTestId('1');
      item1.focus();
      flush();
      await press(item1, 'ArrowUp');
      expect(onLoop).toHaveBeenCalledTimes(1);
      expect(onLoop.mock.calls[0].slice(1, 3)).toEqual([0, 2]);
      expect(screen.getByTestId('3')).toHaveFocus();
    });

    it('skips disabled items', async () => {
      render(() => (
        <CompositeRoot>
          <CompositeItem data-testid="1" />
          <CompositeItem data-testid="2" aria-disabled="true" />
          <CompositeItem data-testid="3" />
        </CompositeRoot>
      ));
      const item1 = screen.getByTestId('1');
      item1.focus();
      flush();
      await press(item1, 'ArrowDown');
      expect(screen.getByTestId('3')).toHaveFocus();
      await press(screen.getByTestId('3'), 'ArrowUp');
      expect(item1).toHaveFocus();
    });

    it('skips disabledIndices and moves the tab stop off a disabled first item', async () => {
      render(() => <CompositeRoot disabledIndices={[0, 2]}>{items(4)}</CompositeRoot>);
      const item2 = screen.getByTestId('2');
      expect(item2).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '-1');
      item2.focus();
      flush();
      await press(item2, 'ArrowDown');
      expect(screen.getByTestId('4')).toHaveFocus();
      await press(screen.getByTestId('4'), 'ArrowDown');
      expect(item2).toHaveFocus();
    });

    describe('orientation', () => {
      it('vertical ignores horizontal arrows', async () => {
        render(() => <CompositeRoot orientation="vertical">{items(3)}</CompositeRoot>);
        const item1 = screen.getByTestId('1');
        item1.focus();
        flush();
        await press(item1, 'ArrowRight');
        expect(item1).toHaveFocus();
        await press(item1, 'ArrowDown');
        expect(screen.getByTestId('2')).toHaveFocus();
      });

      it('horizontal ignores vertical arrows', async () => {
        render(() => <CompositeRoot orientation="horizontal">{items(3)}</CompositeRoot>);
        const item1 = screen.getByTestId('1');
        item1.focus();
        flush();
        await press(item1, 'ArrowDown');
        expect(item1).toHaveFocus();
        await press(item1, 'ArrowRight');
        expect(screen.getByTestId('2')).toHaveFocus();
        await press(screen.getByTestId('2'), 'ArrowLeft');
        expect(item1).toHaveFocus();
      });

      it('swaps the horizontal arrows in RTL', async () => {
        render(() => (
          <DirectionContext value={{ direction: 'rtl' }}>
            <CompositeRoot orientation="horizontal">{items(3)}</CompositeRoot>
          </DirectionContext>
        ));
        const item1 = screen.getByTestId('1');
        item1.focus();
        flush();
        await press(item1, 'ArrowLeft');
        expect(screen.getByTestId('2')).toHaveFocus();
        await press(screen.getByTestId('2'), 'ArrowRight');
        expect(item1).toHaveFocus();
      });
    });

    describe('prop: enableHomeAndEndKeys', () => {
      it('moves to the first and last enabled items', async () => {
        render(() => (
          <CompositeRoot enableHomeAndEndKeys>
            <CompositeItem data-testid="1" aria-disabled="true" />
            <CompositeItem data-testid="2" />
            <CompositeItem data-testid="3" />
            <CompositeItem data-testid="4" />
            <CompositeItem data-testid="5" aria-disabled="true" />
          </CompositeRoot>
        ));
        const item2 = screen.getByTestId('2');
        item2.focus();
        flush();
        await press(item2, 'End');
        expect(screen.getByTestId('4')).toHaveFocus();
        await press(screen.getByTestId('4'), 'Home');
        expect(item2).toHaveFocus();
      });

      it('ignores Home and End by default', async () => {
        render(() => <CompositeRoot>{items(3)}</CompositeRoot>);
        const item1 = screen.getByTestId('1');
        item1.focus();
        flush();
        await press(item1, 'End');
        expect(item1).toHaveFocus();
      });
    });

    it('ignores navigation with a modifier key held unless allowed', async () => {
      render(() => <CompositeRoot modifierKeys={['Shift']}>{items(3)}</CompositeRoot>);
      const item1 = screen.getByTestId('1');
      item1.focus();
      flush();
      await press(item1, 'ArrowDown', { ctrlKey: true });
      expect(item1).toHaveFocus();
      await press(item1, 'ArrowDown', { shiftKey: true });
      expect(screen.getByTestId('2')).toHaveFocus();
    });

    it('keeps the tab stop on the highlighted item when items mount and unmount', async () => {
      const [showFirst, setShowFirst] = createSignal(true, { ownedWrite: true });
      const onMapChange = vi.fn();
      render(() => (
        <CompositeRoot onMapChange={onMapChange}>
          <Show when={showFirst()}>
            <CompositeItem data-testid="0" />
          </Show>
          {items(3)}
        </CompositeRoot>
      ));

      const item2 = screen.getByTestId('2');
      item2.focus();
      flush();
      expect(item2).toHaveAttribute('tabindex', '0');

      setShowFirst(false);
      flush();
      expect(screen.queryByTestId('0')).toBe(null);
      expect(onMapChange.mock.calls.at(-1)![0].size).toBe(3);
      expect(item2).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '-1');

      await press(item2, 'ArrowDown');
      expect(screen.getByTestId('3')).toHaveFocus();

      setShowFirst(true);
      flush();
      expect(onMapChange.mock.calls.at(-1)![0].size).toBe(4);
      const item3 = screen.getByTestId('3');
      expect(item3).toHaveAttribute('tabindex', '0');
      await press(item3, 'ArrowDown');
      expect(screen.getByTestId('0')).toHaveFocus();
    });

    it('moves the tab stop when the highlighted item unmounts', () => {
      const [list, setList] = createSignal([1, 2, 3], { ownedWrite: true });
      render(() => (
        <CompositeRoot>
          <For each={list()}>{(n) => <CompositeItem data-testid={`${n}`} />}</For>
        </CompositeRoot>
      ));
      expect(screen.getByTestId('1')).toHaveAttribute('tabindex', '0');
      setList([2, 3]);
      flush();
      expect(screen.getByTestId('2')).toHaveAttribute('tabindex', '0');
      expect(screen.getByTestId('3')).toHaveAttribute('tabindex', '-1');
    });

    it('focuses items on hover with highlightItemOnHover', () => {
      render(() => <CompositeRoot highlightItemOnHover>{items(3)}</CompositeRoot>);
      const item2 = screen.getByTestId('2');
      fireEvent.mouseMove(item2);
      expect(item2).toHaveFocus();
      expect(item2).toHaveAttribute('tabindex', '0');
    });

    it('stops propagation of handled navigation keys by default', async () => {
      const onKeyDown = vi.fn();
      render(() => (
        <div onKeyDown={onKeyDown}>
          <CompositeRoot>{items(2)}</CompositeRoot>
        </div>
      ));
      const item1 = screen.getByTestId('1');
      item1.focus();
      flush();
      await press(item1, 'ArrowDown');
      expect(onKeyDown).not.toHaveBeenCalled();
      await press(screen.getByTestId('2'), 'a');
      expect(onKeyDown).toHaveBeenCalledTimes(1);
    });
  });

  describe('grid', () => {
    it('uniform 1x1 items', async () => {
      render(() => (
        <CompositeRoot grid={gridNavigation({ cols: 3 })} enableHomeAndEndKeys>
          {items(9)}
        </CompositeRoot>
      ));

      // 1 2 3
      // 4 5 6
      // 7 8 9
      const item = (n: number) => screen.getByTestId(`${n}`);
      item(1).focus();
      flush();

      await press(item(1), 'ArrowDown');
      expect(item(4)).toHaveFocus();
      expect(item(4)).toHaveAttribute('tabindex', '0');

      await press(item(4), 'ArrowRight');
      expect(item(5)).toHaveFocus();

      await press(item(5), 'ArrowDown');
      expect(item(8)).toHaveFocus();

      await press(item(8), 'ArrowLeft');
      expect(item(7)).toHaveFocus();

      await press(item(7), 'ArrowUp');
      expect(item(4)).toHaveFocus();

      await press(item(4), 'End');
      expect(item(9)).toHaveFocus();

      await press(item(9), 'Home');
      expect(item(1)).toHaveFocus();
    });

    it('swaps the horizontal arrows in RTL', async () => {
      render(() => (
        <DirectionContext value={{ direction: 'rtl' }}>
          <CompositeRoot grid={gridNavigation({ cols: 3 })}>{items(9)}</CompositeRoot>
        </DirectionContext>
      ));
      const item = (n: number) => screen.getByTestId(`${n}`);
      item(1).focus();
      flush();
      await press(item(1), 'ArrowLeft');
      expect(item(2)).toHaveFocus();
      await press(item(2), 'ArrowRight');
      expect(item(1)).toHaveFocus();
    });
  });
});
