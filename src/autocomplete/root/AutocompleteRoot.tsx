// Port of packages/react/src/autocomplete/root/AutocompleteRoot.tsx
// Solid:
// - Runs once. The values upstream recomputes on every render are accessors, and the props are
//   forwarded to `AriaCombobox` with `omit` and `merge` (getters), so they stay live.
// - `pendingInlineInputValueRef` keeps upstream's role: the latest requested inline value, read by
//   the reset effect before the signal write is visible.
// - The inline reset effect also drops the completions emitted in the rest of its flush, which
//   upstream's passive effect clears because it runs after the combobox's layout effects.
// - The callbacks read props untracked, as they can run inside an effect's apply phase.
import { createEffect, createMemo, merge, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { AriaCombobox } from '../../combobox/root/AriaCombobox';
import type { AriaComboboxState } from '../../combobox/root/AriaCombobox';
import { useCoreFilter } from '../../combobox/root/utils/useFilter';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { stringifyAsLabel } from '../../internals/resolveValueLabel';
import type { Group } from '../../internals/resolveValueLabel';

/**
 * Groups all parts of the autocomplete.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Autocomplete](https://base-ui.com/react/components/autocomplete)
 */
export function AutocompleteRoot<Items extends readonly { items: readonly any[] }[]>(
  props: Omit<AutocompleteRoot.Props<Items[number]['items'][number]>, 'items'> & {
    /**
     * The items to be displayed in the list.
     * Can be either a flat array of items or an array of groups with items.
     * Nullish entries are not supported: remove them from the data before passing it.
     */
    items: Items;
  },
): JSX.Element;
export function AutocompleteRoot<ItemValue>(
  props: Omit<AutocompleteRoot.Props<ItemValue>, 'items'> & {
    /**
     * The items to be displayed in the list.
     * Can be either a flat array of items or an array of groups with items.
     * Nullish entries are not supported: remove them from the data before passing it.
     */
    items?: readonly ItemValue[] | undefined;
  },
): JSX.Element;
export function AutocompleteRoot<ItemValue>(props: AutocompleteRoot.Props<ItemValue>): JSX.Element {
  const other = omit(
    props,
    'openOnInputClick',
    'value',
    'defaultValue',
    'onValueChange',
    'mode',
    'itemToStringValue',
  );
  const mode = () => props.mode ?? 'list';

  // Inline completion writes the highlighted label into the input, which `readOnly` must prevent.
  const enableInline = () => (mode() === 'inline' || mode() === 'both') && !props.readOnly;
  const staticItems = () => mode() === 'inline' || mode() === 'none';

  // Mirror the typed value for uncontrolled usage so we can compose the temporary
  // inline input value.
  const isControlled = () => props.value !== undefined;
  const [internalValue, setInternalValue] = signal<AutocompleteRoot.Props<ItemValue>['value']>(
    untrack(() => props.defaultValue) ?? '',
  );
  const [inlineInputValue, setInlineInputValueState] = signal('');
  // The latest requested inline value, including updates that haven't rendered yet.
  const pendingInlineInputValueRef = { current: untrack(inlineInputValue) };

  // Solid-only: set while the reset effect's flush is in progress (see the effect).
  const suppressInlineHighlightRef = { current: false };

  function setInlineInputValue(nextValue: string) {
    pendingInlineInputValueRef.current = nextValue;
    setInlineInputValueState(nextValue);
  }

  createEffect(
    () => [props.value, isControlled(), enableInline()] as const,
    ([, controlled, inline]) => {
      // Skip no-op updates: each one keeps the fiber dirty, so bursts of controlled
      // updates exceed React's nested update limit.
      if ((controlled || !inline) && pendingInlineInputValueRef.current !== '') {
        pendingInlineInputValueRef.current = '';
        setInlineInputValueState('');
      }
      // Solid: upstream's passive effect runs after the combobox's layout effects, so it also
      // clears the completion that the highlight sync emits for this value change. Here that
      // sync can run in a later round of the same flush, so completions are dropped until the
      // flush is over.
      if (controlled || !inline) {
        suppressInlineHighlightRef.current = true;
        queueMicrotask(() => {
          suppressInlineHighlightRef.current = false;
        });
      }
    },
  );

  // Compose the input value shown to the user: inline value takes precedence when present.
  const resolvedInputValue = () => {
    if (enableInline() && inlineInputValue() !== '') {
      return inlineInputValue();
    }
    if (isControlled()) {
      return props.value ?? '';
    }
    return internalValue();
  };

  const collator = createMemo(() => useCoreFilter({ locale: props.locale }));

  // Inline completion changes the displayed input, while filtering and navigation use the typed query.
  const resolvedQuery = () => String((isControlled() ? props.value : internalValue()) ?? '').trim();
  const resolvedFilter = () =>
    staticItems() || props.filter === null ? null : (props.filter ?? collator().contains);

  function handleValueChange(nextValue: string, eventDetails: AutocompleteRoot.ChangeEventDetails) {
    setInlineInputValue('');
    if (!untrack(isControlled)) {
      setInternalValue(nextValue);
    }
    untrack(() => props.onValueChange)?.(nextValue, eventDetails);
  }

  function handleInlineHighlight(highlightedValue: ItemValue | undefined) {
    if (suppressInlineHighlightRef.current) {
      return;
    }
    setInlineInputValue(
      highlightedValue != null
        ? stringifyAsLabel(
            highlightedValue,
            untrack(() => props.itemToStringValue),
          )
        : '',
    );
  }

  const ariaProps = merge(other, {
    get itemToStringLabel() {
      return props.itemToStringValue;
    },
    get openOnInputClick() {
      return props.openOnInputClick ?? false;
    },
    selectionMode: 'none' as const,
    fillInputOnItemPress: true,
    get filter() {
      return resolvedFilter();
    },
    get filterQuery() {
      return resolvedQuery();
    },
    get autoComplete() {
      return mode();
    },
    get inputValue() {
      return resolvedInputValue();
    },
    get defaultInputValue() {
      return props.defaultValue;
    },
    onInputValueChange: handleValueChange,
    get onInlineHighlight() {
      return enableInline() ? handleInlineHighlight : undefined;
    },
  });

  return <AriaCombobox {...(ariaProps as any)} />;
}

export interface AutocompleteRootState extends AriaComboboxState {}

export interface AutocompleteRootActions {
  unmount: () => void;
  close: () => void;
}

export type AutocompleteRootChangeEventReason = AriaCombobox.ChangeEventReason;
export type AutocompleteRootChangeEventDetails =
  BaseUIChangeEventDetails<AutocompleteRootChangeEventReason>;
export type AutocompleteRootOpenChangeEventDetails = AutocompleteRootChangeEventDetails & {
  /** Prevents the popup from unmounting until the `unmount` action is called. */
  preventUnmountOnClose: () => void;
};

export type AutocompleteRootHighlightEventReason = AriaCombobox.HighlightEventReason;
export type AutocompleteRootHighlightEventDetails = AriaCombobox.HighlightEventDetails;

export interface AutocompleteRootProps<ItemValue> extends Omit<
  AriaCombobox.Props<ItemValue, 'none'>,
  | 'selectionMode'
  | 'selectedValue'
  | 'defaultSelectedValue'
  | 'onSelectedValueChange'
  | 'fillInputOnItemPress'
  | 'itemToStringValue'
  | 'isItemEqualToValue'
  // Different names
  | 'inputValue' // value
  | 'defaultInputValue' // defaultValue
  | 'onInputValueChange' // onValueChange
  | 'autoComplete' // mode
  | 'formAutoComplete'
  | 'itemToStringLabel' // itemToStringValue
  // Custom JSDoc
  | 'inline'
  | 'autoHighlight'
  | 'keepHighlight'
  | 'highlightItemOnHover'
  | 'actionsRef'
  | 'onOpenChange'
  | 'openOnInputClick'
  | 'form'
  | 'items'
  | 'filteredItems'
  | 'filter'
> {
  /**
   * Identifies the form that owns the internal input.
   * Useful when the autocomplete is rendered outside the form.
   */
  form?: string | undefined;
  /**
   * The items to be displayed in the list.
   * Can be either a flat array of items or an array of groups with items.
   * Nullish entries are not supported: remove them from the data before passing it.
   */
  items?: readonly ItemValue[] | readonly Group<ItemValue>[] | undefined;
  /**
   * Filtered items to display in the list.
   * When provided, the list uses these items instead of filtering the `items` prop internally.
   * When `items` is also provided, this array must preserve its flat or grouped structure.
   * Nullish entries are not supported, as in `items`.
   * Use when you want to control filtering logic externally with the `useFilter()` hook.
   */
  filteredItems?: readonly ItemValue[] | readonly Group<ItemValue>[] | undefined;
  /**
   * Filter function used to match items against the input query.
   */
  filter?: AriaCombobox.Props<ItemValue, 'none'>['filter'] | undefined;
  /**
   * Controls how the autocomplete behaves with respect to list filtering and inline autocompletion.
   * - `list` (default): items are dynamically filtered based on the input value. The input value does not change based on the active item.
   * - `both`: items are dynamically filtered based on the input value, which will temporarily change based on the active item (inline autocompletion).
   * - `inline`: items are static (not filtered), and the input value will temporarily change based on the active item (inline autocompletion).
   * - `none`: items are static (not filtered), and the input value will not change based on the active item.
   * @default 'list'
   */
  mode?: 'list' | 'both' | 'inline' | 'none' | undefined;
  /**
   * Whether the list is rendered inline without using the component's own popup.
   *
   * Specify `open` unconditionally in conjunction with this prop so the list is considered
   * visible: `<Autocomplete.Root inline open>`
   * @default false
   */
  inline?: boolean | undefined;
  /**
   * Whether the first matching item is highlighted automatically.
   * - `true`: highlight after the user types and keep the highlight while the query changes.
   * - `'always'`: always highlight the first item.
   * @default false
   */
  autoHighlight?: boolean | 'always' | undefined;
  /**
   * Whether the highlighted item should be preserved when the pointer leaves the list.
   * @default false
   */
  keepHighlight?: boolean | undefined;
  /**
   * Whether moving the pointer over items should highlight them.
   * Disabling this prop allows CSS `:hover` to be differentiated from the `:focus` (`data-highlighted`) state.
   * @default true
   */
  highlightItemOnHover?: boolean | undefined;
  /**
   * The uncontrolled input value of the autocomplete when it's initially rendered.
   *
   * To render a controlled autocomplete, use the `value` prop instead.
   */
  defaultValue?: string | number | readonly string[] | undefined;
  /**
   * The input value of the autocomplete. Use when controlled.
   */
  value?: string | number | readonly string[] | undefined;
  /**
   * Event handler called when the input value of the autocomplete changes.
   */
  onValueChange?:
    ((value: string, eventDetails: AutocompleteRootChangeEventDetails) => void) | undefined;
  /**
   * Whether clicking an item should submit the autocomplete's owning form.
   * By default, clicking an item via a pointer or <kbd>Enter</kbd> key does not submit the owning form.
   * Useful when the autocomplete is used as a single-field form search input.
   * @default false
   */
  submitOnItemClick?: AriaCombobox.Props<ItemValue, 'none'>['submitOnItemClick'] | undefined;
  /**
   * When the item values are objects (`<Autocomplete.Item value={object}>`), this function converts the object value to a string representation for both display in the input and form submission.
   * If the shape of the object is `{ value, label }`, the label will be used automatically without needing to specify this prop.
   */
  itemToStringValue?: ((itemValue: ItemValue) => string) | undefined;
  /**
   * A ref to imperative actions.
   * - `unmount`: Ends the closing phase of the autocomplete after an externally controlled closing animation finishes.
   * Call `preventUnmountOnClose()` in `onOpenChange` first, otherwise the autocomplete completes closing on its own.
   * Whether it leaves the DOM is decided by `keepMounted` on the portal.
   * - `close`: Closes the autocomplete imperatively when called.
   */
  actionsRef?: { current: AutocompleteRootActions | null } | undefined;
  /**
   * Event handler called when the popup is opened or closed.
   */
  onOpenChange?:
    ((open: boolean, eventDetails: AutocompleteRootOpenChangeEventDetails) => void) | undefined;
  /**
   * Callback fired when an item is highlighted or unhighlighted.
   * Receives the highlighted item value (or `undefined` if no item is highlighted) and event details with a `reason` property describing why the highlight changed.
   * The `reason` can be:
   * - `'keyboard'`: the highlight changed due to keyboard navigation.
   * - `'pointer'`: the highlight changed due to pointer hovering. The event may be a `MouseEvent`
   *   rather than a `PointerEvent`.
   * - `'none'`: the highlight changed for another reason, such as typing, `autoHighlight`, the
   *   item list changing, or the popup opening or closing.
   */
  onItemHighlighted?:
    | ((
        highlightedValue: ItemValue | undefined,
        eventDetails: AutocompleteRootHighlightEventDetails,
      ) => void)
    | undefined;
  /**
   * Whether the popup opens when clicking the input.
   * @default false
   */
  openOnInputClick?: boolean | undefined;
}

export namespace AutocompleteRoot {
  export type Props<ItemValue> = AutocompleteRootProps<ItemValue>;
  export type State = AutocompleteRootState;
  export type Actions = AutocompleteRootActions;
  export type ChangeEventReason = AutocompleteRootChangeEventReason;
  export type ChangeEventDetails = AutocompleteRootChangeEventDetails;
  export type OpenChangeEventDetails = AutocompleteRootOpenChangeEventDetails;
  export type HighlightEventReason = AutocompleteRootHighlightEventReason;
  export type HighlightEventDetails = AutocompleteRootHighlightEventDetails;
}
