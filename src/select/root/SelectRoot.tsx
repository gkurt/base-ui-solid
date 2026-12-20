// Port of packages/react/src/select/root/SelectRoot.tsx
// Solid:
// - Runs once. Props are read lazily; the values upstream recomputes on every render are accessors.
// - The prop bags upstream rebuilds when an interaction hook toggles (`reference`, `floating`,
//   `item`) are live props objects (`createLiveProps`), so the merged bags in the store keep one
//   identity and follow the hooks.
// - `useOnFirstRender` is dropped: the keys synced with `useSyncedValues` are read from their
//   source as soon as they are synced, before the parts render.
// - The hidden input's autofill handler listens to the native `change` event, which browser
//   autofill dispatches (React's `onChange` also listens to `input`).
// - `autoComplete` keeps upstream's prop name; it is written to the input's `autocomplete`
//   attribute.
import { createEffect, createMemo, For, onCleanup, Show, untrack, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  visuallyHiddenInputCss,
  visuallyHiddenInputPinnedCss,
} from '../../base-utils/visuallyHidden';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { usePreviousValue } from '../../base-utils/usePreviousValue';
import { isElementDisabled } from '../../base-utils/isElementDisabled';
import { useControlled } from '../../base-utils/useControlled';
import { EMPTY_ARRAY, EMPTY_OBJECT } from '../../base-utils/empty';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useClick } from '../../utils/popups/interactions/useClick';
import { useDismiss } from '../../utils/popups/interactions/useDismiss';
import { useListNavigation } from '../../utils/popups/interactions/useListNavigation';
import { usePopupTypeahead } from '../../utils/popups/interactions/usePopupTypeahead';
import {
  SelectDisabledContext,
  SelectRootContext,
  SelectSelectionContext,
} from './SelectRootContext';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useRegisterFieldControl } from '../../internals/field-register-control/useRegisterFieldControl';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import { SelectStore, selectors } from '../store';
import {
  createChangeEventDetails,
  createGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import type {
  BaseUIChangeEventDetails,
  BaseUIHighlightEventDetails,
} from '../../internals/createBaseUIEventDetails';
import { getHighlightReason } from '../../utils/getHighlightReason';
import { REASONS } from '../../internals/reasons';
import { FOCUSABLE_POPUP_PROPS } from '../../utils/popups/popupStoreUtils';
import { useFormContext } from '../../internals/form-context/FormContext';
import { stringifyAsLabel, stringifyAsValue } from '../../internals/resolveValueLabel';
import type { Group } from '../../internals/resolveValueLabel';
import {
  compareItemEquality,
  defaultItemEquality,
  isSelectedValueDirty,
} from '../../internals/itemEquality';
import { useValueChanged } from '../../internals/useValueChanged';
import { useOpenInteractionType } from '../../utils/popups/interactions/useOpenInteractionType';
import { normalizeScrollOffset } from '../../utils/scrollEdges';
import { getMaxScrollTop } from '../popup/utils';
import { mergeProps } from '../../merge-props';
import { NOOP } from '../../internals/noop';
import { getHiddenInputType } from '../../internals/getHiddenInputType';
import { useSingleAnchorPopupRoot } from '../../utils/popups/popupRoot';
import { createInitialPopupStoreState, createPopupStoreContext } from '../../utils/popups/store';
import { handleHiddenInputInvalid } from '../../internals/handleHiddenInputInvalid';
import type { HTMLProps } from '../../internals/types';
import { SelectFilterProviderContext } from '../filter-provider/SelectFilterProviderContext';

/** Set by the filter root, which keeps real focus on its input inside the popup. */
interface SelectRootInternalProps<
  Value,
  Multiple extends boolean | undefined,
> extends SelectRoot.Props<Value, Multiple> {
  /**
   * Whether the select is wrapped in `Select.FilterProvider`. Real focus stays on `Select.Input`
   * while the list is navigated with `aria-activedescendant`.
   */
  filterable?: boolean | undefined;
  allowEscape?: boolean | undefined;
  resetOnPointerLeave?: boolean | undefined;
}

/**
 * Solid-only: a props bag of an interaction hook that can be missing while the hook is disabled
 * (upstream rebuilds the merged bags when it changes), as one live props object.
 */
function liveBag(read: () => HTMLProps | undefined): HTMLProps {
  return createLiveProps(() => read() ?? (EMPTY_OBJECT as HTMLProps));
}

export function SelectRootInternal<Value, Multiple extends boolean | undefined = false>(
  props: SelectRootInternalProps<Value, Multiple>,
): JSX.Element {
  const defaultValue = () => props.defaultValue ?? null;
  const disabledProp = () => props.disabled ?? false;
  const readOnly = () => props.readOnly ?? false;
  const required = () => props.required ?? false;
  const modal = () => props.modal ?? true;
  const multiple = () => props.multiple ?? false;
  const isItemEqualToValue = () => props.isItemEqualToValue ?? defaultItemEquality;
  const highlightItemOnHover = () => props.highlightItemOnHover ?? true;
  // Solid: fixed for the store's lifetime (see `SelectStoreContext.filterable`).
  const filterable = untrack(() => props.filterable ?? false);

  const { clearErrors } = useFormContext();
  const fieldRootContext = useFieldRootContext();
  const { setDirty, setTouched, setFocused, validation, setValidityData } =
    fieldRootContext;

  const generatedId = useLabelableId({
    get id() {
      return props.id;
    },
  });

  const disabled = () => fieldRootContext.disabled || disabledProp();
  const name = () => fieldRootContext.name ?? props.name;

  const [value, setValueUnwrapped] = useControlled<any>({
    controlled: () => props.value,
    default: untrack(() => (multiple() ? (defaultValue() ?? EMPTY_ARRAY) : defaultValue())),
    name: 'Select',
    state: 'value',
  });

  const listRef: { current: Array<HTMLElement | null> } = { current: [] };
  const labelsRef: { current: Array<string | null> } = { current: [] };
  const popupRef: { current: HTMLDivElement | null } = { current: null };
  const scrollHandlerRef: { current: ((el: HTMLDivElement) => void) | null } = { current: null };
  const scrollArrowsMountedCountRef = { current: 0 };
  const valueRef: { current: HTMLSpanElement | null } = { current: null };
  const valuesRef: { current: Array<any> } = { current: [] };
  const typingRef = { current: false };
  const firstItemTextRef: { current: HTMLElement | null } = { current: null };
  const itemTextRefsRef: { current: ReadonlyArray<{ current: HTMLElement | null }> } = {
    current: EMPTY_ARRAY,
  };
  const selectionRef = {
    current: {
      allowSelectedMouseUp: false,
      allowUnselectedMouseUp: false,
      dragY: 0,
    },
  };
  const alignItemWithTriggerActiveRef = { current: false };
  const initialValueRef = { current: untrack(value) };

  // Calls `onOpenChange` for every open change that isn't ignored, then applies the select's own
  // handling of an accepted change before the store commits it.
  const handleOpenChange = (nextOpen: boolean, eventDetails: SelectRoot.OpenChangeEventDetails) => {
    props.onOpenChange?.(nextOpen, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    if (
      !nextOpen &&
      (eventDetails.reason === REASONS.focusOut || eventDetails.reason === REASONS.outsidePress)
    ) {
      setTouched(true);
      setFocused(false);

      if (fieldRootContext.validationMode === 'onBlur') {
        validation.commit(untrack(value));
      }
    }
  };

  const { store, open } = useSingleAnchorPopupRoot(
    {
      get open() {
        return props.open;
      },
      get defaultOpen() {
        return props.defaultOpen ?? false;
      },
      onOpenChange: handleOpenChange,
      get onOpenChangeComplete() {
        return props.onOpenChangeComplete;
      },
      get actionsRef() {
        return props.actionsRef;
      },
    },
    (initialState, defaultPopupId) =>
      new SelectStore(
        {
          ...createInitialPopupStoreState(defaultPopupId),
          ...initialState,
          id: generatedId(),
          labelId: undefined,
          modal: modal(),
          selectionMode: multiple() ? 'multiple' : 'single',
          disabled: disabled(),
          readOnly: readOnly(),
          required: required(),
          highlightItemOnHover: highlightItemOnHover(),
          itemToStringLabel: props.itemToStringLabel,
          itemToStringValue: props.itemToStringValue,
          isItemEqualToValue: isItemEqualToValue(),
          selectedValue: value(),
          items: props.items,
          forceMounted: false,
          openMethod: null,
          instantType: undefined,
          activeIndex: null,
          selectedIndex: null,
          itemRoot: {
            props: EMPTY_OBJECT as HTMLProps,
            multiple: multiple(),
            disabled: disabled(),
            readOnly: readOnly(),
            isItemEqualToValue: isItemEqualToValue(),
          },
          triggerElement: null,
          listElement: null,
          popupSide: null,
          scrollUpArrowVisible: false,
          scrollDownArrowVisible: false,
          hasScrollArrows: false,
          keyboardOpen: false,
          navigateFromSelected: false,
          inputProps: EMPTY_OBJECT as HTMLProps,
          highlightedItem: undefined,
          itemValues: EMPTY_ARRAY,
          selectionAnchor: value(),
        },
        {
          ...createPopupStoreContext(),
          isItemEqualToValue: isItemEqualToValue(),
          setValue: NOOP,
          onItemToggle: NOOP,
          handleScrollArrowVisibility: NOOP,
          syncHighlight: NOOP,
          listRef,
          popupRef,
          scrollHandlerRef,
          scrollArrowsMountedCountRef,
          valueRef,
          valuesRef,
          labelsRef,
          typingRef,
          selectionRef,
          firstItemTextRef,
          itemTextRefsRef,
          alignItemWithTriggerActiveRef,
          initialValueRef,
          filterable,
        },
        selectors,
      ),
  );

  const { openMethod, triggerProps: interactionTypeProps } = useOpenInteractionType(open);

  const activeIndex = store.useState('activeIndex');
  const selectedIndex = store.useState('selectedIndex');
  const keyboardOpen = store.useState('keyboardOpen');
  const navigateFromSelected = store.useState('navigateFromSelected');

  const previousOpenMethod = usePreviousValue(openMethod);
  const renderedOpenMethod = () => openMethod() ?? previousOpenMethod();

  const fieldStringValue = createMemo(() => {
    const currentValue = value();
    if (multiple() && Array.isArray(currentValue)) {
      return currentValue.map((item) => stringifyAsValue(item, props.itemToStringValue));
    }
    return stringifyAsValue(currentValue, props.itemToStringValue);
  });

  // In multiple mode the shared input is nameless; per-value entries are submitted via
  // `hiddenInputs`, so its value is irrelevant.
  const serializedValue = () => (multiple() ? '' : (fieldStringValue() as string));

  const controlRef = {
    get current() {
      return store.state.triggerElement;
    },
  };
  const getStringifiedValueForForm = () => untrack(fieldStringValue);

  useRegisterFieldControl(
    controlRef,
    generatedId,
    value,
    getStringifiedValueForForm,
    () => !disabled(),
    () => props.name,
  );

  // Mirror the `hasSelectedValue` store selector so the Field's filled state agrees with the
  // trigger/value placeholder semantics (a value serializing to `''` counts as empty).
  const hasSelectedValue = () => {
    const currentValue = value();
    return multiple()
      ? Array.isArray(currentValue) && currentValue.length > 0
      : currentValue != null && serializedValue() !== '';
  };

  // Solid: the filled state is a source FieldRoot reads (upstream: `setFilled` from an effect).
  onCleanup(fieldRootContext.registerFilledSource(hasSelectedValue));

  useValueChanged(value, () => {
    // Solid: runs in an effect's apply phase, so the latest values are read untracked.
    untrack(() => {
      const currentValue = value();
      clearErrors(name());
      setDirty(
        isSelectedValueDirty(
          currentValue,
          fieldRootContext.validityData.initialValue,
          isItemEqualToValue(),
        ),
      );

      validation.change(currentValue);
    });
  });

  const setValue = (
    nextValue: any,
    eventDetails: SelectRoot.ChangeEventDetails,
    toggledItem?: { value: unknown },
  ) => {
    props.onValueChange?.(nextValue, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    setValueUnwrapped(nextValue);
    if (toggledItem) {
      store.context.onItemToggle(toggledItem.value, eventDetails);
    }
  };

  const handleScrollArrowVisibility = (scroller: HTMLElement) => {
    const maxScrollTop = getMaxScrollTop(scroller);
    const scrollTop = normalizeScrollOffset(scroller.scrollTop, maxScrollTop);
    const shouldShowUp = scrollTop > 0;
    const shouldShowDown = scrollTop < maxScrollTop;

    store.set('scrollUpArrowVisible', shouldShowUp);
    store.set('scrollDownArrowVisible', shouldShowDown);
  };

  // `readOnly` locks the value, not the interaction: the popup can be opened and browsed so the
  // user can see the available options and which one is selected. Committing a value is blocked
  // separately in `SelectItem` and in the hidden input's autofill handler.
  const click = useClick(store, {
    get enabled() {
      return !disabled();
    },
    event: 'mousedown',
  });

  const dismiss = useDismiss(store);

  // The navigation event behind the next highlight change, reported as its reason.
  const highlightEventRef: { current: Event | undefined } = { current: undefined };
  const reportedHighlightRef: { current: { index: number | null; value: any } } = {
    current: {
      index: null,
      value: undefined,
    },
  };

  // Runs when `activeIndex` commits and when the items settle: filtering can move another item
  // into the highlighted index, so the value is compared too.
  function syncHighlight() {
    untrack(() => {
      const index = store.state.activeIndex;
      const item = index === null ? undefined : listRef.current[index];
      // An item removed in this commit stays registered until the list flushes, and syncs again
      // then.
      if (item?.isConnected === false) {
        return;
      }
      // A filterable select points its input's `aria-activedescendant` at the element.
      if (filterable) {
        store.set('highlightedItem', item ?? undefined);
      }
      const itemValue = index === null ? undefined : valuesRef.current[index];
      const reported = reportedHighlightRef.current;
      // A hole is an index whose item hasn't registered its value yet; it syncs once it does.
      if (
        (index !== null && itemValue === undefined) ||
        (index === reported.index &&
          compareItemEquality(itemValue, reported.value, isItemEqualToValue()))
      ) {
        return;
      }
      const event = highlightEventRef.current;
      highlightEventRef.current = undefined;
      reportedHighlightRef.current = { index, value: itemValue };
      props.onItemHighlighted?.(
        itemValue,
        createGenericEventDetails(getHighlightReason(event), event, { index: index ?? -1 }),
      );
    });
  }

  createEffect(activeIndex, () => store.context.syncHighlight());

  const navigationSelectedIndex = () =>
    filterable && !navigateFromSelected() ? null : selectedIndex();

  const listNavigation = useListNavigation(store, {
    get enabled() {
      return !disabled();
    },
    listRef,
    get activeIndex() {
      return activeIndex();
    },
    get selectedIndex() {
      return navigationSelectedIndex();
    },
    disabledIndices: EMPTY_ARRAY,
    virtual: filterable,
    // A filterable select keeps DOM focus on its input. Like an ordinary select, it opens on the
    // selected option; without one, keyboard opens highlight the first option, or the last with
    // ArrowUp. The input remains part of the arrow-key loop.
    get focusItemOnOpen() {
      return filterable ? keyboardOpen() || navigationSelectedIndex() !== null : undefined;
    },
    loopFocus: filterable,
    get allowEscape() {
      return props.allowEscape;
    },
    get resetOnPointerLeave() {
      return props.resetOnPointerLeave;
    },
    onNavigate(nextActiveIndex, event) {
      // Retain the highlight while transitioning out.
      if (nextActiveIndex === null && !untrack(open)) {
        return;
      }

      if (nextActiveIndex !== store.state.activeIndex) {
        highlightEventRef.current = event;
      }
      store.set('activeIndex', nextActiveIndex);
    },
    get focusItemOnHover() {
      return highlightItemOnHover();
    },
  });

  const typeahead = usePopupTypeahead(store, {
    // Typeahead on an open popup only moves the highlight, so it remains available while
    // `readOnly`. The closed-trigger variant commits a value instead, so it doesn't. In an open
    // filterable select the input owns typing, so typeahead would race the filter query.
    get enabled() {
      return !disabled() && (open() ? !filterable : !readOnly() && !multiple());
    },
    listRef: labelsRef,
    get activeIndex() {
      return activeIndex();
    },
    get selectedIndex() {
      return selectedIndex();
    },
    // Skip disabled items while matching so typeahead advances to the next selectable item
    // (a click can never select a disabled item and native `<select>` skips them too). Resolve
    // the disabled state from the element via the attribute-only `isElementDisabled` so the
    // hidden, force-mounted items used for closed-trigger typeahead aren't dropped by the
    // `elementsRef`/visibility filter that `disabledIndices` deliberately sidesteps.
    disabledIndices: (index) => isElementDisabled(listRef.current[index]),
    onMatch(index, event) {
      if (untrack(open)) {
        if (index !== store.state.activeIndex) {
          highlightEventRef.current = event;
        }
        store.set('activeIndex', index);
      } else {
        setValue(valuesRef.current[index], createChangeEventDetails(REASONS.none));
      }
    },
    onTyping(typing) {
      typingRef.current = typing;
    },
  });

  // In a filterable select the input holds real focus, so it takes the navigation's
  // reference props (`aria-activedescendant` and the key handling) and the trigger keeps only
  // the props that open the popup.
  const openTriggerProps = createLiveProps((): HTMLProps => {
    if (!filterable) {
      return (listNavigation.reference ?? EMPTY_OBJECT) as HTMLProps;
    }
    if (!listNavigation.trigger) {
      return EMPTY_OBJECT as HTMLProps;
    }
    // Focusing the trigger while the popup is open must not seed the virtual highlight.
    const { onFocus, ...rest } = listNavigation.trigger as HTMLProps;
    return rest;
  });

  store.useSyncedValue('inputProps', () =>
    filterable
      ? ((listNavigation.reference ?? EMPTY_OBJECT) as HTMLProps)
      : (EMPTY_OBJECT as HTMLProps),
  );

  // `Select.Trigger` applies the id itself from the store, so it's deliberately not merged here.
  const mergedTriggerProps = mergeProps<HTMLProps>(
    liveBag(() => typeahead.reference),
    openTriggerProps,
    liveBag(() => dismiss.reference),
    liveBag(() => click.reference),
    interactionTypeProps,
  );

  const popupProps = mergeProps<HTMLProps>(
    FOCUSABLE_POPUP_PROPS,
    // Keys typed in a filterable select's input bubble to the popup, including while it
    // animates out, when typeahead is enabled for the closed trigger.
    filterable ? EMPTY_OBJECT : liveBag(() => typeahead.floating),
    liveBag(() => listNavigation.floating),
    liveBag(() => dismiss.floating),
  );

  const itemProps = liveBag(() => listNavigation.item);
  const itemRoot = createMemo(() => ({
    props: itemProps,
    multiple: multiple(),
    disabled: disabled(),
    readOnly: readOnly(),
    isItemEqualToValue: isItemEqualToValue(),
  }));

  store.useContextCallback('isItemEqualToValue', isItemEqualToValue);
  store.useContextCallback('setValue', () => setValue);
  store.useContextCallback('handleScrollArrowVisibility', () => handleScrollArrowVisibility);
  store.useContextCallback('syncHighlight', () => syncHighlight);

  // React-only: `useOnFirstRender` seeds the prop bags before the parts render. The synced keys
  // below are read from their source as soon as they are synced.

  store.useSyncedValues({
    get id() {
      return generatedId();
    },
    get modal() {
      return modal();
    },
    get selectionMode() {
      return multiple() ? ('multiple' as const) : ('single' as const);
    },
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return readOnly();
    },
    get required() {
      return required();
    },
    get highlightItemOnHover() {
      return highlightItemOnHover();
    },
    get selectedValue() {
      return value();
    },
    popupProps,
    activeTriggerProps: mergedTriggerProps,
    get itemRoot() {
      return itemRoot();
    },
    get items() {
      return props.items;
    },
    get itemToStringLabel() {
      return props.itemToStringLabel;
    },
    get itemToStringValue() {
      return props.itemToStringValue;
    },
    get isItemEqualToValue() {
      return isItemEqualToValue();
    },
    get openMethod() {
      return renderedOpenMethod();
    },
  });

  const ref = useMergedRefs<HTMLInputElement>(
    untrack(() => props.inputRef),
    validation.inputRef,
  );
  // Solid: React calls the ref with `null` on unmount, which clears `validation.inputRef`
  // (outside a Field, the module-level default every control shares). Solid never does.
  onCleanup(() => {
    (ref as ((instance: HTMLInputElement | null) => void) | null)?.(null);
  });

  const hiddenInputName = () => (multiple() ? undefined : name());

  const hiddenInputValues = () => {
    const currentName = name();
    const values = fieldStringValue();
    if (!multiple() || !Array.isArray(values) || !currentName) {
      return null;
    }
    return values;
  };

  const hiddenInputs = (
    <Show when={hiddenInputValues()}>
      {(values) => (
        <For each={values()}>
          {(v) => (
            <input
              type="hidden"
              form={props.form}
              name={name()}
              value={v}
              disabled={disabled()}
            />
          )}
        </For>
      )}
    </Show>
  );

  const selection = {
    get value() {
      return value();
    },
    get multiple() {
      return multiple();
    },
  };

  const hiddenInputHandlers = {
    onFocus() {
      // Move focus to the trigger element when the hidden input is focused.
      store.state.triggerElement?.focus({
        // Supported in Chrome from 144 (January 2026)
        focusVisible: true,
      } as FocusOptions);
    },
    // Handle browser autofill.
    onChange(event: Event & { currentTarget: HTMLInputElement }) {
      const input = event.currentTarget;
      // Solid: React puts a controlled input's value back after its change event, and only an
      // accepted change re-renders it. Solid leaves the autofilled text in place, so restore the
      // rendered value here; an accepted change then writes the new one.
      const restoreRenderedValue = () => {
        input.value = untrack(serializedValue) ?? '';
      };

      // Workaround for https://github.com/react/react/issues/9023
      if (event.defaultPrevented || untrack(disabled) || untrack(readOnly)) {
        restoreRenderedValue();
        return;
      }

      const nextValue = input.value;
      restoreRenderedValue();
      const details = createChangeEventDetails(REASONS.none, event);

      function handleChange() {
        if (untrack(multiple)) {
          // Browser autofill only writes a single scalar value.
          return;
        }

        // Preserve the original serialized matching, then fall back to rendered text,
        // which browsers can autofill for primitive values like
        // `value="US">United States`.
        const nextValueLower = nextValue.toLowerCase();
        let matchingIndex = valuesRef.current.findIndex(
          (candidate) =>
            stringifyAsValue(candidate, props.itemToStringValue).toLowerCase() ===
              nextValueLower ||
            stringifyAsLabel(candidate, props.itemToStringLabel).toLowerCase() === nextValueLower,
        );

        if (matchingIndex === -1) {
          matchingIndex = valuesRef.current.findIndex(
            (_, index) => labelsRef.current[index]?.toLowerCase() === nextValueLower,
          );
        }

        const matchingValue = valuesRef.current[matchingIndex];
        if (matchingValue != null) {
          // `setValue` may be canceled by `onValueChange`; rely on `useValueChanged` to
          // mark the field dirty and run validation only when the value actually changes.
          setValue(matchingValue, details);
        }
      }

      store.set('forceMounted', true);
      queueMicrotask(handleChange);
    },
  };
  // Solid: the hidden input binds each prop directly (no spread); these are its validation
  // attributes (`aria-describedby`, `aria-invalid`).
  const hiddenInputProps = validation.getValidationProps(disabled, hiddenInputHandlers);

  return (
    <SelectRootContext value={store}>
      <SelectSelectionContext value={selection}>
        <SelectDisabledContext value={disabled}>{props.children}</SelectDisabledContext>
      </SelectSelectionContext>
      <input
        onFocus={hiddenInputHandlers.onFocus}
        onChange={hiddenInputHandlers.onChange}
        aria-describedby={hiddenInputProps['aria-describedby']}
        aria-invalid={hiddenInputProps['aria-invalid']}
        id={generatedId() && hiddenInputName() == null ? `${generatedId()}-hidden-input` : undefined}
        form={props.form}
        name={hiddenInputName()}
        type={getHiddenInputType(
          setValidityData !== NOOP,
          name(),
          props.autoComplete,
          required(),
          props.inputRef,
        )}
        autocomplete={props.autoComplete}
        value={serializedValue()}
        disabled={disabled()}
        required={required() && !(multiple() && hasSelectedValue())}
        readonly={readOnly()}
        ref={ref ?? undefined}
        style={name() ? visuallyHiddenInputCss : visuallyHiddenInputPinnedCss}
        onInvalid={handleHiddenInputInvalid}
        tabindex={-1}
        aria-hidden="true"
      />
      {hiddenInputs}
    </SelectRootContext>
  );
}

/**
 * Groups all parts of the select.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectRoot<Value, Multiple extends boolean | undefined = false>(
  props: SelectRoot.Props<Value, Multiple>,
): JSX.Element {
  const filter = useContext(SelectFilterProviderContext);
  if (filter === null) {
    return <SelectRootInternal {...props} />;
  }

  // Kept apart from the root's props, where the query's `value` would clash.
  return <filter.Root {...props} filterOptions={filter.options} />;
}

type SelectInputValue<Value, Multiple extends boolean | undefined> = Multiple extends true
  ? readonly Value[]
  : Value;

type SelectOutputValue<Value, Multiple extends boolean | undefined> = Multiple extends true
  ? Value[]
  : Value;

export interface SelectRootProps<Value, Multiple extends boolean | undefined = false> {
  children?: JSX.Element;
  /**
   * A ref to access the hidden input element.
   */
  inputRef?: ((instance: HTMLInputElement) => void) | { current: HTMLInputElement | null } | undefined;
  /**
   * Identifies the field when a form is submitted.
   */
  name?: string | undefined;
  /**
   * Identifies the form that owns the hidden input.
   * Useful when the select is rendered outside the form.
   */
  form?: string | undefined;
  /**
   * Provides a hint to the browser for autofill.
   * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/autocomplete
   */
  autoComplete?: string | undefined;
  /**
   * The id of the Select.
   */
  id?: string | undefined;
  /**
   * Whether the user must choose a value before submitting a form.
   * @default false
   */
  required?: boolean | undefined;
  /**
   * Whether the user should be unable to choose a different option from the select popup.
   * @default false
   */
  readOnly?: boolean | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Whether multiple items can be selected.
   * @default false
   */
  multiple?: Multiple | undefined;
  /**
   * Whether moving the pointer over items should highlight them.
   * Disabling this prop allows CSS `:hover` to be differentiated from the `:focus` (`data-highlighted`) state.
   * @default true
   */
  highlightItemOnHover?: boolean | undefined;
  /**
   * Callback fired when an item is highlighted or unhighlighted.
   * Receives the highlighted item value (or `undefined` if no item is highlighted) and event details with a `reason` property describing why the highlight changed.
   * The `reason` can be:
   * - `'keyboard'`: the highlight changed due to keyboard navigation or typeahead.
   * - `'pointer'`: the highlight changed due to pointer hovering. The event may be a `MouseEvent`
   *   rather than a `PointerEvent`.
   * - `'none'`: the highlight changed for another reason, such as filtering, the item list
   *   changing, or the popup opening or closing.
   */
  onItemHighlighted?:
    | ((itemValue: Value | undefined, eventDetails: SelectRoot.HighlightEventDetails) => void)
    | undefined;
  /**
   * Whether the select popup is initially open.
   *
   * To render a controlled select popup, use the `open` prop instead.
   * @default false
   */
  defaultOpen?: boolean | undefined;
  /**
   * Event handler called when the select popup is opened or closed.
   */
  onOpenChange?:
    ((open: boolean, eventDetails: SelectRootOpenChangeEventDetails) => void) | undefined;
  /**
   * Event handler called after any animations complete when the select popup is opened or closed.
   */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  /**
   * Whether the select popup is currently open.
   */
  open?: boolean | undefined;
  /**
   * Determines if the select enters a modal state when open.
   * - `true`: user interaction is limited to the select: document page scroll is locked and pointer interactions on outside elements are disabled.
   * - `false`: user interaction with the rest of the document is allowed.
   *
   * On touch devices, a `true` modal blocks outside taps but leaves the page scrollable unless the popup spans nearly the full viewport width, matching native iOS behavior.
   * @default true
   */
  modal?: boolean | undefined;
  /**
   * A ref to imperative actions.
   * - `unmount`: Ends the closing phase of the select after an externally controlled closing animation finishes.
   * Call `preventUnmountOnClose()` in `onOpenChange` first, otherwise the select completes closing on its own.
   * Whether it leaves the DOM is decided by `keepMounted` on the portal.
   * - `close`: Closes the select imperatively when called.
   */
  actionsRef?: { current: SelectRootActions | null } | undefined;
  /**
   * Data structure of the items rendered in the select popup.
   * When specified, `<Select.Value>` renders the label of the selected item instead of the raw value.
   * @example
   * ```tsx
   * const items = {
   *   sans: 'Sans-serif',
   *   serif: 'Serif',
   *   mono: 'Monospace',
   *   cursive: 'Cursive',
   * };
   * <Select.Root items={items} />
   * ```
   */
  items?:
    | Record<string, JSX.Element>
    | ReadonlyArray<{ label: JSX.Element; value: any }>
    | ReadonlyArray<Group<any>>
    | undefined;
  /**
   * When the item values are objects (`<Select.Item value={object}>`), this function converts the object value to a string representation for display in the trigger.
   * If the shape of the object is `{ value, label }`, the label will be used automatically without needing to specify this prop.
   */
  itemToStringLabel?: ((itemValue: Value) => string) | undefined;
  /**
   * When the item values are objects (`<Select.Item value={object}>`), this function converts the object value to a string representation for form submission.
   * If the shape of the object is `{ value, label }`, the value will be used automatically without needing to specify this prop.
   */
  itemToStringValue?: ((itemValue: Value) => string) | undefined;
  /**
   * Custom comparison logic used to determine if a select item value matches the current selected value. Useful when item values are objects without matching referentially.
   * Defaults to `Object.is` comparison.
   */
  isItemEqualToValue?: ((itemValue: Value, value: Value) => boolean) | undefined;
  /**
   * The uncontrolled value of the select when it's initially rendered.
   *
   * To render a controlled select, use the `value` prop instead.
   */
  defaultValue?: SelectInputValue<Value, Multiple> | null | undefined;
  /**
   * The value of the select. Use when controlled.
   */
  value?: SelectInputValue<Value, Multiple> | null | undefined;
  /**
   * Event handler called when the value of the select changes.
   */
  onValueChange?:
    | ((
        value: SelectOutputValue<Value, Multiple> | (Multiple extends true ? never : null),
        eventDetails: SelectRootChangeEventDetails,
      ) => void)
    | undefined;
}

export interface SelectRootState {}

export interface SelectRootActions {
  unmount: () => void;
  close: () => void;
}

export type SelectRootChangeEventReason =
  | typeof REASONS.triggerPress
  | typeof REASONS.outsidePress
  | typeof REASONS.escapeKey
  | typeof REASONS.windowResize
  | typeof REASONS.itemPress
  | typeof REASONS.focusOut
  | typeof REASONS.listNavigation
  | typeof REASONS.cancelOpen
  | typeof REASONS.imperativeAction
  | typeof REASONS.none;

export type SelectRootOpenChangeEventDetails = SelectRootChangeEventDetails & {
  /** Prevents the popup from unmounting until the `unmount` action is called. */
  preventUnmountOnClose: () => void;
};

export type SelectRootChangeEventDetails = BaseUIChangeEventDetails<SelectRootChangeEventReason>;

export type SelectRootHighlightEventReason =
  typeof REASONS.keyboard | typeof REASONS.pointer | typeof REASONS.none;

export type SelectRootHighlightEventDetails = BaseUIHighlightEventDetails<
  SelectRootHighlightEventReason,
  {
    /**
     * The index of the highlighted item among the rendered items, or `-1` when no item is
     * highlighted. In a filterable select, only the items that match the query are rendered.
     */
    index: number;
  }
>;

export namespace SelectRoot {
  export type Props<Value, Multiple extends boolean | undefined = false> = SelectRootProps<
    Value,
    Multiple
  >;
  export type State = SelectRootState;
  export type Actions = SelectRootActions;
  export type ChangeEventReason = SelectRootChangeEventReason;
  export type ChangeEventDetails = SelectRootChangeEventDetails;
  export type OpenChangeEventDetails = SelectRootOpenChangeEventDetails;
  export type HighlightEventReason = SelectRootHighlightEventReason;
  export type HighlightEventDetails = SelectRootHighlightEventDetails;
}
