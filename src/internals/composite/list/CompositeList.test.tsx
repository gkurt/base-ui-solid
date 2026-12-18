// Port of packages/react/src/internals/composite/list/CompositeList.test.tsx (rewritten for Solid
// rendering: the same behaviours, covered with Solid components). Strict Mode, Suspense and SSR
// cases are React-only and not ported.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, For, Show, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render, screen, flush, waitFor } from 'test-utils';
import { CompositeList } from './CompositeList';
import { useCompositeListContext } from './CompositeListContext';
import { CompositeListModel } from './CompositeListModel';
import { useCompositeListItem } from './useCompositeListItem';

function newElementsRef() {
  return { current: [] as Array<HTMLElement | null> };
}

function newLabelsRef() {
  return { current: [] as Array<string | null> };
}

describe('<CompositeList />', () => {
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

    it('cleans up refs on unmount', () => {
      const elementsRef = newElementsRef();
      const labelsRef = newLabelsRef();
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

    it('indexes items by DOM order', () => {
      const elementsRef = newElementsRef();
      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <Item label="a" />
          <div>
            <Item label="b" />
            <span>
              <Item label="c" />
            </span>
          </div>
          <Item label="d" />
        </CompositeList>
      ));

      expect(['a', 'b', 'c', 'd'].map((l) => screen.getByTestId(l).dataset.index)).toEqual([
        '0',
        '1',
        '2',
        '3',
      ]);
      expect(elementsRef.current).toEqual(['a', 'b', 'c', 'd'].map((l) => screen.getByTestId(l)));
    });

    it('assigns correct guessed indexes during the first render', () => {
      const initialIndexes: number[] = [];
      function GuessedItem(props: { label: string }) {
        const { ref, index } = useCompositeListItem({ guess: true });
        initialIndexes.push(index());
        return <div ref={ref} data-testid={props.label} data-index={index()} />;
      }

      render(() => (
        <CompositeList elementsRef={newElementsRef()}>
          <GuessedItem label="a" />
          <GuessedItem label="b" />
          <GuessedItem label="c" />
        </CompositeList>
      ));

      expect(initialIndexes).toEqual([0, 1, 2]);
      expect(screen.getByTestId('c')).toHaveAttribute('data-index', '2');
    });

    it('registers explicitly indexed items in their index-addressed slots', () => {
      const elementsRef = newElementsRef();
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
    ])('gives every item sharing a node its index with $name', ({ ownerIndex, expected }) => {
      function InnerItem(props: { outerIndex: number; ref: (node: HTMLElement) => void }) {
        const { ref, index } = useCompositeListItem();
        // The outer ref attaches last, so the outer item owns the node's registration.
        return (
          <div
            ref={[ref, props.ref]}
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

      const elementsRef = newElementsRef();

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

    it('reserves explicit slots when assigning automatic indexes', () => {
      const elementsRef = newElementsRef();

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

    it('does not register negative explicit indexes', () => {
      const elementsRef = newElementsRef();
      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <Item label="negative" index={-1} />
          <Item label="automatic" />
        </CompositeList>
      ));
      expect(elementsRef.current).toEqual([screen.getByTestId('automatic')]);
    });

    it('updates refs when items mount and unmount', () => {
      const elementsRef = newElementsRef();
      const [showMiddle, setShowMiddle] = createSignal(false, { ownedWrite: true });
      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <Item label="a" />
          <Show when={showMiddle()}>
            <Item label="b" />
          </Show>
          <Item label="c" />
        </CompositeList>
      ));

      expect(elementsRef.current).toEqual([screen.getByTestId('a'), screen.getByTestId('c')]);
      expect(screen.getByTestId('c')).toHaveAttribute('data-index', '1');

      setShowMiddle(true);
      flush();
      expect(elementsRef.current).toEqual(['a', 'b', 'c'].map((l) => screen.getByTestId(l)));
      expect(screen.getByTestId('b')).toHaveAttribute('data-index', '1');
      expect(screen.getByTestId('c')).toHaveAttribute('data-index', '2');

      setShowMiddle(false);
      flush();
      expect(elementsRef.current).toEqual([screen.getByTestId('a'), screen.getByTestId('c')]);
      expect(screen.getByTestId('c')).toHaveAttribute('data-index', '1');
    });

    it('re-registers an item when its explicit index changes or is removed', () => {
      const elementsRef = newElementsRef();
      const [index, setIndex] = createSignal<number | undefined>(0, { ownedWrite: true });

      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <Item label="tracked" index={index()} />
        </CompositeList>
      ));
      const tracked = screen.getByTestId('tracked');
      expect(elementsRef.current[0]).toBe(tracked);

      setIndex(2);
      flush();
      expect(tracked).toHaveAttribute('data-index', '2');
      expect(Object.hasOwn(elementsRef.current, 0)).toBe(false);
      expect(elementsRef.current[2]).toBe(tracked);

      setIndex(undefined);
      flush();
      expect(tracked).toHaveAttribute('data-index', '0');
      expect(elementsRef.current).toEqual([tracked]);
    });

    it('updates indexes when keyed items reorder', () => {
      const elementsRef = newElementsRef();
      const [list, setList] = createSignal(['a', 'b', 'c'], { ownedWrite: true });
      render(() => (
        <CompositeList elementsRef={elementsRef}>
          <For each={list()}>{(label) => <Item label={label} />}</For>
        </CompositeList>
      ));

      setList(['c', 'a', 'b']);
      flush();
      return waitFor(() => {
        expect(screen.getByTestId('c')).toHaveAttribute('data-index', '0');
        expect(screen.getByTestId('a')).toHaveAttribute('data-index', '1');
        expect(screen.getByTestId('b')).toHaveAttribute('data-index', '2');
      });
    });

    it('updates indexes when a leaf item moves outside Solid', async () => {
      const elementsRef = newElementsRef();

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
          <span ref={(el) => (textRef.current = el)}>{props.text}</span>
          {props.useTextRef ? '-ignored' : ''}
        </div>
      );
    }

    it('resolves each label source', () => {
      const labelsRef = newLabelsRef();

      render(() => (
        <CompositeList elementsRef={newElementsRef()} labelsRef={labelsRef}>
          <LabelledItem testId="explicit" label="explicit label" text="ignored" />
          {/* An explicit `null` means "no label", and must not fall back to the text. */}
          <LabelledItem testId="null-label" label={null} text="not a label" />
          <LabelledItem testId="text-ref" useTextRef text="from text ref" />
          <LabelledItem testId="element-text" text="from element" />
        </CompositeList>
      ));

      expect(labelsRef.current).toEqual(['explicit label', null, 'from text ref', 'from element']);
    });

    it('drops label slots for items that unmount', () => {
      const labelsRef = newLabelsRef();
      const [items, setItems] = createSignal(['a', 'b', 'c'], { ownedWrite: true });

      render(() => (
        <CompositeList elementsRef={newElementsRef()} labelsRef={labelsRef}>
          <For each={items()}>{(item) => <LabelledItem testId={item} label={item} />}</For>
        </CompositeList>
      ));
      expect(labelsRef.current).toEqual(['a', 'b', 'c']);

      setItems(['a']);
      flush();
      expect(labelsRef.current).toEqual(['a']);
    });

    it('updates the label of a mounted item', () => {
      const labelsRef = newLabelsRef();
      const [label, setLabel] = createSignal('before', { ownedWrite: true });

      render(() => (
        <CompositeList elementsRef={newElementsRef()} labelsRef={labelsRef}>
          <LabelledItem testId="item" label={label()} />
        </CompositeList>
      ));
      expect(labelsRef.current).toEqual(['before']);

      setLabel('after');
      flush();
      expect(labelsRef.current).toEqual(['after']);
    });
  });

  describe('prop: onMapChange', () => {
    it('publishes item metadata alongside the index', () => {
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
        <CompositeList elementsRef={newElementsRef()} onMapChange={onMapChange}>
          <MetadataItem testId="first" kind="alpha" />
          <MetadataItem testId="second" kind="beta" />
        </CompositeList>
      ));

      const map = onMapChange.mock.lastCall?.[0] as Map<Element, { kind: string; index: number }>;
      expect(map.get(screen.getByTestId('first'))).toEqual({ kind: 'alpha', index: 0 });
      expect(map.get(screen.getByTestId('second'))).toEqual({ kind: 'beta', index: 1 });
    });
  });

  describe('subscribeMapChange', () => {
    it('notifies subscribers before onMapChange', () => {
      const calls: string[] = [];

      function Subscriber() {
        const { subscribeMapChange } = useCompositeListContext();
        const unsubscribe = subscribeMapChange((map) => {
          calls.push(`subscriber:${map.size}`);
        });
        onSettled(() => unsubscribe);
        return null;
      }

      function Item() {
        const { ref } = useCompositeListItem();
        return <div ref={ref} />;
      }

      render(() => (
        <CompositeList
          elementsRef={newElementsRef()}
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
    it('publishes an empty list once and settles it on later flushes', () => {
      const onMapChange = vi.fn();

      function Item() {
        const { ref } = useCompositeListItem();
        return <div ref={ref} data-testid="item" />;
      }

      const [withItem, setWithItem] = createSignal(false, { ownedWrite: true });
      const elementsRef = newElementsRef();
      render(() => (
        <CompositeList elementsRef={elementsRef} onMapChange={onMapChange}>
          <Show when={withItem()}>
            <Item />
          </Show>
        </CompositeList>
      ));
      expect(onMapChange).toHaveBeenCalledTimes(1);
      expect(onMapChange.mock.lastCall?.[0].size).toBe(0);

      setWithItem(true);
      flush();
      expect(elementsRef.current).toEqual([screen.getByTestId('item')]);

      setWithItem(false);
      flush();
      expect(elementsRef.current).toEqual([]);
      expect(onMapChange.mock.lastCall?.[0].size).toBe(0);
      expect(onMapChange).toHaveBeenCalledTimes(3);
    });

    it('lets an owner drive the list directly', () => {
      const elementsRef = newElementsRef();
      const requestFlush = vi.fn();
      const list = new CompositeListModel<unknown>({ elementsRef, requestFlush });
      const a = document.createElement('div');
      const b = document.createElement('div');
      document.body.append(a, b);
      const setIndexA = vi.fn();
      const setIndexB = vi.fn();
      const registration = { metadata: null, index: null, label: undefined, textRef: undefined };

      list.context.register(b, { ...registration, setIndex: setIndexB });
      list.context.register(a, { ...registration, setIndex: setIndexA });
      // The list starts dirty, so mount registrations do not request a flush.
      expect(requestFlush).not.toHaveBeenCalled();
      list.flush();
      expect(elementsRef.current).toEqual([a, b]);
      expect(setIndexA).toHaveBeenCalledWith(0);
      expect(setIndexB).toHaveBeenCalledWith(1);

      list.context.unregister(a);
      expect(requestFlush).toHaveBeenCalledTimes(1);
      list.flush();
      expect(elementsRef.current).toEqual([b]);
      list.dispose();
      a.remove();
      b.remove();
    });
  });

  describe('without a parent list', () => {
    it('keeps items that are not wrapped in a list inert', () => {
      function OrphanItem(props: { testId: string; guess?: boolean }) {
        const { ref, index } = useCompositeListItem({ guess: props.guess });
        return <div ref={ref} data-testid={props.testId} data-index={index()} />;
      }

      const { unmount } = render(
        (): JSX.Element => (
          <>
            <OrphanItem testId="orphan" />
            <OrphanItem testId="guessing" guess />
            <OrphanItem testId="guessing-again" guess />
          </>
        ),
      );

      expect(screen.getByTestId('orphan')).toHaveAttribute('data-index', '-1');
      expect(screen.getByTestId('guessing')).toHaveAttribute('data-index', '-1');
      expect(screen.getByTestId('guessing-again')).toHaveAttribute('data-index', '-1');
      expect(() => unmount()).not.toThrow();
    });
  });
});
