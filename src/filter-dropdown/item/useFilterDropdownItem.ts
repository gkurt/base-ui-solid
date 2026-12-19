// Port of packages/react/src/filter-dropdown/item/useFilterDropdownItem.ts
//
// Solid:
// - The parameters are getters; `context` is read once (the owning dropdown is fixed for a mounted
//   item). `visible` is an accessor.
// - Upstream reads the item's text from its React `children` (or its `render` element) while the
//   item is filtered out (`childrenText`), and re-registers when they change. Reading a Solid
//   `children` getter creates its DOM (and runs any components in it), so a mounted item's text
//   changes are observed on the element with a `MutationObserver` (upstream: an effect on
//   `children`/`render`), and the children (or the element a `render` function returns) are only
//   evaluated, detached, while the item renders nothing, and only when the element last rendered
//   plain text: upstream's `childrenText` reads no further than host elements' children, so
//   component children (which Solid would have to run again) count as no text there either.
// - Solid never calls refs with `null`, so a filtered-out item's element is recognized by
//   `isConnected` (see PORTING.md).
import { createEffect, createMemo, onCleanup, untrack, type Accessor } from 'solid-js';
import { signal } from '../../base-utils/signal';
import { useFilterDropdownItemContext } from '../root/FilterDropdownRootContext';
import type { FilterDropdownItemContext } from '../root/FilterDropdownRootContext';
import { useFilterDropdownGroupContext } from '../group/FilterDropdownGroupContext';
import { DETACHED_OWNER, selectors } from '../store';

/**
 * Text of the rendered children, for when the element is filtered out and has no DOM node.
 * Solid: children resolve to strings, DOM nodes, arrays or accessors rather than React elements.
 */
function childrenText(children: unknown): string {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(childrenText).join('');
  }
  if (typeof Node !== 'undefined' && children instanceof Node) {
    return children.textContent ?? '';
  }
  if (typeof children === 'function') {
    return childrenText((children as () => unknown)());
  }
  return '';
}

// Solid: the DOM nodes among evaluated children, observed while the item is filtered out.
function collectNodes(children: unknown, nodes: Node[]) {
  if (Array.isArray(children)) {
    children.forEach((child) => collectNodes(child, nodes));
  } else if (typeof Node !== 'undefined' && children instanceof Node) {
    nodes.push(children);
  }
}

export interface UseFilterDropdownItemParameters {
  /**
   * A text representation of the item used for filtering. Falls back to the rendered text.
   */
  label?: string | undefined;
  /**
   * Keeps the nearest group visible while this filtered-out item must remain mounted.
   */
  retainGroup?: boolean | undefined;
  /**
   * The item's children, read while the item is filtered out so a changed label re-registers
   * against the active query.
   */
  children?: unknown;
  /**
   * The item's `render` prop, read like `children` since its element can carry the text.
   */
  render?: unknown;
  /**
   * The dropdown that owns this item, when it isn't the nearest one. A filterable submenu's
   * trigger sits inside its own submenu's root but belongs to the enclosing list.
   */
  context?: FilterDropdownItemContext | null | undefined;
}

export interface UseFilterDropdownItemReturnValue {
  /**
   * Whether the item matches the current query and should render.
   */
  visible: Accessor<boolean>;
  /**
   * Ref for the rendered element, used to read its text when no `label` is given.
   */
  ref: (element: HTMLElement | null) => void;
}

/**
 * Registers an item with the enclosing filter root and reports whether the query keeps it.
 *
 * The item renders once before it is registered so its rendered text can be read and cached: a
 * popup can open with a query that already excludes the item, and a hidden item has no text left
 * to match against.
 *
 * @internal
 */
