// Port of packages/react/src/listbox/root/ListboxRoot.tsx
// Solid:
// - Props are read lazily; the root state passed to the store is an object with getters, synced
//   with `useSyncedValues`.
// - React's derived-state update when `multiple` changes (`setState` during render) becomes a
//   deferred effect on `multiple` that reshapes the uncontrolled value.
import { createEffect, createMemo, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../../base-utils/useControlled';
import { EMPTY_ARRAY } from '../../base-utils/empty';
import type {
  BaseUIChangeEventDetails,
  BaseUIGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import type { REASONS } from '../../internals/reasons';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { ListboxRootContext } from './ListboxRootContext';
import { ListboxStore } from '../store';
import { getSelectedValueSet } from '../utils/listSelection';
import { useHighlightChangeNotifier } from '../utils/useHighlightChangeNotifier';

/**
 * Groups all parts of the listbox.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxRoot<Value, Multiple extends boolean | 'opt-in' | undefined = false>(
  props: ListboxRoot.Props<Value, Multiple>,
): JSX.Element {
  const disabled = () => props.disabled ?? false;
  const multipleProp = () => props.multiple ?? false;
  const activateOnFocus = () => props.activateOnFocus ?? false;
  const orientation = () => props.orientation ?? 'vertical';

  const generatedId = useBaseUiId();

  const multiple = () => multipleProp() !== false;

  // The value of an empty selection. An uncontrolled listbox keeps the one it started with as its
  // default, since the default must not change with `multiple`.
  const initialEmptyValue = untrack(() => (multiple() ? EMPTY_ARRAY : null));

  // `value` keeps the public shape: a single value, or an array when `multiple` is set.
  const [value, setValueUnwrapped] = useControlled<any>({
    controlled: () => props.value,
    default: untrack(() => props.defaultValue) ?? initialEmptyValue,
    name: 'Listbox',
    state: 'value',
  });

  // An uncontrolled value changes shape with `multiple`: a single value becomes the only selected
  // one, and the first of the selected values stays selected.
  // Solid: upstream updates the state during render; here a deferred effect on `multiple`. Effects
  // re-run whenever a source notifies, even with an equal value, so the previous mode is compared.
  let previousMultiple = untrack(multiple);
  createEffect(
    multiple,
    (nextMultiple) => {
      if (previousMultiple === nextMultiple) {
        return;
      }
      previousMultiple = nextMultiple;
      if (untrack(() => props.value) === undefined) {
        const currentValue = untrack(value);
        if (nextMultiple) {
          setValueUnwrapped(currentValue == null ? EMPTY_ARRAY : [currentValue]);
        } else if (Array.isArray(currentValue)) {
          setValueUnwrapped(() => currentValue[0] ?? null);
        }
      }
    },
    { defer: true },
  );

  // Internally, selection is always tracked as an array of selected values.
  const selectedValues = createMemo((): any[] => {
    const currentValue = value();
    if (multiple()) {
      return Array.isArray(currentValue) ? currentValue : EMPTY_ARRAY;
    }
    // `null` is a value an item can have, as in Select, so it's selected while the value is
    // `null`. It's also the value when nothing is selected.
    return [currentValue];
  });

  const rootState = {
    get id() {
      return generatedId();
    },
    get multiple() {
      return multipleProp();
    },
    get value() {
      return selectedValues();
    },
    get activateOnFocus() {
      return activateOnFocus();
    },
    get orientation() {
      return orientation();
    },
    get disabled() {
      return disabled();
    },
  };

  const store = untrack(() => new ListboxStore(rootState));

  // Parts report the next selection as an array; convert it to the public shape.
  store.useContextCallback(
    'setValue',
    () => (nextSelectedValues: any[], eventDetails: ListboxRoot.ChangeEventDetails) => {
      // Nothing changes when the selection is the same, such as selecting all items twice.
      if (isSameSelection(nextSelectedValues, store.state.value)) {
        return;
      }

      // Solid: read untracked, since a selection can be committed from an effect.
      const nextValue = untrack(multiple) ? nextSelectedValues : (nextSelectedValues[0] ?? null);
      untrack(() => props.onValueChange)?.(nextValue, eventDetails);

      if (eventDetails.isCanceled) {
        return;
      }

      // A function can itself be an item value.
      setValueUnwrapped(() => nextValue);
    },
  );

  store.useSyncedValues(rootState);

  useHighlightChangeNotifier<ListboxItemValue<Value, Multiple>>({
    store,
    get onItemHighlighted() {
      return props.onItemHighlighted;
    },
  });

  return <ListboxRootContext value={store}>{props.children}</ListboxRootContext>;
}

type ListboxInputValue<Value, Multiple extends boolean | 'opt-in' | undefined> = Multiple extends
  true | 'opt-in'
  ? readonly Value[]
  : Value;

type ListboxOutputValue<Value, Multiple extends boolean | 'opt-in' | undefined> = Multiple extends
  true | 'opt-in'
  ? Value[]
  : Value;

type ListboxItemValue<Value, Multiple> = Multiple extends true | 'opt-in' ? Value : Value | null;

export interface ListboxRootProps<Value, Multiple extends boolean | 'opt-in' | undefined = false> {
  children?: JSX.Element;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Whether multiple items can be selected, and how selecting an item affects the current selection.
   * Space and Enter act like a click. During typeahead, Space continues the search.
   * - `false`: only one item can be selected.
   * - `true`: each item is toggled independently.
   * - `'opt-in'`: clicking or tapping an item replaces the selection. Hold a modifier key
   *   to select more than one item.
   * @default false
   */
  multiple?: Multiple | undefined;
  /**
   * Whether moving focus with the arrow keys, Home, End, or typeahead selects the focused item.
   * Moving focus to a disabled item clears the selection.
   * In both multiple selection modes, moving to an enabled item replaces other enabled selections.
   * @default false
   */
  activateOnFocus?: boolean | undefined;
  /**
   * The orientation of the listbox for keyboard navigation.
   * @default 'vertical'
   */
  orientation?: 'vertical' | 'horizontal' | undefined;
  /**
   * The uncontrolled value of the listbox when it's initially rendered.
   *
   * To render a controlled listbox, use the `value` prop instead.
   */
  defaultValue?: ListboxInputValue<Value, Multiple> | null | undefined;
  /**
   * The value of the listbox. Use when controlled.
   */
  value?: ListboxInputValue<Value, Multiple> | null | undefined;
  /**
   * Event handler called when the value of the listbox changes.
   */
  onValueChange?:
    | ((
        value:
          ListboxOutputValue<Value, Multiple> | (Multiple extends true | 'opt-in' ? never : null),
        eventDetails: ListboxRootChangeEventDetails,
      ) => void)
    | undefined;
  /**
   * Callback fired when an item is highlighted or unhighlighted.
   * Receives the highlighted item's value, which can be `null` in single selection mode,
   * or `undefined` if no item is highlighted. The event details describe why the highlight changed.
   * The `reason` can be:
   * - `'keyboard'`: the highlight changed due to keyboard navigation or typeahead.
   * - `'none'`: the highlight changed for another reason, such as an item receiving or losing focus.
   *
   * `eventDetails.index` is `-1` when no item is highlighted.
   */
  onItemHighlighted?:
    | ((
        highlightedValue: ListboxItemValue<Value, Multiple> | undefined,
        eventDetails: ListboxRootHighlightEventDetails,
      ) => void)
    | undefined;
}

export interface ListboxRootState {}

export type ListboxRootChangeEventReason = typeof REASONS.itemPress | typeof REASONS.listNavigation;

export type ListboxRootChangeEventDetails = BaseUIChangeEventDetails<ListboxRootChangeEventReason>;

export type ListboxRootHighlightEventReason = typeof REASONS.keyboard | typeof REASONS.none;

export type ListboxRootHighlightEventDetails = BaseUIGenericEventDetails<
  ListboxRootHighlightEventReason,
  {
    /**
     * The index of the highlighted item in the list, or `-1` when no item is highlighted.
     */
    index: number;
  }
>;

export namespace ListboxRoot {
  export type Props<
    Value,
    Multiple extends boolean | 'opt-in' | undefined = false,
  > = ListboxRootProps<Value, Multiple>;
  export type State = ListboxRootState;
  export type ChangeEventReason = ListboxRootChangeEventReason;
  export type ChangeEventDetails = ListboxRootChangeEventDetails;
  export type HighlightEventReason = ListboxRootHighlightEventReason;
  export type HighlightEventDetails = ListboxRootHighlightEventDetails;
}

/** Whether two selections hold the same values, in any order. */
function isSameSelection(a: any[], b: any[]) {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  const selected = getSelectedValueSet(b);
  return a.every((value) => selected.has(value));
}
