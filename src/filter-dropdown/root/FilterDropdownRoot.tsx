// Port of packages/react/src/filter-dropdown/root/FilterDropdownRoot.tsx
//
// Solid:
// - Props are read lazily. `listRef`, `getActiveIndex`, `setActiveIndex` and `focusOwnerRef` are
//   read once: hosts pass stable values, as upstream's stable callbacks and refs.
// - Upstream adjusts `inputFocusVisible` and `keyboardModality` during render when `open` or
//   `openedByKeyboard` change. Both are writable derived signals whose compute applies the same
//   adjustments (see PORTING.md).
// - The filtering layout effect is a two-phase `createEffect` whose compute reads upstream's
//   dependencies.
// - The context values are static objects with getters; the value context holds an accessor.
import { createEffect, createMemo, createSignal, untrack, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { getFilter } from '../../internals/filter';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useItemRegistry } from '../../internals/useItemRegistry';
import {
  FilterDropdownRootContext,
  FilterDropdownItemContext,
  FilterDropdownValueContext,
} from './FilterDropdownRootContext';
import type {
  FilterDropdownItemRegistration,
  FilterDropdownFilter,
  FilterDropdownRoot as FilterDropdownRootNamespace,
} from './FilterDropdownRootContext';
import { createFilterDropdownStore } from '../store';

/**
 * Holds the filter query, matches it against the registered items, and publishes the result. The
 * host owns list navigation; this root moves the highlight through `setActiveIndex`.
 *
 * @internal
 */