export function useFilterDropdownItem(
  params: UseFilterDropdownItemParameters,
): UseFilterDropdownItemReturnValue {
  const context = untrack(() => params.context);

  const nearestContext = useFilterDropdownItemContext(context !== undefined);
  const groupContext = useFilterDropdownGroupContext();

  const owner = context === undefined ? nearestContext : context;
  const { registerItem, store } = owner ?? DETACHED_OWNER;
  const registerGroupItem = groupContext?.registerItem;

  const itemId = Symbol('filter-dropdown-item');
  const elementRef = { current: null as HTMLElement | null };
  const registeredTextRef = { current: undefined as string | undefined };

  const matched = () => selectors.isItemVisible(store.state, itemId);

  // An initial item is visible before registration (`visibleItemIds` is null), so start
  // registered and skip the mount re-render. A late item under an active filter starts
  // unregistered and renders once so its DOM text can be captured.
  const [registered, setRegistered] = signal(untrack(matched));

  // Solid: the element while it is rendered (a filtered-out item's element is detached).
  function mountedElement() {
    const element = elementRef.current;
    return element?.isConnected ? element : null;
  }

  function resolveText() {
    const label = untrack(() => params.label);
    if (label != null) {
      return label;
    }
    const element = mountedElement();
    if (element !== null) {
      return element.textContent ?? '';
    }
    // A filtered-out item has no DOM node left, so the cached text stands in for it.
    return registeredTextRef.current ?? '';
  }

  function register() {
    const label = untrack(() => params.label);
    return registerItem(itemId, {
      getText() {
        // A mounted item reports what it renders now, even nothing, since a descendant can change
        // its text without the item re-rendering. A filtered-out item falls back to the cached
        // text.
        const element = mountedElement();
        if (label == null && element) {
          registeredTextRef.current = element.textContent ?? '';
        }
        return registeredTextRef.current;
      },
    });
  }

  createEffect(
    () => params.label,
    () => {
      const text = resolveText();
      if (text) {
        registeredTextRef.current = text;
      }
      const unregister = register();
      setRegistered(true);
      return unregister;
    },
  );

  createEffect(
    () => params.retainGroup ?? false,
    (retainGroup) => registerGroupItem?.(itemId, retainGroup),
  );

  // Re-register when the item's text changes, so the active query runs again.
  function handleTextChange() {
    const text = resolveText();
    if (text !== registeredTextRef.current) {
      registeredTextRef.current = text;
      void register();
    }
  }

  // Solid: the children (or, without children, the element a `render` function returns) while
  // the item renders nothing; `undefined` while it is rendered. Evaluated detached, and only then,
  // since reading them creates their DOM.
  const filteredOutChildren = createMemo(() => {
    if (!registered() || matched() || params.label != null) {
      return undefined;
    }
    // The element it last rendered (detached now) tells whether its content was plain text.
    const lastElement = elementRef.current;
    if (
      lastElement === null ||
      !Array.from(lastElement.childNodes).every((node) => node.nodeType === Node.TEXT_NODE)
    ) {
      return undefined;
    }
    const children = params.children;
    if (children != null) {
      return { children };
    }
    const render = params.render;
    return {
      children:
        typeof render === 'function'
          ? (render as (props: object, state: object) => unknown)({}, {})
          : undefined,
    };
  });

  // Detached DOM updates itself without re-running `filteredOutChildren`, so its mutations are
  // counted to read its text again.
  const [childrenMutations, setChildrenMutations] = signal(0);
  createEffect(filteredOutChildren, (evaluated) => {
    const nodes: Node[] = [];
    collectNodes(evaluated?.children, nodes);
    if (nodes.length === 0 || typeof MutationObserver === 'undefined') {
      return undefined;
    }
    const childrenObserver = new MutationObserver(() => {
      setChildrenMutations((count) => count + 1);
    });
    nodes.forEach((node) => {
      childrenObserver.observe(node, { characterData: true, childList: true, subtree: true });
    });
    return () => childrenObserver.disconnect();
  });

  const filteredOutChildrenText = createMemo(() => {
    const evaluated = filteredOutChildren();
    if (evaluated === undefined) {
      return undefined;
    }
    childrenMutations();
    return childrenText(evaluated.children);
  });

  // What the children last read as, to tell whether they changed while the item rendered no text.
  let childrenTextRef: string | undefined;

  createEffect(filteredOutChildrenText, (fromChildren) => {
    const previousChildrenText = childrenTextRef;
    childrenTextRef = fromChildren;
    if (fromChildren === undefined || mountedElement() !== null) {
      return;
    }
    // Its children are only a stand-in for the text it renders, which can differ (a `render`
    // function reading its state, for example), so the cached text wins unless the children
    // changed while the item was filtered out.
    if (previousChildrenText === undefined || fromChildren === previousChildrenText) {
      return;
    }
    if (fromChildren !== registeredTextRef.current) {
      registeredTextRef.current = fromChildren;
      void register();
    }
  });

  let observer: MutationObserver | null = null;
  onCleanup(() => {
    observer?.disconnect();
    observer = null;
  });

  // `useMergedRefs` detaches a ref it replaces by calling it with `null`.
  const ref = (element: HTMLElement | null) => {
    observer?.disconnect();
    observer = null;
    if (element === null) {
      return;
    }
    elementRef.current = element;
    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(handleTextChange);
      observer.observe(element, { characterData: true, childList: true, subtree: true });
    }
  };

  return { visible: () => !registered() || matched(), ref };
}
