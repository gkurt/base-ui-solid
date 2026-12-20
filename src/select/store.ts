// Port of packages/react/src/select/store.ts
// Solid:
// - `React.RefObject<T>` becomes `{ current: T }` and `React.ReactNode` becomes `JSX.Element`.
// - `setState` resolves the synced keys and reads the previous state as `ValuePopupStore.setState`
//   does (`resolveSyncedKeys` / `committedState`, see `utils/popups/store.ts`): `selectedValue`,
//   `transitionStatus` and the other keys the Root syncs are read from accessors, so `this.state`
//   can already hold their next value.
import type { JSX } from '@solidjs/web';
import type { HTMLProps } from '../internals/types';
import { compareItemEquality, findSelectionIndex } from '../internals/itemEquality';
import { hasNullItemLabel, stringifyAsValue } from '../internals/resolveValueLabel';
import type { Group } from '../internals/resolveValueLabel';
import { popupStoreSelectors } from '../utils/popups/store';
import { isKeyboardOpen } from '../utils/isKeyboardOpen';
import type { SelectRoot } from './root/SelectRoot';
import { ValuePopupStore, valuePopupSelectors } from '../utils/popups/value-popup/ValuePopupStore';
import type {
  ValuePopupContext,
  ValuePopupState,
} from '../utils/popups/value-popup/ValuePopupStore';

/** What each item publishes through the list, in list order. */
export interface SelectItemMetadata {
  value: unknown;
  textRef: { current: HTMLElement | null };
}

export type State = ValuePopupState & {
  items:
    | Record<string, JSX.Element>
    | ReadonlyArray<{ label: JSX.Element; value: any }>
    | ReadonlyArray<Group<any>>
    | undefined;
  highlightItemOnHover: boolean;
  itemToStringValue: ((item: any) => string) | undefined;

  // Root values every item reads, combined so each item needs a single subscription for them.
  itemRoot: {
    props: HTMLProps;
    multiple: boolean;
    disabled: boolean;
    readOnly: boolean;
    isItemEqualToValue: (itemValue: any, selectedValue: any) => boolean;
  };
  listElement: HTMLDivElement | null;

  scrollUpArrowVisible: boolean;
  scrollDownArrowVisible: boolean;

  hasScrollArrows: boolean;

  // A filterable select keeps real focus on its input and navigates the list virtually.
  keyboardOpen: boolean;
  /** Whether list navigation can start from the selected option, which filtering moves. */
  navigateFromSelected: boolean;
  inputProps: HTMLProps;
  highlightedItem: HTMLElement | undefined;
  /** The values of the mounted items in list order, as the list last published them. */
  itemValues: readonly unknown[];
  /**
   * The value `selectedIndex` locates. It follows `selectedValue` while closed and opening. Once
   * open it only moves when the list publishes new items, so selecting an item doesn't move
   * navigation.
   */
  selectionAnchor: unknown;
};

/**
 * Non-reactive values shared with the select parts. Nothing here is observable through
 * `selectors`, so writing to a ref never notifies subscribers.
 */
export type SelectStoreContext = ValuePopupContext<SelectRoot.OpenChangeEventDetails> & {
  readonly popupRef: { current: HTMLDivElement | null };
  readonly scrollHandlerRef: { current: ((element: HTMLDivElement) => void) | null };
  readonly scrollArrowsMountedCountRef: { current: number };
  readonly valueRef: { current: HTMLSpanElement | null };
  readonly typingRef: { current: boolean };
  readonly selectionRef: {
    current: {
      allowUnselectedMouseUp: boolean;
      allowSelectedMouseUp: boolean;
      dragY: number;
    };
  };
  readonly firstItemTextRef: { current: HTMLElement | null };
  /** The text elements of the mounted items in list order, as the list last published them. */
  readonly itemTextRefsRef: {
    current: ReadonlyArray<{ current: HTMLElement | null }>;
  };
  readonly alignItemWithTriggerActiveRef: { current: boolean };
  readonly initialValueRef: { current: any };
  /**
   * Whether the select is wrapped in `Select.FilterProvider`, so real focus stays on
   * `Select.Input` while the list is navigated with `aria-activedescendant`. Fixed for the store's
   * lifetime.
   */
  readonly filterable: boolean;

  // Callbacks. Initialized when the store is constructed and assigned during the root's
  // first render, so they are not `readonly`.
  isItemEqualToValue: State['isItemEqualToValue'];
  /** `toggledItem` is the item a multiple select's press adds or removes. */
  setValue: (
    nextValue: any,
    eventDetails: SelectRoot.ChangeEventDetails,
    toggledItem?: { value: unknown },
  ) => void;
  /** Called with the item a multiple select's press toggled, once the change is accepted. */
  onItemToggle: (itemValue: unknown, eventDetails: SelectRoot.ChangeEventDetails) => void;
  handleScrollArrowVisibility: (scroller: HTMLElement) => void;
  /**
   * Publishes the highlighted element for a filterable select, and reports the highlighted item
   * through `onItemHighlighted` if it changed.
   */
  syncHighlight: () => void;
};