export function FilterDropdownRoot(props: FilterDropdownRoot.Props): JSX.Element {
  const open = () => props.open;
  const disabled = () => props.disabled ?? false;
  const openedByKeyboard = () => props.openedByKeyboard ?? false;
  const autoHighlight = () => props.autoHighlight ?? false;
  const { listRef, getActiveIndex, setActiveIndex, focusOwnerRef: focusOwnerRefProp } = untrack(
    () => ({
      listRef: props.listRef,
      getActiveIndex: props.getActiveIndex,
      setActiveIndex: props.setActiveIndex,
      focusOwnerRef: props.focusOwnerRef,
    }),
  );

  const parentItemContext = useContext(FilterDropdownItemContext);

  const [renderedListId, setRenderedListId] = signal<string | undefined>(undefined);

  // Upstream's render-phase adjustments: a change of `openedByKeyboard` resets both, and an open
  // resets the modality.
  let previousOpen = untrack(open);
  let previousOpenedByKeyboard = untrack(openedByKeyboard);
  let previousFocusOpenedByKeyboard = previousOpenedByKeyboard;
  const [inputFocusVisible, setInputFocusVisible] = createSignal<boolean>(
    (prev) => {
      const nextOpenedByKeyboard = openedByKeyboard();
      if (prev === undefined || nextOpenedByKeyboard !== previousFocusOpenedByKeyboard) {
        previousFocusOpenedByKeyboard = nextOpenedByKeyboard;
        return nextOpenedByKeyboard;
      }
      return prev;
    },
    { ownedWrite: true },
  );
  const [keyboardModality, setKeyboardModality] = createSignal<boolean>(
    (prev) => {
      const nextOpen = open();
      const nextOpenedByKeyboard = openedByKeyboard();
      let next = prev ?? nextOpenedByKeyboard;
      if (nextOpenedByKeyboard !== previousOpenedByKeyboard) {
        previousOpenedByKeyboard = nextOpenedByKeyboard;
        next = nextOpenedByKeyboard;
      }
      // Two pointer opens can have keyboard interaction in between.
      if (nextOpen !== previousOpen) {
        previousOpen = nextOpen;
        if (nextOpen) {
          next = nextOpenedByKeyboard;
        }
      }
      return next;
    },
    { ownedWrite: true },
  );

  const registry = useItemRegistry<symbol, FilterDropdownItemRegistration>();
  const { registerItem: registerInRegistry, liveItems } = registry;

  const defaultId = useBaseUiId();
  const store = createFilterDropdownStore();

  // The count is published as items register, not with the next registry snapshot, so a
  // `Menu.Empty` mounting alongside the items never reads a stale zero.
  const registerItem = (id: symbol, item: FilterDropdownItemRegistration) => {
    const unregister = registerInRegistry(id, item);
    store.set('registeredItemCount', liveItems.size);
    return () => {
      unregister();
      store.set('registeredItemCount', liveItems.size);
    };
  };

  const fallbackFocusOwnerRef = { current: null as HTMLElement | null };
  const lastFilterQueryRef = { current: null as string | null };
  // Solid-only: whether the previous run of the filtering effect saw the popup open (see below).
  const lastOpenRef = { current: false };

  const defaultMatchItem = createMemo(() => getFilter({ locale: props.locale }).contains);

  const focusOwnerRef = focusOwnerRefProp ?? fallbackFocusOwnerRef;
  const filterQuery = () => (props.query ?? props.value).trim();
  // An unused inline filter must not re-run auto-highlighting when the consumer re-renders.
  const matchItem = createMemo<FilterDropdownFilter | null>(() =>
    filterQuery() === '' || props.filter === null ? null : (props.filter ?? defaultMatchItem()),
  );
  const autoHighlightEnabled = () =>
    open() && (autoHighlight() === 'always' || (!!autoHighlight() && filterQuery() !== ''));
  // React 17 resolves generated ids in an effect, so they must be read live rather than captured
  // in a state initializer.
  const defaultListId = () => {
    const id = defaultId();
    return id ? `${id}-list` : undefined;
  };
  const listId = () => (renderedListId() ?? defaultListId()) || undefined;
  // The host owns the trigger. `null` and `''` both mean no element carries an id to point at.
  const triggerId = () => props.triggerId || undefined;

  const handleValueChange = (
    nextValue: string,
    eventDetails: FilterDropdownRoot.ChangeEventDetails,
  ) => {
    // Solid: read untracked, as the close reset calls it from an effect.
    untrack(() => props.onValueChange)?.(nextValue, eventDetails);
    // Indexes are positional, so a kept highlight would land on whatever fills its slot.
    // With `autoHighlight`, the filtering effect below places the highlight instead.
    if (!eventDetails.isCanceled && !untrack(autoHighlight)) {
      setActiveIndex(null);
    }
  };

  const handleItemsChange = (previousItems: readonly (HTMLElement | null)[]) => {
    const items = listRef.current;
    const activeIndex = getActiveIndex();

    // A positional highlight must not silently move to another item. A change that leaves the
    // highlighted item in place keeps it, such as an item appended after it or one that renders
    // once before the query filters it out. A query change already reset the highlight.
    if (
      activeIndex != null &&
      items[activeIndex] != null &&
      items[activeIndex] === previousItems[activeIndex]
    ) {
      return;
    }

    setActiveIndex(untrack(autoHighlightEnabled) && items.length > 0 ? 0 : null);
  };

  // Re-runs on the registry snapshot published once every item in the commit has registered,
  // and on the committed query, because a controlled consumer can reject a proposed change. It
  // reads the live registry so items registered in this commit count before their snapshot.
  createEffect(
    () => ({
      open: open(),
      query: props.query,
      filterQuery: filterQuery(),
      registeredItems: registry.items,
      matchItem: matchItem(),
      autoHighlightEnabled: autoHighlightEnabled(),
    }),
    ({ open: isOpen, query, filterQuery: currentQuery, matchItem: match, autoHighlightEnabled: auto }) => {
      if (!isOpen && query === undefined) {
        return;
      }

      const queryChanged =
        lastFilterQueryRef.current !== null && lastFilterQueryRef.current !== currentQuery;
      lastFilterQueryRef.current = currentQuery;
      const openedThisRun = isOpen && !lastOpenRef.current;
      lastOpenRef.current = isOpen;

      // With no query or external filtering, every registered item is visible. External filtering
      // still follows `autoHighlight`; otherwise the item set invalidates the highlight.
      if (match === null) {
        store.set('visibleItemIds', null);
        // Registry updates, such as an item's text changing, keep the current highlight.
        if (auto && liveItems.size > 0) {
          if (queryChanged || getActiveIndex() == null) {
            setActiveIndex(0);
          }
        } else if (currentQuery === '' && queryChanged) {
          setActiveIndex(null);
        }
        return;
      }

      const currentIds = store.state.visibleItemIds;
      // The popup's content mounts a commit after the root opens. Publishing an empty result
      // before anything registered would hide every item as it arrives and remount the matches.
      if (currentIds === null && liveItems.size === 0) {
        return;
      }

      const nextIds = new Set<symbol>();
      let hasNewMatch = currentIds === null;
      liveItems.forEach(({ getText }, id) => {
        const text = getText();
        if (text != null && match(text, currentQuery)) {
          nextIds.add(id);
          hasNewMatch ||= !currentIds?.has(id);
        }
      });

      // New matches or a smaller result set invalidate the previous item identities.
      if (hasNewMatch || currentIds?.size !== nextIds.size) {
        // The first filtered snapshot can land after initial keyboard navigation in React 18. It
        // has no prior result identity to invalidate, unless the controlled query itself changed.
        if (auto && nextIds.size > 0) {
          setActiveIndex(0);
        } else if ((currentIds !== null || queryChanged) && !openedThisRun) {
          // Solid deviation: upstream resets here on the run that opens the popup too. React runs
          // this child layout effect before the host's `useListNavigation` places the keyboard
          // open's initial highlight, so that reset only clears a highlight left from before the
          // open. Solid runs the host's effect first, so the reset would clear the highlight the
          // open just placed (a filterable select opened by keyboard with a kept query, whose items
          // stay registered while closed). The open's own highlight is kept instead.
          setActiveIndex(null);
        }
        store.set('visibleItemIds', nextIds);
      } else if (auto && queryChanged && nextIds.size > 0) {
        setActiveIndex(0);
      }
    },
  );

  const contextValue: FilterDropdownRootContext = {
    get open() {
      return open();
    },
    get disabled() {
      return disabled();
    },
    get inputFocusVisible() {
      return inputFocusVisible();
    },
    setInputFocusVisible,
    get keyboardModality() {
      return keyboardModality();
    },
    setKeyboardModality,
    get autoHighlight() {
      return autoHighlight();
    },
    get triggerId() {
      return triggerId();
    },
    get defaultListId() {
      return defaultListId();
    },
    get listId() {
      return listId();
    },
    setRenderedListId,
    focusOwnerRef,
    setActiveIndex,
    onItemsChange: handleItemsChange,
    onValueChange: handleValueChange,
  };

  const itemContextValue: FilterDropdownItemContext = {
    parent: parentItemContext,
    store,
    registerItem,
    listRef,
  };

  const value = () => props.query ?? props.value;

  return (
    <FilterDropdownItemContext value={itemContextValue}>
      <FilterDropdownRootContext value={contextValue}>
        <FilterDropdownValueContext value={value}>{props.children}</FilterDropdownValueContext>
      </FilterDropdownRootContext>
    </FilterDropdownItemContext>
  );
}

