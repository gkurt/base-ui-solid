// Port of packages/react/src/internals/composite/list/useCompositeListItem.ts
// Solid:
// - Parameters are read lazily (getters); `index` is returned as an accessor.
// - The ref runs once per node, so a change of `index`, `metadata`, `label` or `textRef` (upstream:
//   a new ref callback identity) re-registers the node from an effect.
// - Solid never calls a ref with `null`, so the item unregisters its node when it is disposed.
//   `onCleanup` is not allowed in a ref callback (CLEANUP_IN_FORBIDDEN_SCOPE), so it lives in the
//   hook body.
// - Registering from the ref writes no state the element reads: the list publishes indexes from
//   its own flush effect, after mount (see `useCompositeList`).
import { createEffect, onCleanup, untrack, type Accessor } from 'solid-js';
import { signal } from '../../../base-utils/signal';
import { useCompositeListContext } from './CompositeListContext';
import type { CompositeListContextValue } from './CompositeListContext';

export interface UseCompositeListItemParameters<Metadata> {
  /**
   * Whether to guess the initial index from render order, avoiding a re-render after mount for
   * flat lists.
   * @default false
   */
  guess?: boolean | undefined;
  index?: number | undefined;
  label?: string | null | undefined;
  /**
   * Metadata published with the item. Keep object values referentially stable to avoid
   * unnecessarily detaching and reattaching the callback ref.
   */
  metadata?: Metadata | undefined;
  /** Keep the ref object stable to avoid unnecessarily reattaching the item. */
  textRef?: { current: HTMLElement | null } | undefined;
  /** The list to register with, in place of the one provided through `CompositeListContext`. */
  list?: CompositeListContextValue<Metadata> | undefined;
}

interface UseCompositeListItemReturnValue {
  ref: (node: HTMLElement | null) => void;
  index: Accessor<number>;
}

// Solid-only: the items attached to each node, in attachment order (see the re-registration effect).
const attachmentOrder = new WeakMap<Element, Array<(node: HTMLElement | null) => void>>();

interface CompositeListItemHandle {
  element: Element | null;
  /** The index the item renders with: the initial guess, then the last one the list delivered. */
  index: number;
  setIndex: (index: number) => void;
}

/**
 * Used to register a list item and its index (DOM position) in the `CompositeList`.
 */
export function useCompositeListItem<Metadata>(
  params: UseCompositeListItemParameters<Metadata> = {},
): UseCompositeListItemReturnValue {
  const contextList = useCompositeListContext();
  // Solid: the list is read once; upstream's callback ref re-creates when it changes.
  const { register, unregister, guessIndex } = untrack(() => params.list) ?? contextList;

  // Guess the index from the render order. This avoids a re-render after mount for
  // flat lists rendered in DOM order; when the guess is wrong (grouped or out-of-order
  // rendering), the commit flush corrects it before paint.
  // Solid: the body runs once, so no Strict Mode double-invocation guard is needed.
  const [internalIndex, setInternalIndex] = signal<number>(
    untrack(() => params.index == null && params.guess) ? guessIndex() : -1,
  );
  const index = () => params.index ?? internalIndex();

  const handle = createHandle(untrack(internalIndex), setInternalIndex);

  // Deliberately identity-sensitive: nested items sharing one DOM node rely on ref attachment
  // order to decide which registration wins, and republishing from an effect instead would let
  // an inner item's later update silently take ownership from the outer one.
  const attach = (node: HTMLElement | null) => {
    if (handle.element) {
      unregister(handle.element);
    }

    handle.element = node;

    if (node) {
      untrack(() =>
        register(node, {
          metadata: params.metadata ?? null,
          index: params.index ?? null,
          label: params.label,
          textRef: params.textRef,
          setIndex: handle.setIndex,
        }),
      );
    }
  };

  const ref = (node: HTMLElement | null) => {
    const previous = handle.element;
    if (previous && previous !== node) {
      const order = attachmentOrder.get(previous);
      order?.splice(order.indexOf(attach), 1);
    }
    attach(node);
    if (node && previous !== node) {
      let order = attachmentOrder.get(node);
      if (!order) {
        order = [];
        attachmentOrder.set(node, order);
      }
      order.push(attach);
    }
  };

  // Solid: upstream's ref callback changes identity with these values, which detaches and
  // reattaches the node. Re-register the attached node instead; the first run is the ref's own.
  // React reattaches the whole merged ref, so items that attached to the same node after this
  // one (an outer item rendering this one) register again after it and keep their precedence.
  createEffect(
    () => [params.index, params.metadata, params.label, params.textRef],
    () => {
      const node = handle.element as HTMLElement | null;
      if (node) {
        const order = attachmentOrder.get(node) ?? [attach];
        order.slice(Math.max(order.indexOf(attach), 0)).forEach((fn) => fn(node));
      }
    },
    { defer: true },
  );

  // Solid: refs are never called with `null`; detach the node when the item is disposed.
  onCleanup(() => ref(null));

  return { ref, index };
}

function createHandle(
  initialIndex: number,
  setInternalIndex: (index: number) => void,
): CompositeListItemHandle {
  const handle: CompositeListItemHandle = {
    element: null,
    index: initialIndex,
    setIndex(index) {
      // React only bails out of a same-value update eagerly when the fiber has no pending work,
      // so an unchanged index is filtered here to spare the item a render.
      if (handle.index !== index) {
        handle.index = index;
        setInternalIndex(index);
      }
    },
  };
  return handle;
}
