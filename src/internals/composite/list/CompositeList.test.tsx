// Port of packages/react/src/internals/composite/list/CompositeList.test.tsx
// Solid:
// - `render(() => ...)`; `setProps` and component state become signals; keyed `map` is `<For>`;
//   `ReactDOM.createPortal` is `<Portal>`; `React.memo`/`useRef` have no counterpart (components
//   run once).
// - Refs run once per node. An item whose registration data changes re-registers its node itself
//   (see `useCompositeListItem`), so 're-registers an item when its explicit index changes or is
//   removed' sees no `null`/re-attach ref calls.
// - `{ strict }` render options are dropped (no StrictMode).
// - 'server-side rendering' renders CompositeList.fixtures.tsx on the server (without StrictMode).
// Dropped:
// - 'keeps syncing refs after replacing items under Strict Mode': React StrictMode ref replay.
// - 'does not re-render an item whose index is unchanged when it has pending work': React render
//   counts (`React.memo`, pending fiber work).
// - 'Suspense integration' > 'does not publish an empty registry when an outer boundary
//   repeatedly suspends': React Suspense hides and re-attaches an already-committed tree.
import { expect, vi, describe, it } from 'vitest';
import { createEffect, createSignal, For, onCleanup, Show, untrack } from 'solid-js';
import { Portal } from '@solidjs/web';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { flush, mergeRefs, render, renderToString, screen, waitFor } from 'test-utils';
import { elementsRef as hydratedElementsRef, HydratedList } from './CompositeList.fixtures';
import { signal } from '../../../base-utils/signal';
import { CompositeList, useCompositeList } from './CompositeList';
import { CompositeListContext, useCompositeListContext } from './CompositeListContext';
import { CompositeListModel } from './CompositeListModel';
import { useCompositeListItem } from './useCompositeListItem';

async function act(fn: () => unknown) {
  await fn();
  flush();
  await Promise.resolve();
  flush();
}