export const selectors = {
  ...valuePopupSelectors,
  items: (state: State) => state.items,
  hasNullItemLabel: (state: State, enabled: boolean) => enabled && hasNullItemLabel(state.items),
  multiple: (state: State) => state.selectionMode === 'multiple',
  highlightItemOnHover: (state: State) => state.highlightItemOnHover,

  hasSelectedValue: (state: State) => {
    const { selectedValue, itemToStringValue } = state;
    if (selectedValue == null) {
      return false;
    }
    if (state.selectionMode === 'multiple' && Array.isArray(selectedValue)) {
      return selectedValue.length > 0;
    }

    return stringifyAsValue(selectedValue, itemToStringValue) !== '';
  },

  // `open` is the effective open state, so a controlled `open` prop counts.
  isActiveWhileOpen: (state: State, index: number) =>
    popupStoreSelectors.open(state) && state.activeIndex === index,

  isSelected: (state: State, itemValue: any) => {
    const comparer = state.isItemEqualToValue;
    const selectedValue = state.selectedValue;

    if (state.selectionMode === 'multiple') {
      return (
        Array.isArray(selectedValue) &&
        selectedValue.some((selectedItem) => compareItemEquality(itemValue, selectedItem, comparer))
      );
    }

    // The value is the source of truth: a stale `selectedIndex` (e.g. the controlled
    // value changes while the popup is open, where the index sync is deferred) must not
    // keep a previously selected item marked as selected.
    return compareItemEquality(itemValue, selectedValue, comparer);
  },
  keyboardOpen: (state: State) => state.keyboardOpen,
  navigateFromSelected: (state: State) => state.navigateFromSelected,
  inputProps: (state: State) => state.inputProps,
  highlightedItemId: (state: State) => state.highlightedItem?.id || undefined,

  itemRoot: (state: State) => state.itemRoot,

  scrollUpArrowVisible: (state: State) => state.scrollUpArrowVisible,
  scrollDownArrowVisible: (state: State) => state.scrollDownArrowVisible,

  hasScrollArrows: (state: State) => state.hasScrollArrows,
};

export class SelectStore extends ValuePopupStore<
  State,
  SelectStoreContext,
  typeof selectors,
  SelectRoot.OpenChangeEventDetails
> {
  protected getAnchorElement(state: Readonly<State>) {
    return state.triggerElement;
  }

  // `selectedIndex` is derived from the published items and the selection anchor in the same
  // update that changes them, so every reader in a commit sees one consistent index.
  override setState(newState: Readonly<State>): void {
    // Solid: read the synced keys as `state` will report them, and compare with the state last
    // committed (see the file header).
    newState = this.resolveSyncedKeys(newState);
    const previous = this.committedState;
    // A value set as the popup opens, such as from `onOpenChange`, can land a render after it, so
    // the anchor freezes only once the open transition settles. A reopen during the exit
    // animation goes from `'ending'` straight to settled, without `'starting'`.
    const hasOpenTransitionSettled =
      popupStoreSelectors.open(newState) &&
      popupStoreSelectors.transitionStatus(newState) === undefined;
    const selectionAnchor: unknown = hasOpenTransitionSettled
      ? newState.selectionAnchor
      : newState.selectedValue;
    const selectionInputsUnchanged =
      selectionAnchor === previous.selectionAnchor &&
      newState.itemValues === previous.itemValues &&
      newState.isItemEqualToValue === previous.isItemEqualToValue &&
      newState.selectionMode === previous.selectionMode;
    let next = newState;
    if (!selectionInputsUnchanged) {
      const selectedIndex = findSelectionIndex(
        newState.itemValues,
        selectionAnchor,
        newState.isItemEqualToValue,
        newState.selectionMode === 'multiple',
      );
      next = { ...newState, selectionAnchor, selectedIndex };
    }
    super.setState(this.highlightSelectedOnOpen(previous, next));
  }

  /**
   * Solid-only: `useListNavigation` highlights the selected item from a layout effect once the
   * list is open and its positioner mounted (`onNavigate(selectedIndex)`), and again when the
   * selected index changes while it is. As an effect, the highlight landed a flush after the
   * open, so the items and the Root's props, which read both, ran twice per open
   * (EFFECT_RELAY_TEAR). The same highlight is applied in the commit that opens the list here;
   * the effect still moves focus and scrolls, and its own write then changes nothing. Only an
   * open whose items are already registered (a reopen of a kept list) is applied here.
   */
  private highlightSelectedOnOpen(previous: Readonly<State>, next: Readonly<State>) {
    const navigable = (state: Readonly<State>) =>
      popupStoreSelectors.open(state) && state.positionerElement != null && !state.disabled;
    // A filterable select highlights the selected item on open only when it navigates from it
    // (see `focusItemOnOpen` in `SelectRoot`).
    const navigationSelectedIndex = (state: Readonly<State>) =>
      this.context.filterable && !state.navigateFromSelected ? null : state.selectedIndex;
    const index = navigationSelectedIndex(next);
    if (
      index == null ||
      !navigable(next) ||
      (navigable(previous) && navigationSelectedIndex(previous) === index) ||
      next.activeIndex === index ||
      // Before its items register (the list's first mount), the focus effect couldn't reach the
      // item yet: leave the highlight to it, as before.
      this.context.listRef.current[index] == null
    ) {
      return next;
    }
    return { ...next, activeIndex: index };
  }

  protected prepareOpenChange(nextOpen: boolean, eventDetails: SelectRoot.OpenChangeEventDetails) {
    return {
      ...super.prepareOpenChange(nextOpen, eventDetails),
      keyboardOpen: nextOpen && isKeyboardOpen(eventDetails.reason, eventDetails.event),
    };
  }

  protected prepareUnmount() {
    return {
      activeIndex: null,
      openMethod: null,
      scrollUpArrowVisible: false,
      scrollDownArrowVisible: false,
    };
  }
}
