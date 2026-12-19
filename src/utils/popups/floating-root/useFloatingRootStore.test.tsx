// Port of packages/react/src/utils/popups/floating-root/useFloatingRootStore.test.tsx (rewritten
// for Solid). Solid: `setProps` becomes signals. Skipped: 'follows the tree and parent it renders
// in' (context values are read once at setup). Solid-only cases sit after upstream's first.
import { describe, expect, it } from 'vitest';
import { render, flush } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { PopupTreeContext, PopupTreeNode } from '../tree/PopupTree';
import { PopupTreeRegistry } from '../tree/PopupTreeRegistry';
import { useFloatingRootStore } from './useFloatingRootStore';
import type { FloatingRootStore } from './FloatingRootStore';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';

describe('useFloatingRootStore', () => {
  function Test(props: { anchor: Element | null; onStore: (store: FloatingRootStore) => void }) {
    const store = useFloatingRootStore({
      elements: {
        get anchor() {
          return props.anchor;
        },
      },
    });
    props.onStore(store);
    return null;
  }

  it('follows the anchor when it changes after the first render', () => {
    const first = document.createElement('button');
    const second = document.createElement('button');
    let store: FloatingRootStore | undefined;
    const onStore = (value: FloatingRootStore) => {
      store = value;
    };
    const [anchor, setAnchor] = signal<Element>(first);

    render(() => <Test anchor={anchor()} onStore={onStore} />);
    expect(store?.select('anchor')).toBe(first);

    setAnchor(second);
    flush();

    expect(store?.select('anchor')).toBe(second);
    expect(store?.select('anchorElement')).toBe(second);
  });

  it('keeps an anchor cleared by positioning until the anchor or open state changes', () => {
    const anchor = document.createElement('button');
    let store: FloatingRootStore | undefined;
    const [open, setOpen] = signal(true);

    function OpenTest() {
      store = useFloatingRootStore({
        get open() {
          return open();
        },
        elements: { anchor },
      });
      return null;
    }

    render(() => <OpenTest />);
    expect(store?.select('anchorElement')).toBe(anchor);

    store!.clearPositioning();
    flush();
    expect(store?.select('anchorElement')).toBe(null);

    setOpen(false);
    flush();
    expect(store?.select('open')).toBe(false);
    expect(store?.select('anchorElement')).toBe(anchor);
  });

  it('reports open changes through the latest onOpenChange', () => {
    const calls: Array<[string, boolean]> = [];
    const [label, setLabel] = signal('first');
    let store: FloatingRootStore | undefined;

    function CallbackTest() {
      store = useFloatingRootStore({
        onOpenChange(open) {
          calls.push([label(), open]);
        },
      });
      return null;
    }

    render(() => <CallbackTest />);
    setLabel('second');
    flush();
    store!.setOpen(true, createChangeEventDetails(REASONS.triggerPress));

    expect(calls).toEqual([['second', true]]);
  });

  describe('popup tree membership', () => {
    function Membership(props: {
      nodeId: string | undefined;
      onRender: (values: [PopupTreeRegistry | null, string | undefined, string | null]) => void;
    }) {
      const store = useFloatingRootStore({
        get nodeId() {
          return props.nodeId;
        },
      });
      props.onRender([
        store.select('popupTree'),
        store.select('popupNodeId'),
        store.select('popupParentNodeId'),
      ]);
      return null;
    }

    it('reads its tree, node id and parent on the first render', () => {
      const tree = new PopupTreeRegistry();
      const renders: Array<[PopupTreeRegistry | null, string | undefined, string | null]> = [];

      render(() => (
        <PopupTreeContext value={tree}>
          <PopupTreeNode id="parent">
            <Membership nodeId="own" onRender={(values) => renders.push(values)} />
          </PopupTreeNode>
        </PopupTreeContext>
      ));

      expect(renders[0]).toEqual([tree, 'own', 'parent']);
    });

    it('follows a node id that changes after the first render', () => {
      let store: FloatingRootStore | undefined;
      function NodeIdTest(props: { nodeId: string }) {
        store = useFloatingRootStore({
          get nodeId() {
            return props.nodeId;
          },
        });
        return null;
      }
      const [nodeId, setNodeId] = signal('first');

      render(() => <NodeIdTest nodeId={nodeId()} />);
      expect(store?.select('popupNodeId')).toBe('first');

      setNodeId('second');
      flush();

      expect(store?.select('popupNodeId')).toBe('second');
    });

    // Solid: context values are read once at setup, so a rendered Root can't move to another tree
    // and parent in place (remounting would create a new store).
    it.skip('follows the tree and parent it renders in', () => {});
  });
});
