// Port of packages/react/src/filter-dropdown/item/useFilterDropdownItem.ts
//
// Solid:
// - The parameters are getters; `context` is read once (the owning dropdown is fixed for a mounted
//   item). `visible` is an accessor.
// - Upstream reads the item's text from its React `children` (or its `render` element) while the
//   item is filtered out, and re-registers when they change. Reading a Solid `children` getter
//   creates its DOM (and runs any components in it), so the text comes from the rendered element
//   only: a mounted item's text changes are observed on the element with a `MutationObserver`
//   (upstream: an effect on `children`/`render`), and a filtered-out item keeps the text it last
//   rendered. A filtered-out item whose children change matches against its old text until it
//   renders again.
// - Solid never calls refs with `null`, so a filtered-out item's element is recognized by
//   `isConnected` (see PORTING.md).
import { createEffect, onCleanup, untrack, type Accessor } from 'solid-js';
import { signal } from '../../base-utils/signal';
import { useFilterDropdownItemContext } from '../root/FilterDropdownRootContext';
import type { FilterDropdownItemContext } from '../root/FilterDropdownRootContext';
import { useFilterDropdownGroupContext } from '../group/FilterDropdownGroupContext';
import { DETACHED_OWNER, selectors } from '../store';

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
   * The item's children. Solid: unused, the rendered text is observed instead (see above).
   */
  children?: unknown;
  /**
   * The item's `render` prop. Solid: unused, like `children`.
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