describe('<CompositeList />', () => {
  const user = userEvent.setup();

  describe('prop: elementsRef', () => {
    function Item(props: { label?: string; index?: number }) {
      const { ref, index } = useCompositeListItem({
        get index() {
          return props.index;
        },
      });
      return (
        <div ref={ref} data-testid={props.label} data-index={props.label ? index() : undefined}>
          {props.label}
        </div>
      );
    }

    it('cleans up refs on unmount', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const labelsRef = {
        current: [] as Array<string | null>,
      };
      const { unmount } = render(() => (
        <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
          <Item />
          <Item />
          <Item />
        </CompositeList>
      ));

      expect(elementsRef.current).toHaveLength(3);
      expect(labelsRef.current).toHaveLength(3);

      unmount();
      expect(elementsRef.current).toHaveLength(0);
      expect(labelsRef.current).toHaveLength(0);
    });

    it('keeps refs populated for items whose guessed index is already correct', async () => {
      function GuessedItem(props: { label: string }) {
        const { ref } = useCompositeListItem({
          guess: true,
          get label() {
            return props.label;
          },
        });
        return (
          <div ref={ref} data-testid={props.label}>
            {props.label}
          </div>
        );
      }

      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const labelsRef = {
        current: [] as Array<string | null>,
      };

      render(() => (
        <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
          <GuessedItem label="a" />
          <GuessedItem label="b" />
          <GuessedItem label="c" />
        </CompositeList>
      ));

      // A React 18 Strict Mode effect replay empties the arrays without reattaching refs
      // when every guessed index is already correct. The list must repopulate them itself.
      await waitFor(() => {
        expect(elementsRef.current[0]).toBe(screen.getByTestId('a'));
      });
      expect(elementsRef.current[1]).toBe(screen.getByTestId('b'));
      expect(elementsRef.current[2]).toBe(screen.getByTestId('c'));
      expect(labelsRef.current).toEqual(['a', 'b', 'c']);
    });

    it('only publishes maps that are aligned with the element registry', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const snapshots: Array<{
        elements: Array<HTMLElement | null>;
        mapElements: Element[];
      }> = [];
      const [items, setItems] = createSignal(['a', 'b', 'c']);

      function App() {
        return (
          <CompositeList
            elementsRef={elementsRef}
            onMapChange={(map) => {
              snapshots.push({
                elements: [...elementsRef.current],
                mapElements: Array.from(map.keys()),
              });
            }}
          >
            <For each={items()}>{(item) => <Item label={item} />}</For>
          </CompositeList>
        );
      }

      render(() => <App />);

      expect(snapshots).toHaveLength(1);

      await act(() => setItems(['a', 'b', 'c', 'd']));

      expect(snapshots).toHaveLength(2);
      snapshots.forEach((snapshot) => {
        expect(snapshot.elements).toEqual(snapshot.mapElements);
      });
    });

    it('registers explicitly indexed items in their index-addressed slots', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const onMapChange = vi.fn();

      render(() => (
        <CompositeList elementsRef={elementsRef} onMapChange={onMapChange}>
          <Item label="two" index={2} />
          <Item label="zero" index={0} />
          <Item label="one" index={1} />
        </CompositeList>
      ));

      const map = onMapChange.mock.lastCall?.[0] as Map<Element, { index: number }>;
      expect(Array.from(map.values(), (metadata) => metadata.index)).toEqual([0, 1, 2]);
      expect(elementsRef.current).toEqual([
        screen.getByTestId('zero'),
        screen.getByTestId('one'),
        screen.getByTestId('two'),
      ]);
    });

    it.each([
      { name: 'an automatic owner', ownerIndex: undefined, expected: '1' },
      { name: 'an explicitly indexed owner', ownerIndex: 3, expected: '3' },
    ])('gives every item sharing a node its index with $name', async ({ ownerIndex, expected }) => {
      // Solid: `forwardRef` is a `ref` prop.
      function InnerItem(props: { outerIndex: number; ref: (node: HTMLElement | null) => void }) {
        const { ref, index } = useCompositeListItem();
        // The outer ref attaches last, so the outer item owns the node's registration.
        return (
          <div
            ref={mergeRefs(ref, props.ref)}
            data-testid="shared"
            data-inner-index={index()}
            data-outer-index={props.outerIndex}
          />
        );
      }

      function OuterItem(props: { index?: number }) {
        const { ref, index } = useCompositeListItem({
          get index() {
            return props.index;
          },
        });
        return <InnerItem ref={ref} outerIndex={index()} />;
      }

      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <Item label="first" />
          <OuterItem index={ownerIndex} />
        </CompositeList>
      ));

      const shared = screen.getByTestId('shared');
      expect(elementsRef.current[Number(expected)]).toBe(shared);
      expect(shared).toHaveAttribute('data-outer-index', expected);
      expect(shared).toHaveAttribute('data-inner-index', expected);
    });

    it('reserves explicit slots when assigning automatic indexes', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <Item label="automatic one" />
          <Item label="explicit zero" index={0} />
          <Item label="automatic two" />
        </CompositeList>
      ));

      expect(elementsRef.current).toEqual([
        screen.getByTestId('explicit zero'),
        screen.getByTestId('automatic one'),
        screen.getByTestId('automatic two'),
      ]);
      expect(screen.getByTestId('automatic one')).toHaveAttribute('data-index', '1');
      expect(screen.getByTestId('automatic two')).toHaveAttribute('data-index', '2');
    });

    it('does not consume an index guess for an explicitly indexed item', async () => {
      const baselineElementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      function GuessedItem(props: { label: string; index?: number }) {
        const { ref, index } = useCompositeListItem({
          guess: true,
          get index() {
            return props.index;
          },
        });
        // Solid: the component body runs once (upstream: `useRef(index).current`).
        const initialIndex = untrack(index);
        return <div ref={ref} data-testid={props.label} data-initial-index={initialIndex} />;
      }

      render(() => (
        <>
          <CompositeList elementsRef={baselineElementsRef}>
            <GuessedItem label="baseline automatic" />
          </CompositeList>
          <CompositeList elementsRef={elementsRef}>
            <GuessedItem label="explicit" index={1} />
            <GuessedItem label="automatic" />
          </CompositeList>
        </>
      ));

      // React 18 Strict Mode consumes a guess during its discarded render. Compare against
      // the same runtime's baseline to isolate whether the explicit item consumed another.
      expect(screen.getByTestId('automatic').dataset.initialIndex).toBe(
        screen.getByTestId('baseline automatic').dataset.initialIndex,
      );
      expect(elementsRef.current[0]).toBe(screen.getByTestId('automatic'));
      expect(elementsRef.current[1]).toBe(screen.getByTestId('explicit'));
    });

    it('syncs replacement refs without publishing an unchanged map', async () => {
      const firstElementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const secondElementsRef = {
        current: [null, null] as Array<HTMLElement | null>,
      };
      const firstLabelsRef = {
        current: [] as Array<string | null>,
      };
      const secondLabelsRef = {
        current: [null, null] as Array<string | null>,
      };
      const onMapChange = vi.fn();

      function UnstableRefItem() {
        const internalRef = { current: null as HTMLElement | null };
        const { ref } = useCompositeListItem({ label: 'item' });

        return (
          <div
            ref={mergeRefs(ref, (node: HTMLElement | null) => {
              internalRef.current = node;
            })}
            data-testid="item"
          />
        );
      }

      function App() {
        const [useSecondRef, setUseSecondRef] = createSignal(false);
        return (
          <CompositeList
            elementsRef={useSecondRef() ? secondElementsRef : firstElementsRef}
            labelsRef={useSecondRef() ? secondLabelsRef : firstLabelsRef}
            onMapChange={onMapChange}
          >
            <button type="button" onClick={() => setUseSecondRef(true)}>
              Replace ref
            </button>
            <UnstableRefItem />
          </CompositeList>
        );
      }

      render(() => <App />);
      const item = screen.getByTestId('item');
      expect(firstElementsRef.current).toEqual([item]);
      expect(firstLabelsRef.current).toEqual(['item']);
      onMapChange.mockClear();

      await user.click(screen.getByRole('button', { name: 'Replace ref' }));
      flush();

      expect(firstElementsRef.current).toEqual([]);
      expect(firstLabelsRef.current).toEqual([]);
      expect(secondElementsRef.current).toEqual([item]);
      expect(secondLabelsRef.current).toEqual(['item']);
      expect(onMapChange).not.toHaveBeenCalled();
    });

    it('registers a replacement render target', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      function SwitchingItem() {
        const [useButton, setUseButton] = createSignal(false);
        const { ref } = useCompositeListItem();

        return (
          <>
            <button type="button" onClick={() => setUseButton(true)}>
              Replace target
            </button>
            <Show
              when={useButton()}
              fallback={
                <div ref={ref} data-testid="item">
                  item
                </div>
              }
            >
              <button ref={ref} data-testid="item" type="button">
                item
              </button>
            </Show>
          </>
        );
      }

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <SwitchingItem />
        </CompositeList>
      ));
      const initialItem = screen.getByTestId('item');

      await user.click(screen.getByRole('button', { name: 'Replace target' }));
      flush();

      const replacementItem = screen.getByTestId('item');
      expect(replacementItem).not.toBe(initialItem);
      expect(initialItem.isConnected).toBe(false);
      expect(elementsRef.current).toEqual([replacementItem]);
    });

    it('does not register negative explicit indexes', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <Item label="item" index={-1} />
        </CompositeList>
      ));

      expect(elementsRef.current).toHaveLength(0);
      expect(Object.hasOwn(elementsRef.current, '-1')).toBe(false);
    });

    it('updates refs when an item mounts from a nested state update', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      function DeepSection() {
        const [showItem, setShowItem] = createSignal(false);
        return (
          <>
            <button type="button" onClick={() => setShowItem(true)}>
              Add item
            </button>
            <Show when={showItem()}>
              <Item label="nested" />
            </Show>
          </>
        );
      }

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <Item label="first" />
          <DeepSection />
          <Item label="last" />
        </CompositeList>
      ));

      await user.click(screen.getByRole('button', { name: 'Add item' }));
      flush();

      expect(elementsRef.current).toEqual([
        screen.getByTestId('first'),
        screen.getByTestId('nested'),
        screen.getByTestId('last'),
      ]);
    });

    it('updates refs when an item unmounts from a nested state update', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const onMapChange = vi.fn();

      function DeepSection() {
        const [showItem, setShowItem] = createSignal(true);
        return (
          <>
            <button type="button" onClick={() => setShowItem(false)}>
              Remove item
            </button>
            <Show when={showItem()}>
              <Item label="nested" />
            </Show>
          </>
        );
      }

      render(() => (
        <CompositeList elementsRef={elementsRef} onMapChange={onMapChange}>
          <Item label="first" />
          <DeepSection />
          <Item label="last" />
        </CompositeList>
      ));

      expect(elementsRef.current).toHaveLength(3);

      await user.click(screen.getByRole('button', { name: 'Remove item' }));
      flush();

      expect(elementsRef.current).toEqual([
        screen.getByTestId('first'),
        screen.getByTestId('last'),
      ]);
      const map = onMapChange.mock.lastCall?.[0] as Map<Element, unknown>;
      expect(Array.from(map.keys())).toEqual([
        screen.getByTestId('first'),
        screen.getByTestId('last'),
      ]);
      expect(screen.getByTestId('last')).toHaveAttribute('data-index', '1');
    });

    it('assigns correct guessed indexes during the first render', async () => {
      const renderCounts: Record<string, number> = { a: 0, b: 0, c: 0 };
      const initialIndexes: Record<string, number> = {};

      function GuessedItem(props: { label: string }) {
        const { ref, index } = useCompositeListItem({ guess: true });
        renderCounts[props.label] += 1;
        if (!(props.label in initialIndexes)) {
          initialIndexes[props.label] = untrack(index);
        }
        return <div ref={ref} data-testid={props.label} data-index={index()} />;
      }

      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <GuessedItem label="a" />
          <GuessedItem label="b" />
          <GuessedItem label="c" />
        </CompositeList>
      ));

      expect(initialIndexes).toEqual({ a: 0, b: 1, c: 2 });
      expect(renderCounts).toEqual({ a: 1, b: 1, c: 1 });
      expect(elementsRef.current).toEqual([
        screen.getByTestId('a'),
        screen.getByTestId('b'),
        screen.getByTestId('c'),
      ]);
    });

    it('re-registers an item when its explicit index changes or is removed', async () => {
      const refCalls: Array<HTMLElement | null> = [];
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const [index, setIndex] = createSignal<number | undefined>(0);

      function TrackedItem(props: { index?: number }) {
        const { ref, index: itemIndex } = useCompositeListItem({
          guess: true,
          get index() {
            return props.index;
          },
        });
        const trackingRef = (node: HTMLElement | null) => {
          refCalls.push(node);
          ref(node);
        };
        return <div ref={trackingRef} data-testid="tracked" data-index={itemIndex()} />;
      }

      function App() {
        return (
          <CompositeList elementsRef={elementsRef}>
            <TrackedItem index={index()} />
          </CompositeList>
        );
      }

      render(() => <App />);
      const tracked = screen.getByTestId('tracked');
      expect(refCalls).toEqual([tracked]);
      expect(elementsRef.current[0]).toBe(tracked);

      // Moving a controlled item re-registers it at the new slot. The ref identity depends on
      // the registration data, so the element's refs cycle once: registration ownership for a
      // shared node is decided by ref attachment order, which an effect-based republish would
      // escape.
      // Solid: refs run once; the item re-registers its node itself (see the header).
      await act(() => setIndex(2));

      expect(refCalls).toEqual([tracked]);
      expect(screen.getByTestId('tracked')).toHaveAttribute('data-index', '2');
      expect(Object.hasOwn(elementsRef.current, 0)).toBe(false);
      expect(elementsRef.current[2]).toBe(tracked);

      await act(() => setIndex(undefined));

      await waitFor(() => {
        expect(screen.getByTestId('tracked')).toHaveAttribute('data-index', '0');
      });
      expect(refCalls).toEqual([tracked]);
      expect(elementsRef.current).toEqual([tracked]);
    });

    it('resolves an automatic index when the equivalent explicit index is removed', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const [index, setIndex] = createSignal<number | undefined>(0);

      function App() {
        return (
          <CompositeList elementsRef={elementsRef}>
            <Item label="indexed" index={index()} />
          </CompositeList>
        );
      }

      render(() => <App />);
      await act(() => setIndex(undefined));

      await waitFor(() => {
        expect(screen.getByTestId('indexed')).toHaveAttribute('data-index', '0');
      });
    });

    it('does not detach item refs when an index shifts', async () => {
      const refCalls: Array<HTMLElement | null> = [];
      const [items, setItems] = createSignal(['tracked']);

      function TrackedItem() {
        const { ref, index } = useCompositeListItem();
        const trackingRef = (node: HTMLElement | null) => {
          refCalls.push(node);
          ref(node);
        };
        return <div ref={trackingRef} data-testid="tracked" data-index={index()} />;
      }

      function App() {
        const elementsRef = { current: [] as Array<HTMLElement | null> };
        return (
          <CompositeList elementsRef={elementsRef}>
            <For each={items()}>
              {(item) => (item === 'tracked' ? <TrackedItem /> : <Item label={item} />)}
            </For>
          </CompositeList>
        );
      }

      // Strict Mode replays initial refs; production behavior is what the
      // stability contract targets.
      render(() => <App />);
      const tracked = screen.getByTestId('tracked');
      expect(refCalls).toEqual([tracked]);

      await act(() => setItems(['before', 'tracked']));
      await waitFor(() => {
        expect(screen.getByTestId('tracked')).toHaveAttribute('data-index', '1');
      });
      expect(refCalls).toEqual([tracked]);
    });

    it('excludes items detached outside React from the registry', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const onMapChange = vi.fn();
      const [extra, setExtra] = createSignal(false);

      function App() {
        return (
          <CompositeList elementsRef={elementsRef} onMapChange={onMapChange}>
            <div>
              <Item label="a" />
              <Item label="b" />
              <Item label="c" />
            </div>
            <Show when={extra()}>
              <Item label="d" />
            </Show>
          </CompositeList>
        );
      }

      render(() => <App />);

      // Detaching a registered item outside React never fires its ref callback, so it
      // stays registered while disconnected. `compareDocumentPosition` is meaningless
      // for it, and leaving it in would scramble the order of every other item.
      const detached = screen.getByTestId('b');
      detached.remove();

      await act(() => setExtra(true));

      expect(elementsRef.current).toEqual([
        screen.getByTestId('a'),
        screen.getByTestId('c'),
        screen.getByTestId('d'),
      ]);
      const map = onMapChange.mock.lastCall?.[0] as Map<Element, unknown>;
      expect(Array.from(map.keys())).toEqual([
        screen.getByTestId('a'),
        screen.getByTestId('c'),
        screen.getByTestId('d'),
      ]);
    });

    it('skips detached items while verifying order after a move', async () => {
      function App() {
        const elementsRef = { current: [] as Array<HTMLElement | null> };
        return (
          <CompositeList elementsRef={elementsRef}>
            <div data-testid="list">
              <Item label="a" />
              <Item label="b" />
              <Item label="c" />
            </div>
          </CompositeList>
        );
      }

      render(() => <App />);

      const list = screen.getByTestId('list');
      const a = screen.getByTestId('a');
      const c = screen.getByTestId('c');

      // One batch that both detaches a registered item and moves another. The move makes the
      // observer verify order, and the verification walks the detached item, which no longer
      // has a meaningful document position.
      screen.getByTestId('b').remove();
      list.insertBefore(c, a);

      await waitFor(() => {
        flush();
        expect(screen.getByTestId('c')).toHaveAttribute('data-index', '0');
      });
      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '1');
    });

    it('updates the registry when a mounted item stops rendering an element', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      function VanishingItem() {
        // Starts with no element at all, so the item registers nothing until it renders one.
        const [hidden, setHidden] = createSignal(true);
        const { ref, index } = useCompositeListItem({
          get label() {
            return hidden() ? 'hidden' : 'shown';
          },
        });
        return (
          <>
            <button type="button" onClick={() => setHidden((value) => !value)}>
              Toggle element
            </button>
            <Show when={!hidden()}>
              <div ref={ref} data-testid="vanishing" data-index={index()}>
                vanishing
              </div>
            </Show>
          </>
        );
      }

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <VanishingItem />
          <Item label="tail" />
        </CompositeList>
      ));

      expect(elementsRef.current).toEqual([screen.getByTestId('tail')]);

      await user.click(screen.getByRole('button', { name: 'Toggle element' }));
      flush();
      expect(elementsRef.current).toHaveLength(2);

      // The item stays mounted and subscribed while its element detaches, so the next
      // publication reaches a subscriber whose node is gone.
      await user.click(screen.getByRole('button', { name: 'Toggle element' }));
      flush();

      expect(elementsRef.current).toEqual([screen.getByTestId('tail')]);
      expect(screen.getByTestId('tail')).toHaveAttribute('data-index', '0');
    });

    it('updates indexes when a leaf item moves outside React', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <div data-testid="container">
            <Item label="a" />
            <Item label="b" />
            <Item label="c" />
          </div>
        </CompositeList>
      ));

      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '0');

      const container = screen.getByTestId('container');
      container.appendChild(screen.getByTestId('a'));

      await waitFor(() => {
        flush();
        expect(screen.getByTestId('a')).toHaveAttribute('data-index', '2');
      });
      expect(screen.getByTestId('b')).toHaveAttribute('data-index', '0');
      expect(screen.getByTestId('c')).toHaveAttribute('data-index', '1');
      expect(elementsRef.current).toEqual([
        screen.getByTestId('b'),
        screen.getByTestId('c'),
        screen.getByTestId('a'),
      ]);
    });

    it('observes each shared mutation root once', async () => {
      const observe = vi.spyOn(MutationObserver.prototype, 'observe');
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <div data-testid="list">
            <Item label="a" />
            <Item label="b" />
            <Item label="c" />
          </div>
        </CompositeList>
      ));

      const observedRoots = observe.mock.calls.map(([root]) => root);
      observe.mockRestore();
      expect(observedRoots).toEqual([screen.getByTestId('list')]);
    });

    it('keeps the observer when a re-registration leaves the order unchanged', async () => {
      const observe = vi.spyOn(MutationObserver.prototype, 'observe');
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const labelsRef = {
        current: [] as Array<string | null>,
      };
      const [label, setLabel] = createSignal('before');

      function RelabelledItem(props: { label: string; testId: string }) {
        const { ref, index } = useCompositeListItem({
          get label() {
            return props.label;
          },
        });
        return <div ref={ref} data-testid={props.testId} data-index={index()} />;
      }

      function App() {
        return (
          <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
            <div data-testid="list">
              <RelabelledItem testId="a" label={label()} />
              <RelabelledItem testId="b" label="b" />
            </div>
          </CompositeList>
        );
      }

      render(() => <App />);
      expect(labelsRef.current).toEqual(['before', 'b']);
      expect(observe).toHaveBeenCalledTimes(1);

      // A label change re-registers the item, which is a flush without a reorder.
      await act(() => setLabel('after'));
      expect(labelsRef.current).toEqual(['after', 'b']);
      expect(observe).toHaveBeenCalledTimes(1);

      // The retained observer still catches a later move.
      const list = screen.getByTestId('list');
      list.insertBefore(screen.getByTestId('b'), screen.getByTestId('a'));

      await waitFor(() => {
        flush();
        expect(screen.getByTestId('b')).toHaveAttribute('data-index', '0');
      });
      observe.mockRestore();
      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '1');
    });

    it('updates indexes when keyed groups reorder', async () => {
      function App() {
        const [reordered, setReordered] = createSignal(false);
        const elementsRef = { current: [] as Array<HTMLElement | null> };
        const labelsRef = { current: [] as Array<string | null> };
        const groups = () => (reordered() ? ['b', 'a'] : ['a', 'b']);

        return (
          <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
            <button type="button" onClick={() => setReordered(true)}>
              Reorder
            </button>
            <div>
              <For each={groups()}>
                {(group) => (
                  <section>
                    <Item label={group} />
                  </section>
                )}
              </For>
            </div>
          </CompositeList>
        );
      }

      // StrictMode masks the bug: it re-runs the item registration effects when
      // the groups move, which re-sorts the indices even without the fix.
      render(() => <App />);

      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '0');
      expect(screen.getByTestId('b')).toHaveAttribute('data-index', '1');

      await user.click(screen.getByRole('button', { name: 'Reorder' }));

      await waitFor(() => {
        flush();
        expect(screen.getByTestId('b')).toHaveAttribute('data-index', '0');
      });
      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '1');
    });

    it('observes reorders after the list grows from one item', async () => {
      const [items, setItems] = createSignal(['a']);
      function App() {
        const elementsRef = { current: [] as Array<HTMLElement | null> };
        return (
          <CompositeList elementsRef={elementsRef}>
            <For each={items()}>{(item) => <Item label={item} />}</For>
          </CompositeList>
        );
      }

      render(() => <App />);
      await act(() => setItems(['a', 'b']));
      await act(() => setItems(['b', 'a']));

      await waitFor(() => {
        flush();
        expect(screen.getByTestId('b')).toHaveAttribute('data-index', '0');
      });
      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '1');
    });

    it('updates indexes when grouped items reorder alongside unrelated mutations', async () => {
      function App() {
        const elementsRef = { current: [] as Array<HTMLElement | null> };
        const labelsRef = { current: [] as Array<string | null> };

        return (
          <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
            <div data-testid="list">
              <section data-testid="group-a">
                <Item label="a" />
              </section>
              <section data-testid="group-b">
                <Item label="b" />
              </section>
            </div>
          </CompositeList>
        );
      }

      render(() => <App />);

      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '0');
      expect(screen.getByTestId('b')).toHaveAttribute('data-index', '1');

      const list = screen.getByTestId('list');
      const groupA = screen.getByTestId('group-a');
      const groupB = screen.getByTestId('group-b');
      const badge = list.ownerDocument.createElement('span');
      badge.setAttribute('data-testid', 'badge');

      list.insertBefore(groupB, groupA);
      list.appendChild(badge);

      await waitFor(() => {
        flush();
        expect(screen.getByTestId('b')).toHaveAttribute('data-index', '0');
      });
      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '1');
      expect(screen.getByTestId('badge')).toBeInTheDocument();
    });

    it('ignores mutations for unrelated leaf nodes', async () => {
      function App(props: { onMapChange: (map: Map<Element, unknown>) => void }) {
        const elementsRef = { current: [] as Array<HTMLElement | null> };
        const labelsRef = { current: [] as Array<string | null> };

        return (
          <CompositeList
            elementsRef={elementsRef}
            labelsRef={labelsRef}
            onMapChange={props.onMapChange}
          >
            <button type="button" onClick={() => screen.getByTestId('badge').remove()}>
              Remove badge
            </button>
            <div data-testid="list">
              <Item label="a" />
              <span data-testid="badge" />
              <Item label="b" />
            </div>
          </CompositeList>
        );
      }

      const onMapChange = vi.fn();
      render(() => <App onMapChange={onMapChange} />);

      await waitFor(() => {
        expect(screen.getByTestId('b')).toHaveAttribute('data-index', '1');
      });
      onMapChange.mockClear();

      await user.click(screen.getByRole('button', { name: 'Remove badge' }));

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('badge')).toBe(null);
      });
      expect(onMapChange).not.toHaveBeenCalled();
    });

    it('registers items that sit across a shadow boundary', async () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const shadowContainer = document.createElement('div');
      host.attachShadow({ mode: 'open' }).appendChild(shadowContainer);

      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      try {
        // No ancestor can `contain` both items, so the pair has no common root to observe.
        // Registration still has to hold.
        const { unmount } = render(() => (
          <CompositeList elementsRef={elementsRef}>
            <Item label="light" />
            <Portal mount={shadowContainer}>
              <Item label="shadow" />
            </Portal>
          </CompositeList>
        ));

        const shadowItem = shadowContainer.querySelector('[data-testid="shadow"]');
        expect(shadowItem).not.toBe(null);
        expect(elementsRef.current).toHaveLength(2);
        expect(elementsRef.current).toContain(screen.getByTestId('light'));
        expect(elementsRef.current).toContain(shadowItem);

        unmount();
        expect(elementsRef.current).toHaveLength(0);
      } finally {
        host.remove();
      }
    });
  });

  describe('prop: labelsRef', () => {
    function LabelledItem(props: {
      testId: string;
      label?: string | null;
      text?: string;
      useTextRef?: boolean;
    }) {
      const textRef = { current: null as HTMLElement | null };
      const { ref } = useCompositeListItem({
        get label() {
          return props.label;
        },
        textRef: props.useTextRef ? textRef : undefined,
      });
      return (
        <div ref={ref} data-testid={props.testId}>
          <span
            ref={
              props.useTextRef
                ? (el: HTMLElement) => {
                    textRef.current = el;
                  }
                : undefined
            }
          >
            {props.text}
          </span>
          {props.useTextRef ? '-ignored' : ''}
        </div>
      );
    }

    it('resolves each label source', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const labelsRef = {
        current: [] as Array<string | null>,
      };

      render(() => (
        <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
          <LabelledItem testId="explicit" label="explicit label" text="ignored" />
          {/* An explicit `null` means "no label", and must not fall back to the text. */}
          <LabelledItem testId="null-label" label={null} text="not a label" />
          <LabelledItem testId="text-ref" useTextRef text="from text ref" />
          <LabelledItem testId="element-text" text="from element" />
        </CompositeList>
      ));

      expect(labelsRef.current).toEqual(['explicit label', null, 'from text ref', 'from element']);
    });

    it('drops label slots for items that unmount', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const labelsRef = {
        current: [] as Array<string | null>,
      };
      const [items, setItems] = createSignal(['a', 'b', 'c']);

      function App() {
        return (
          <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
            <For each={items()}>{(item) => <LabelledItem testId={item} label={item} />}</For>
          </CompositeList>
        );
      }

      render(() => <App />);
      expect(labelsRef.current).toEqual(['a', 'b', 'c']);

      await act(() => setItems(['a']));
      expect(labelsRef.current).toEqual(['a']);
    });

    it('updates the label of a mounted item', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const labelsRef = {
        current: [] as Array<string | null>,
      };
      const [label, setLabel] = createSignal('before');
      function App() {
        return (
          <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
            <LabelledItem testId="item" label={label()} />
          </CompositeList>
        );
      }

      render(() => <App />);
      expect(labelsRef.current).toEqual(['before']);

      await act(() => setLabel('after'));

      expect(labelsRef.current).toEqual(['after']);
    });
  });

  describe('prop: onMapChange', () => {
    it('publishes item metadata alongside the index', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const onMapChange = vi.fn();

      function MetadataItem(props: { testId: string; kind: string }) {
        const { ref } = useCompositeListItem({
          get metadata() {
            return { kind: props.kind };
          },
        });
        return <div ref={ref} data-testid={props.testId} />;
      }

      render(() => (
        <CompositeList elementsRef={elementsRef} onMapChange={onMapChange}>
          <MetadataItem testId="first" kind="alpha" />
          <MetadataItem testId="second" kind="beta" />
        </CompositeList>
      ));

      const map = onMapChange.mock.lastCall?.[0] as Map<Element, { kind: string; index: number }>;
      expect(map.get(screen.getByTestId('first'))).toEqual({ kind: 'alpha', index: 0 });
      expect(map.get(screen.getByTestId('second'))).toEqual({ kind: 'beta', index: 1 });
    });
  });

  describe('server-side rendering', () => {
    it('hydrates a server-rendered list without a mismatch under Strict Mode', async () => {
      const { hydrate, warnings } = await renderToString(HydratedList);
      expect(warnings).toEqual([]);
      expect(screen.getByTestId('a')).toHaveAttribute('data-index', '-1');
      expect(screen.getByTestId('b')).toHaveAttribute('data-index', '-1');

      hydrate();

      await waitFor(() => {
        expect(screen.getByTestId('a')).toHaveAttribute('data-index', '0');
      });
      expect(screen.getByTestId('b')).toHaveAttribute('data-index', '1');
      expect(hydratedElementsRef.current).toEqual([
        screen.getByTestId('a'),
        screen.getByTestId('b'),
      ]);
    });
  });

  describe('useCompositeList', () => {
    it('lets a consumer provide the context itself', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const onMapChange = vi.fn();

      function Item(props: { label: string }) {
        const { ref, index } = useCompositeListItem();
        return <div ref={ref} data-testid={props.label} data-index={index()} />;
      }

      function List(props: { children: JSX.Element }) {
        const context = useCompositeList({ elementsRef, onMapChange });
        return <CompositeListContext value={context}>{props.children}</CompositeListContext>;
      }

      const { unmount } = render(() => (
        <List>
          <Item label="a" />
          <Item label="b" />
        </List>
      ));

      expect(elementsRef.current).toEqual([screen.getByTestId('a'), screen.getByTestId('b')]);
      expect(screen.getByTestId('b')).toHaveAttribute('data-index', '1');
      const map = onMapChange.mock.lastCall?.[0] as Map<Element, { index: number }>;
      expect(Array.from(map.values(), (metadata) => metadata.index)).toEqual([0, 1]);

      unmount();
      expect(elementsRef.current).toHaveLength(0);
    });
  });

  describe('subscribeMapChange', () => {
    it('notifies subscribers before onMapChange', async () => {
      const calls: string[] = [];
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };

      function Subscriber() {
        const { subscribeMapChange } = useCompositeListContext();
        // Solid: subscribes at setup (upstream: a layout effect).
        onCleanup(
          subscribeMapChange((map) => {
            calls.push(`subscriber:${map.size}`);
          }),
        );
        return null;
      }

      function Item() {
        const { ref } = useCompositeListItem();
        return <div ref={ref} />;
      }

      render(() => (
        <CompositeList
          elementsRef={elementsRef}
          onMapChange={(map) => {
            calls.push(`onMapChange:${map.size}`);
          }}
        >
          <Subscriber />
          <Item />
          <Item />
        </CompositeList>
      ));

      expect(calls).toEqual(['subscriber:2', 'onMapChange:2']);
    });
  });

  describe('CompositeListModel', () => {
    it('lets an owner drive the list and items register without a provider', async () => {
      const elementsRef = {
        current: [] as Array<HTMLElement | null>,
      };
      const [items, setItems] = createSignal(['a', 'c']);
      let list!: CompositeListModel<unknown>;

      function Item(props: { label: string }) {
        const { ref, index } = useCompositeListItem({ guess: true, list: list.context });
        return <div ref={ref} data-testid={props.label} data-index={index()} />;
      }

      function Owner(props: { children: JSX.Element }) {
        // Solid: `useReducer` re-render -> a version signal the flush effect tracks.
        const [version, setVersion] = signal(0);
        list = new CompositeListModel<unknown>({
          elementsRef,
          requestFlush: () => setVersion((count) => count + 1),
        });

        createEffect(version, () => {
          if (list.dirty) {
            list.flush();
          }
        });

        return props.children;
      }

      function App() {
        return (
          <Owner>
            <For each={items()}>{(item) => <Item label={item} />}</For>
          </Owner>
        );
      }

      render(() => <App />);
      expect(elementsRef.current).toEqual([screen.getByTestId('a'), screen.getByTestId('c')]);

      await act(() => setItems(['a', 'b', 'c']));

      expect(elementsRef.current).toEqual([
        screen.getByTestId('a'),
        screen.getByTestId('b'),
        screen.getByTestId('c'),
      ]);
      expect(screen.getByTestId('c')).toHaveAttribute('data-index', '2');
    });

    it('publishes an empty list once and settles it on later flushes', async () => {
      const onMapChange = vi.fn();

      function Item() {
        const { ref } = useCompositeListItem();
        return <div ref={ref} data-testid="item" />;
      }

      const [state, setState] = createSignal<{
        elementsRef: { current: Array<HTMLElement | null> };
        withItem: boolean;
      }>({ elementsRef: { current: [] }, withItem: false });

      function App() {
        return (
          <CompositeList elementsRef={state().elementsRef} onMapChange={onMapChange}>
            <Show when={state().withItem}>
              <Item />
            </Show>
          </CompositeList>
        );
      }

      render(() => <App />);
      expect(onMapChange).toHaveBeenCalledTimes(1);
      expect(onMapChange.mock.lastCall?.[0].size).toBe(0);

      // A replaced ref flushes the list again while it is still empty.
      const elementsRef = { current: [] as Array<HTMLElement | null> };
      await act(() => setState({ elementsRef, withItem: false }));
      expect(onMapChange).toHaveBeenCalledTimes(1);

      await act(() => setState({ elementsRef, withItem: true }));
      expect(elementsRef.current).toEqual([screen.getByTestId('item')]);

      await act(() => setState({ elementsRef, withItem: false }));
      expect(elementsRef.current).toEqual([]);
      expect(onMapChange.mock.lastCall?.[0].size).toBe(0);
      expect(onMapChange).toHaveBeenCalledTimes(3);
    });

    it('empties a replacement ref that arrives with content while the list is empty', async () => {
      const [ref, setRef] = createSignal<{ current: Array<HTMLElement | null> }>({ current: [] });
      function App() {
        return <CompositeList elementsRef={ref()}>{null}</CompositeList>;
      }

      render(() => <App />);

      const stale = document.createElement('div');
      const elementsRef = { current: [stale] as Array<HTMLElement | null> };
      await act(() => setRef(elementsRef));

      expect(elementsRef.current).toEqual([]);
    });
  });

  describe('without a parent list', () => {
    it('keeps items that are not wrapped in a list inert', async () => {
      function OrphanItem(props: { testId: string; guess?: boolean }) {
        const { ref, index } = useCompositeListItem({ guess: props.guess });
        return <div ref={ref} data-testid={props.testId} data-index={index()} />;
      }

      const { unmount } = render(() => (
        <>
          <OrphanItem testId="orphan" />
          <OrphanItem testId="guessing" guess />
          <OrphanItem testId="guessing-again" guess />
        </>
      ));

      // The default context no-ops keep stray items inert rather than throwing, and guesses
      // must not come from a counter shared by every item rendered outside a list.
      expect(screen.getByTestId('orphan')).toHaveAttribute('data-index', '-1');
      expect(screen.getByTestId('guessing')).toHaveAttribute('data-index', '-1');
      expect(screen.getByTestId('guessing-again')).toHaveAttribute('data-index', '-1');
      expect(() => unmount()).not.toThrow();
    });
  });
});
