// Port of packages/react/src/utils/popups/tree/PopupTree.test.tsx (rewritten for Solid).
// Solid: components run once, so "keeps it across renders" becomes "children rendered later read
// the same tree".
import { describe, expect, it } from 'vitest';
import { Show } from 'solid-js';
import { render, flush } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import {
  PopupTree,
  PopupTreeNode,
  usePopupNodeId,
  usePopupParentNodeId,
  usePopupTree,
} from './PopupTree';
import { PopupTreeRegistry } from './PopupTreeRegistry';

describe('PopupTree', () => {
  it('provides its own tree and keeps it across renders', () => {
    const seen: Array<PopupTreeRegistry | null> = [];
    function ReadTree(props: { label: string }) {
      seen.push(usePopupTree());
      return <>{props.label}</>;
    }

    const [second, setSecond] = signal(false);
    render(() => (
      <PopupTree>
        <Show when={second()} fallback={<ReadTree label="first" />}>
          <ReadTree label="second" />
        </Show>
      </PopupTree>
    ));
    expect(seen.at(-1)).toBeInstanceOf(PopupTreeRegistry);

    setSecond(true);
    flush();

    expect(seen).toHaveLength(2);
    expect(seen.at(-1)).toBe(seen[0]);
  });

  it('registers a node under its parent node and removes it on unmount', () => {
    let tree: PopupTreeRegistry | null = null;
    let nodeId: string | undefined;
    function Member() {
      tree = usePopupTree();
      nodeId = usePopupNodeId();
      return null;
    }

    const [mounted, setMounted] = signal(true);
    render(() => (
      <PopupTree>
        <PopupTreeNode id="parent">
          <Show when={mounted()}>
            <Member />
          </Show>
        </PopupTreeNode>
      </PopupTree>
    ));

    expect(nodeId).toEqual(expect.any(String));
    expect(tree!.getNode(nodeId)).toEqual({ id: nodeId, parentId: 'parent' });

    setMounted(false);
    flush();

    expect(tree!.getNode(nodeId)).toBeUndefined();
  });

  it('reads null as the parent node id outside a node', () => {
    let parentId: string | null | undefined;
    function Member() {
      parentId = usePopupParentNodeId();
      return null;
    }

    render(() => <Member />);

    expect(parentId).toBe(null);
  });
});
