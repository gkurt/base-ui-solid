// Port of packages/react/src/utils/popups/positioning/useFloating.ts
//
// Solid: runs once. `options` is read lazily (pass getters for values that change), and the result's
// values that upstream recomputes on every render are getters: `x`, `y`, `placement`, `strategy`,
// `middlewareData`, `isPositioned`, `floatingStyles`, and `elements.*`. `refs`, `update` and
// `context` are stable objects, and `context` reads through to the same getters.
// `@floating-ui/react-dom`'s `useFloating` is ported in `./floatingUIReactDOM`.
// `rootStore` is read lazily (it may be a getter): Navigation Menu positions against the active
// trigger's store, which changes while the positioner stays mounted (upstream re-renders with it).
import { createEffect, createMemo, merge, untrack } from 'solid-js';
import { useFloating as usePosition } from './floatingUIReactDOM';
import type { VirtualElement } from '@floating-ui/dom';
import { isElement } from '@floating-ui/utils/dom';
import { signal } from '../../../base-utils/signal';
import type {
  PopupPositioningContext,
  PopupInteractionStore,
  ReferenceType,
  UseFloatingOptions,
  UseFloatingReturn,
} from '../types';

/**
 * Provides data to position a floating element and context to add interactions.
 * The caller supplies the root store, which owns the reference and floating elements.
 * @see https://floating-ui.com/docs/useFloating
 */
export function useBaseUIFloating(
  options: UseFloatingOptions & { rootStore: PopupInteractionStore },
): UseFloatingReturn {
  // Solid: see the file header.
  const store = () => options.rootStore;

  const anchor = () => store().select('anchor');
  const positionerElement = () => store().select('positionerElement');
  const anchorElement = () => store().select('anchorElement');
  const open = () => store().select('open');

  const [positionerAnchor, setPositionerAnchor] = signal<ReferenceType | null>(null);

  const tree = () => store().select('popupTree');
  const popupNodeId = () => store().select('popupNodeId');

  const storeElements = {
    get reference() {
      return anchor();
    },
    get floating() {
      return positionerElement();
    },
  };

  // Solid: the anchor a caller derives (`options.positionReference`), wrapped as
  // `setPositionReference` wraps it, in the same flush as the anchor changes.
  const derivedPositionReference = createMemo(() => {
    const node = options.positionReference?.();
    return node === undefined ? undefined : toPositionReference(node);
  });

  const position = usePosition(
    merge(options, {
      get elements() {
        // Solid: see `options.positionReference`.
        const derivedReference = derivedPositionReference();
        const reference = derivedReference !== undefined ? derivedReference : positionerAnchor();
        return {
          ...storeElements,
          ...(reference && { reference }),
        };
      },
    }),
  );

  const setPositionReference = (node: ReferenceType | null) => {
    const computedPositionReference = toPositionReference(node);
    // Keep the Positioner's anchor in state when the store also has an anchor, so the store's
    // doesn't replace it on future renders.
    setPositionerAnchor(() => computedPositionReference);
    position.refs.setReference(computedPositionReference);
  };

  const refs = {
    ...position.refs,
    setPositionReference,
  };

  // Solid: upstream's context holds the elements of the last render as plain values, and it is
  // read from handlers and effect callbacks (popup tree lookups, hover intent, list navigation).
  // These getters therefore read untracked; reactive code reads the store's element keys instead.
  const contextElements = {
    get reference() {
      return untrack(() => position.elements.reference);
    },
    get floating() {
      return untrack(() => position.elements.floating);
    },
    get domReference() {
      return untrack(anchorElement);
    },
  };

  // Solid: upstream spreads `position`; its values are getters here, so the context reads through.
  const context: PopupPositioningContext = {
    get x() {
      return position.x;
    },
    get y() {
      return position.y;
    },
    get strategy() {
      return position.strategy;
    },
    get placement() {
      return position.placement;
    },
    get middlewareData() {
      return position.middlewareData;
    },
    get isPositioned() {
      return position.isPositioned;
    },
    get floatingStyles() {
      return position.floatingStyles;
    },
    update: position.update,
    get open() {
      return open();
    },
    refs,
    elements: contextElements,
    get rootStore() {
      return untrack(store);
    },
  };

  // Solid: upstream assigns the context after every render. The context is a stable object that
  // reads the latest values, so it is assigned again only when the tree node it belongs to changes.
  createEffect(
    () => ({ currentStore: store(), popupTree: tree(), nodeId: popupNodeId() }),
    ({ currentStore, popupTree, nodeId }) => {
      currentStore.context.positioning = context;

      const node = popupTree?.getNode(nodeId);
      if (node) {
        node.context = context;
      }
    },
  );

  return {
    get x() {
      return position.x;
    },
    get y() {
      return position.y;
    },
    get strategy() {
      return position.strategy;
    },
    get placement() {
      return position.placement;
    },
    get middlewareData() {
      return position.middlewareData;
    },
    get isPositioned() {
      return position.isPositioned;
    },
    get floatingStyles() {
      return position.floatingStyles;
    },
    update: position.update,
    context,
    refs,
    // Solid: the hook's own result is read where upstream reads it during render (e.g. the
    // `keepMounted` `autoUpdate` effect in `useAnchorPositioning`), so these getters are tracked.
    elements: {
      get reference() {
        return position.elements.reference;
      },
      get floating() {
        return position.elements.floating;
      },
      get domReference() {
        return anchorElement();
      },
    },
  } as UseFloatingReturn;
}

/**
 * The position reference `setPositionReference` registers for `node`: an element is wrapped so the
 * Positioner's anchor stays separate from the store's.
 */
function toPositionReference(node: ReferenceType | null): ReferenceType | null {
  return isElement(node)
    ? ({
        getBoundingClientRect: () => node.getBoundingClientRect(),
        getClientRects: () => node.getClientRects(),
        contextElement: node,
      } satisfies VirtualElement)
    : node;
}
