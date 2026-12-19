// Port of packages/react/src/select/filter-root/SelectFilterDropdown.tsx
//
// Solid:
// - Props are read lazily; store values are accessors. The context values are static.
// - Upstream resets `queryChanged` during render when the popup opens; it is a writable derived
//   signal over `open` (see PORTING.md).
// - Upstream restores a toggled item's highlight from a layout effect that runs after every
//   commit. Here it runs when the query it waits for changes; a controlled query that ignores the
//   clear doesn't change, so the toggle is dropped once the press has been handled (upstream: on
//   the press's commit).
import { createEffect, createSignal, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../../base-utils/useControlled';
import { FilterDropdownRoot } from '../../filter-dropdown/root/FilterDropdownRoot';
import { useKeyboardOpenReset } from '../../filter-dropdown/root/useKeyboardOpenReset';
import { useFilterDropdownCloseQuery } from '../../filter-dropdown/root/useFilterDropdownCloseQuery';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { findItemIndex } from '../../internals/itemEquality';
import { useSelectRootContext } from '../root/SelectRootContext';
import type { SelectFilterProvider } from '../filter-provider/SelectFilterProvider';
import type { SelectFilterProviderOptions } from '../filter-provider/SelectFilterProviderOptions';
import { SelectFilterImplContext, SelectFilterNavigationContext } from './SelectFilterContext';
import { SELECT_FILTER_IMPL } from './SelectFilterImpl';

export interface SelectFilterDropdownProps extends SelectFilterProviderOptions {
  children?: JSX.Element;
}

/**
 * Reads the select store, which is only available below the select root, and hands the filter
 * engine the list the select navigates and the command that moves its highlight. The query is
 * owned here; the select root keeps sole ownership of the open state and the selection.
 */
export function SelectFilterDropdown(props: SelectFilterDropdownProps) {
  const store = useSelectRootContext();

  const open = store.useState('open');
  const mounted = store.useState('mounted');
  const disabled = store.useState('disabled');
  const keyboardOpen = store.useState('keyboardOpen');
  const id = store.useState('id');
  const triggerElement = store.useState('triggerElement');

  const [value, setValue] = useControlled({
    controlled: () => props.value,
    default: untrack(() => props.defaultValue) ?? '',
    name: 'SelectFilterProvider',
    state: 'value',
  });

  // Navigation starts from the selected option until the query changes during this open. It
  // stays off through the exit, so closing doesn't highlight the selected option.
  let previousOpen = untrack(open);
  const [queryChanged, setQueryChanged] = createSignal<boolean>(
    (prev) => {
      const isOpen = open();
      if (isOpen !== previousOpen) {
        previousOpen = isOpen;
        if (isOpen) {
          return false;
        }
      }
      return prev ?? false;
    },
    { ownedWrite: true },
  );

  // The value a multiple select toggled while filtering, to highlight once the query clears.
  const toggledItemRef = { current: null as { value: unknown } | null };
  const virtualPressRef = { current: false };

  const handleValueChange = (
    nextValue: string,
    eventDetails: SelectFilterProvider.ChangeEventDetails,
  ) => {
    // Solid: read untracked, as the close reset calls it from an effect.
    untrack(() => props.onValueChange)?.(nextValue, eventDetails);
    if (eventDetails.isCanceled) {
      return;
    }
    setValue(nextValue);
    // A reopen during the exit settles the pending close reset, which is no query change.
    if (eventDetails.reason !== REASONS.popupClose) {
      setQueryChanged(true);
    }
  };

  // Like a combobox with its input in the popup, a multiple select clears the query when an item
  // is pressed.
  store.useContextCallback('onItemToggle', () => (itemValue, eventDetails) => {
    if (untrack(value).trim() === '') {
      return;
    }
    const toggled = { value: itemValue };
    toggledItemRef.current = toggled;
    const clearDetails = createChangeEventDetails(
      REASONS.inputClear,
      eventDetails.event,
      undefined,
      { isItemPress: true },
    );
    handleValueChange('', clearDetails);
    if (clearDetails.isCanceled) {
      toggledItemRef.current = null;
      return;
    }
    // Solid: a controlled query that ignores the clear never re-runs the effect below.
    queueMicrotask(() => {
      if (toggledItemRef.current === toggled) {
        toggledItemRef.current = null;
      }
    });
  });

  const query = useFilterDropdownCloseQuery({
    get open() {
      return open();
    },
    get mounted() {
      return mounted();
    },
    get value() {
      return value();
    },
    onValueChange: handleValueChange,
  });

  store.useSyncedValue('navigateFromSelected', () => value() === '' && !queryChanged());

  useKeyboardOpenReset(store, open, keyboardOpen);

  const getActiveIndex = () => store.state.activeIndex;
  const setActiveIndex = (index: number | null) => {
    store.set('activeIndex', index);
  };

  // An item a multiple select toggled while filtering stays highlighted once the query clears.
  // The press commits with the clear, so a controlled query that ignores it drops the item.
  createEffect(query, (currentQuery) => {
    const toggled = toggledItemRef.current;
    toggledItemRef.current = null;
    if (toggled === null || currentQuery !== '') {
      return;
    }
    // The options that the clear mounts publish their indexes in follow-up commits, each of
    // which resets the positional highlight, so restore it once the cascade has finished.
    queueMicrotask(() => {
      if (!store.select('open')) {
        return;
      }
      const index = findItemIndex(
        store.context.valuesRef.current,
        toggled.value,
        store.state.isItemEqualToValue,
      );
      if (index !== -1) {
        store.set('activeIndex', index);
      }
    });
  });

  // Read by every option, so it holds nothing that changes with the highlight.
  const navigationContext: SelectFilterNavigationContext = { virtualPressRef };

  // Trust the rendered element's id once it exists: an explicitly empty id must not fall back to a
  // registered id that no element carries.
  const triggerId = () => {
    const element = triggerElement();
    return element ? element.id || null : id();
  };

  return (
    <SelectFilterImplContext value={SELECT_FILTER_IMPL}>
      <SelectFilterNavigationContext value={navigationContext}>
        <FilterDropdownRoot
          open={open()}
          openedByKeyboard={keyboardOpen()}
          disabled={disabled()}
          value={value()}
          // A query kept while fully closed would leave only its matches registered for the
          // trigger's typeahead.
          query={mounted() ? query() : ''}
          onValueChange={handleValueChange}
          filter={props.filter}
          autoHighlight={props.autoHighlight ?? false}
          locale={props.locale}
          triggerId={triggerId()}
          listRef={store.context.listRef}
          getActiveIndex={getActiveIndex}
          setActiveIndex={setActiveIndex}
        >
          {props.children}
        </FilterDropdownRoot>
      </SelectFilterNavigationContext>
    </SelectFilterImplContext>
  );
}