export interface FilterDropdownRootProps {
  children?: JSX.Element;
  /**
   * Whether the popup is currently open.
   */
  open: boolean;
  /** Whether the filter controls should be disabled. */
  disabled?: boolean | undefined;
  /** Whether the popup opened from the keyboard, so the input starts with its focus ring. */
  openedByKeyboard?: boolean | undefined;
  /**
   * Locale used for filtering comparisons.
   */
  locale?: Intl.LocalesArgument | undefined;
  /**
   * The filter input value.
   */
  value: string;
  /**
   * Query used for filtering when it differs from the input value, such as while closing.
   */
  query?: string | undefined;
  /**
   * Event handler called when the filter input value changes.
   */
  onValueChange?:
    | ((value: string, eventDetails: FilterDropdownRootNamespace.ChangeEventDetails) => void)
    | undefined;
  /**
   * Custom filter logic used when filtering items. Pass `null` to turn filtering off.
   */
  filter?: FilterDropdownFilter | null | undefined;
  /** Whether the first matching item should be highlighted automatically. */
  autoHighlight?: boolean | 'always' | undefined;
  /**
   * ID of a trigger rendered outside this root, which cannot register itself through the context.
   */
  triggerId?: string | null | undefined;
  /**
   * The host's DOM-ordered list of item elements.
   */
  listRef: { current: Array<HTMLElement | null> };
  /**
   * Reads the host's highlighted index.
   */
  getActiveIndex: () => number | null;
  /**
   * Moves the host's highlight.
   */
  setActiveIndex: (index: number | null) => void;
  /**
   * The host's ref for the input, which holds real focus while the list is navigated virtually.
   */
  focusOwnerRef?: { current: HTMLElement | null } | undefined;
}

export namespace FilterDropdownRoot {
  export type Props = FilterDropdownRootProps;
  export type ChangeEventReason = FilterDropdownRootNamespace.ChangeEventReason;
  export type ChangeEventDetails = FilterDropdownRootNamespace.ChangeEventDetails;
}
