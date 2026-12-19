// Port of packages/react/src/internals/useItemRegistry.test.tsx 
// Solid: a commit is a flush; the snapshots are read from an effect on `items`.
// Dropped: 'publishes every registration under StrictMode double effects' (React StrictMode).
import { expect, describe, it } from 'vitest';
import { createEffect, createSignal, For } from 'solid-js';
import { render, flush } from 'test-utils';
import { useItemRegistry } from './useItemRegistry';

describe('useItemRegistry', () => {
  function Item(props: { id: string; registerItem: (id: string, value: string) => () => void }) {
    createEffect(
      () => props.id,
      (id) => props.registerItem(id, `value-${id}`),
    );
    return null;
  }

  function setup(initialItems: string[]) {
    const snapshots: ReadonlyMap<string, string>[] = [];
    const [items, setItems] = createSignal(initialItems);

    function App() {
      const registry = useItemRegistry<string, string>();
      createEffect(
        () => registry.items,
        (snapshot) => {
          snapshots.push(snapshot);
        },
      );

      return <For each={items()}>{(item) => <Item id={item} registerItem={registry.registerItem} />}</For>;
    }

    render(() => <App />);
    return {
      snapshots,
      setItems(next: string[]) {
        setItems(next);
        flush();
      },
    };
  }

  it('publishes one immutable snapshot for all registrations in a commit', () => {
    const { snapshots, setItems } = setup(['a', 'b', 'c']);

    expect(snapshots.map((snapshot) => Array.from(snapshot.keys()))).toEqual([[], ['a', 'b', 'c']]);
    expect(snapshots[1].get('b')).toBe('value-b');

    setItems(['b', 'd']);

    expect(Array.from(snapshots.at(-1)?.keys() ?? [])).toEqual(['b', 'd']);
    expect(snapshots.at(-1)?.get('d')).toBe('value-d');
    expect(Array.from(snapshots[1].keys())).toEqual(['a', 'b', 'c']);
  });

  it('publishes an empty snapshot once the last item unregisters', () => {
    const { snapshots, setItems } = setup(['a', 'b']);
    expect(Array.from(snapshots[snapshots.length - 1].keys())).toEqual(['a', 'b']);

    setItems([]);

    expect(Array.from(snapshots[snapshots.length - 1].keys())).toEqual([]);
  });
});
