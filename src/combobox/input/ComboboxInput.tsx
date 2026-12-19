// Port of packages/react/src/combobox/input/ComboboxInput.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props. Store and
//   context reads are accessors, the state is a getter object and the handlers read the latest
//   values when they fire. Events are native, so `event.nativeEvent` is the event itself.
// - The value is written to the element imperatively, only when it differs (see
//   `writeRenderedValue`), so it is not among the props a `render` function receives.
// - React's `onChange` on a text input becomes `onInput`. React puts a controlled input's value
//   back after its change event when the value didn't change; here the handler writes the rendered
//   value back once the change has flushed.
// - The input element's spread reads `inputElement` (the Root's combobox role props), so the
//   element is published to the store in `onSettled` instead of from its ref, and cleared in
//   `onCleanup` (Solid never calls refs with `null`).
// - The start dismiss button is inserted before the input imperatively: inserting a sibling from a
//   `<Show>` in the same fragment re-inserts the input and drops its focus.
// - With a positioner parent, the element is created inside the default `FieldRootContext`
//   provider so its render prop resolves it, as upstream.
import { children, createEffect, flush, merge, omit, onCleanup, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { platform } from '../../base-utils/platform';
import { createLiveProps } from '../../base-utils/createLiveProps';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  useComboboxDisabledContext,
  useComboboxInputValueContext,
  useComboboxRootContext,
} from '../root/ComboboxRootContext';
import { triggerStateAttributesMapping } from '../utils/stateAttributesMapping';
import type { FieldRootState } from '../../field/root/FieldRoot';
import {
  DEFAULT_FIELD_ROOT_CONTEXT,
  FieldRootContext,
  useFieldRootContext,
} from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { DEFAULT_FIELD_STATE_ATTRIBUTES } from '../../internals/field-constants/constants';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { useComboboxChipsContext } from '../chips/ComboboxChipsContext';
import { stopEvent } from '../../utils/popups/event';
import { useComboboxPositionerContext } from '../positioner/ComboboxPositionerContext';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { getHighlightReason } from '../../utils/getHighlightReason';
import type { Side } from '../../internals/useAnchorPositioning';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { ComboboxInternalDismissButton } from '../utils/ComboboxInternalDismissButton';
import {
  clickHighlightedItem,
  getChipNavigationKeys,
  useListEmpty,
  usePopupSide,
} from '../utils/parts';

type InputEventWithTarget<E extends Event> = E & { currentTarget: HTMLInputElement };

/**
 * A text input to search for items in the list.
 * Renders an `<input>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxInput(componentProps: ComboboxInput.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'disabled',
    'id',
    'style',
  ) as HTMLProps;

  const fieldRootContext = useFieldRootContext();
  const { setTouched, validation } = fieldRootContext;
  const labelableContext = useLabelableContext();
  const chipsRef = useComboboxChipsContext();
  const positioning = useComboboxPositionerContext(true);
  const hasPositionerParent = Boolean(positioning);
  const store = useComboboxRootContext();
  // `inputValue` can't be placed in the store.
  // https://github.com/mui/base-ui/issues/2703
  const inputValue = useComboboxInputValueContext();
  const direction = useDirection();

  const required = store.useState('required');
  const comboboxDisabled = useComboboxDisabledContext();
  const readOnly = store.useState('readOnly');
  const name = store.useState('name');
  const form = store.useState('form');
  const selectionMode = store.useState('selectionMode');
  const autoHighlightMode = store.useState('autoHighlight');
  const inputProps = store.useState('inputProps');
  const triggerProps = store.useState('triggerProps', true);
  const open = store.useState('open');
  const mounted = store.useState('mounted');
  const selectedValue = store.useState('selectedValue');
  const rootId = store.useState('id');
  const inline = store.useState('inline');
  const modal = store.useState('modal');

  const autoHighlightEnabled = () => Boolean(autoHighlightMode());
  const popupSide = usePopupSide(store);
  const disabled = () =>
    fieldRootContext.disabled || comboboxDisabled() || (componentProps.disabled ?? false);
  const listEmpty = useListEmpty();

  const setFocused = useSetFieldFocused(disabled, store.context.inputRef);

  const isInsidePopup = () => hasPositionerParent || inline();
  const focusManagerModal = () => !isInsidePopup() || modal();
  const id = useBaseUiId(() => componentProps.id ?? (!isInsidePopup() ? rootId() : undefined));
  const fieldStateForInput = hasPositionerParent
    ? DEFAULT_FIELD_STATE_ATTRIBUTES
    : fieldRootContext.state;

  const [composingValue, setComposingValue] = signal<string | null>(null);
  const isComposingRef = { current: false };
  const lastActiveIndexRef: { current: number | null } = { current: null };

  // Restore the saved highlight on refocus only within the same open cycle.
  createEffect(open, (isOpen) => {
    if (!isOpen) {
      lastActiveIndexRef.current = null;
    }
  });

  const inputOwnsFormValue = () => selectionMode() === 'none' && !hasPositionerParent;

  function setInputElement(element: HTMLInputElement | null) {
    untrack(() => {
      const nextIsInsidePopup = hasPositionerParent || store.state.inline;

      if (nextIsInsidePopup && !store.state.hasInputValue) {
        store.context.setInputValue('', createChangeEventDetails(REASONS.none));
      }

      store.update({
        inputElement: element,
        inputInsidePopup: nextIsInsidePopup,
        inputOwnsFormValue: inputOwnsFormValue(),
      });
    });
  }

  // Solid: see the file header.
  let inputElement: HTMLInputElement | null = null;
  onSettled(() => {
    if (inputElement) {
      setInputElement(inputElement);
    }
  });
  onCleanup(() => {
    if (store.context.inputRef.current === inputElement) {
      store.context.inputRef.current = null;
    }
    if (inputElement && store.state.inputElement === inputElement) {
      setInputElement(null);
    }
    inputElement = null;
  });

  const validationProps: HTMLProps = hasPositionerParent
    ? elementProps
    : validation.getValidationProps(disabled, elementProps);

  function clearHighlight(event: Event) {
    store.context.setIndices({
      activeIndex: null,
      selectedIndex: null,
      type: getHighlightReason(event),
      event,
    });
  }

  const renderedValue = () => composingValue() ?? inputValue();

  // Solid: the rendered value is written to the element only when it differs, as React does for
  // controlled inputs. A JSX `value` prop would be assigned on every change, which moves the caret
  // (user-event reads any assignment as a programmatic change).
  function writeRenderedValue(input: HTMLInputElement, value: unknown) {
    const stringValue = value == null ? '' : String(value);
    if (input.value !== stringValue) {
      input.value = stringValue;
    }
  }
  createEffect(renderedValue, (value) => {
    if (inputElement) {
      writeRenderedValue(inputElement, value);
    }
  });

  // Solid: see the file header.
  function restoreRenderedValue(input: HTMLInputElement) {
    queueMicrotask(() => {
      // Commit the writes the handler made first, so a value the change produced is not
      // overwritten with the previous one.
      flush();
      writeRenderedValue(input, untrack(renderedValue));
    });
  }

  const state: ComboboxInputState = merge(fieldStateForInput, {
    get open() {
      return open();
    },
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return readOnly();
    },
    get popupSide() {
      return popupSide();
    },
    get listEmpty() {
      return listEmpty();
    },
  }) as ComboboxInputState;

  const defaultProps: HTMLProps = createLiveProps(() => ({
    ...(inputOwnsFormValue() && name() && { name: name() }),
  }));

  const ownProps: Record<string, any> = {
    get 'aria-readonly'() {
      return readOnly() ? 'true' : undefined;
    },
    get 'aria-required'() {
      return required() ? 'true' : undefined;
    },
    get 'aria-labelledby'() {
      return labelableContext.labelId;
    },
    get disabled() {
      return disabled();
    },
    get readonly() {
      return readOnly();
    },
    get required() {
      return selectionMode() === 'none' ? required() : undefined;
    },
    get form() {
      return form();
    },
    get id() {
      return id();
    },
    onFocus() {
      setFocused(true);

      if (!store.state.inline) {
        return;
      }

      const nextActiveIndex = lastActiveIndexRef.current;
      lastActiveIndexRef.current = null;

      if (
        nextActiveIndex == null ||
        // `valuesRef` can be sparse, so guard against restoring a removed slot.
        !Object.hasOwn(store.context.valuesRef.current, nextActiveIndex)
      ) {
        return;
      }

      store.context.setIndices({ activeIndex: nextActiveIndex });
    },
    onBlur() {
      setTouched(true);
      setFocused(false);

      const activeIndex = store.state.activeIndex;
      if (store.state.inline && activeIndex !== null && store.state.autoHighlight !== 'always') {
        lastActiveIndexRef.current = activeIndex;
        store.context.setIndices({ activeIndex: null });
      }

      if (fieldRootContext.validationMode === 'onBlur') {
        const valueToValidate =
          store.state.selectionMode === 'none' ? untrack(inputValue) : store.state.selectedValue;
        validation.commit(valueToValidate);
      }
    },
    onCompositionStart(event: InputEventWithTarget<CompositionEvent>) {
      if (platform.os.android) {
        return;
      }
      isComposingRef.current = true;
      setComposingValue(event.currentTarget.value);
    },
    onCompositionEnd(event: InputEventWithTarget<CompositionEvent>) {
      isComposingRef.current = false;
      const next = event.currentTarget.value;
      setComposingValue(null);
      store.context.setInputValue(next, createChangeEventDetails(REASONS.inputChange, event));
    },
    onInput(event: InputEventWithTarget<InputEvent>) {
      untrack(() => {
        const nativeEvent = event;
        const currentTarget = event.currentTarget;
        const isOpen = store.select('open');
        const isReadOnly = store.state.readOnly;
        const isDisabled = disabled();
        // Autofill may not provide `inputType` (Chrome) or may report
        // `insertReplacementText` (Firefox).
        const inputType = nativeEvent.inputType;
        const autofillLikeInput = !inputType || inputType === 'insertReplacementText';
        // During composition the input is always considered typed into.
        const shouldOpenOnInput = isComposingRef.current || !autofillLikeInput;

        restoreRenderedValue(currentTarget);

        function maybeOpenOnInput(trimmed: string) {
          if (isReadOnly || isDisabled || !trimmed || !shouldOpenOnInput) {
            return;
          }

          store.setOpen(true, createChangeEventDetails(REASONS.inputChange, nativeEvent));
          // When autoHighlight is enabled, keep the highlight (will be set to 0 in root).
          if (!autoHighlightEnabled()) {
            clearHighlight(nativeEvent);
          }
        }

        // During IME composition, avoid propagating controlled updates to prevent
        // filtering the options prematurely so `Empty` won't show incorrectly.
        // We can't rely on this check for Android due to how it handles composition
        // events with some keyboards (e.g. Samsung keyboard with predictive text on
        // treats all text as always-composing).
        // https://github.com/mui/base-ui/issues/2942
        if (isComposingRef.current) {
          const nextVal = currentTarget.value;
          setComposingValue(nextVal);

          if (nextVal === '' && !store.state.openOnInputClick && !store.state.inputInsidePopup) {
            store.setOpen(false, createChangeEventDetails(REASONS.inputClear, nativeEvent));
          }

          const trimmed = nextVal.trim();
          const shouldMaintainHighlight = autoHighlightEnabled() && trimmed !== '';

          maybeOpenOnInput(trimmed);

          if (isOpen && store.state.activeIndex !== null && !shouldMaintainHighlight) {
            clearHighlight(nativeEvent);
          }

          return;
        }

        const inputChangeDetails = createChangeEventDetails(REASONS.inputChange, nativeEvent);
        store.context.setInputValue(currentTarget.value, inputChangeDetails);

        if (inputChangeDetails.isCanceled) {
          return;
        }

        const empty = currentTarget.value === '';
        const clearDetails = createChangeEventDetails(REASONS.inputClear, nativeEvent);

        if (empty && !store.state.inputInsidePopup) {
          if (selectionMode() === 'single') {
            store.context.setSelectedValue(null, clearDetails);
          }

          if (!store.state.openOnInputClick) {
            store.setOpen(false, clearDetails);
          }
        }

        maybeOpenOnInput(currentTarget.value.trim());

        // When the user types, ensure the list resets its highlight so that
        // virtual focus returns to the input (aria-activedescendant is
        // cleared).
        if (isOpen && store.state.activeIndex !== null && !autoHighlightEnabled()) {
          clearHighlight(nativeEvent);
        }
      });
    },
    onKeyDown(event: InputEventWithTarget<KeyboardEvent>) {
      untrack(() => {
        if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) {
          return;
        }

        const isOpen = store.select('open');
        const isReadOnly = store.state.readOnly;

        if (disabled() || isReadOnly) {
          // Browsing can highlight an item, and Enter there must not submit the form.
          if (isReadOnly && event.key === 'Enter' && isOpen && store.state.activeIndex !== null) {
            stopEvent(event);
          }
          return;
        }

        const input = event.currentTarget;
        const scrollAmount = input.scrollWidth - input.clientWidth;
        const isRTL = direction() === 'rtl';
        const currentSelectionMode = store.state.selectionMode;
        const currentSelectedValue = store.state.selectedValue;

        if (event.key === 'Home') {
          stopEvent(event);
          const cursor = platform.engine.gecko && isRTL ? input.value.length : 0;
          input.setSelectionRange(cursor, cursor);
          input.scrollLeft = 0;
          return;
        }

        if (event.key === 'End') {
          stopEvent(event);
          const cursor = platform.engine.gecko && isRTL ? 0 : input.value.length;
          input.setSelectionRange(cursor, cursor);
          input.scrollLeft = isRTL ? -scrollAmount : scrollAmount;
          return;
        }

        if (!mounted() && event.key === 'Escape') {
          const isClear =
            currentSelectionMode === 'multiple' && Array.isArray(currentSelectedValue)
              ? currentSelectedValue.length === 0
              : currentSelectedValue === null;

          const details = createChangeEventDetails(REASONS.escapeKey, event);
          const value = currentSelectionMode === 'multiple' ? [] : null;
          store.context.setInputValue('', details);
          store.context.setSelectedValue(value, details);

          if (!isClear && !store.state.inline && !details.isPropagationAllowed) {
            event.stopPropagation();
          }

          return;
        }

        // Handle deletion when the input is empty.
        if (
          chipsRef &&
          event.key === 'Backspace' &&
          input.value === '' &&
          Array.isArray(currentSelectedValue) &&
          currentSelectedValue.length > 0
        ) {
          const renderedChipsCount = chipsRef.current.length;
          const removalIndex =
            renderedChipsCount > 0 ? renderedChipsCount - 1 : currentSelectedValue.length - 1;

          const newValue = currentSelectedValue.filter(
            (_: any, index: number) => index !== removalIndex,
          );
          // If the removed item was also the active (highlighted) item, clear highlight
          clearHighlight(event);
          store.context.setSelectedValue(newValue, createChangeEventDetails(REASONS.none, event));
          return;
        }

        // Move to the last chip from the start of the input.
        if (
          chipsRef &&
          event.key === getChipNavigationKeys(direction())[0] &&
          (input.selectionStart ?? 0) === 0 &&
          currentSelectedValue.length > 0
        ) {
          event.preventDefault();
          chipsRef.current[chipsRef.current.length - 1]?.focus();
        }

        // event.isComposing
        if (event.which === 229) {
          return;
        }

        // Space types into a non-empty input, and otherwise selects the highlighted item.
        if (event.key === ' ' && isOpen && input.value === '') {
          stopEvent(event);
          if (store.state.activeIndex !== null) {
            clickHighlightedItem(store, store.state.activeIndex, event);
          }
          return;
        }

        if (event.key === 'Enter' && isOpen) {
          const activeIndex = store.state.activeIndex;

          if (activeIndex === null) {
            if (store.state.inline) {
              return;
            }

            // Allow form submission when no item is highlighted.
            store.setOpen(false, createChangeEventDetails(REASONS.none, event));
            return;
          }

          stopEvent(event);
          clickHighlightedItem(store, activeIndex, event);
        }
      });
    },
  };

  const renderElement = () =>
    useRenderElement('input', componentProps, {
      state,
      ref: [
        store.context.inputRef,
        (element: HTMLInputElement) => {
          inputElement = element;
        },
      ],
      props: [
        createLiveProps(() => inputProps() as HTMLProps),
        createLiveProps(() => triggerProps() as HTMLProps),
        defaultProps,
        ownProps,
        validationProps,
      ],
      stateAttributesMapping: triggerStateAttributesMapping,
    });

  const renderedInput = hasPositionerParent ? (
    <FieldRootContext value={DEFAULT_FIELD_ROOT_CONTEXT}>{renderElement()}</FieldRootContext>
  ) : (
    renderElement()
  );

  // Solid: the start dismiss button is inserted imperatively (see the file header).
  const dismissButtonRef: { current: HTMLSpanElement | null } = { current: null };
  const dismissButton = children(() => <ComboboxInternalDismissButton ref={dismissButtonRef} />);
  const getDismissButton = () => dismissButton.toArray()[0] as HTMLSpanElement | undefined;
  function removeDismissButton(button: HTMLSpanElement | undefined) {
    button?.remove();
    if (button && store.context.startDismissRef.current === button) {
      store.context.startDismissRef.current = null;
    }
  }
  createEffect(
    () => [open() && focusManagerModal(), getDismissButton()] as const,
    ([showDismiss, button]) => {
      const input = inputElement;
      if (!button) {
        return;
      }
      if (showDismiss && input?.parentNode) {
        input.parentNode.insertBefore(button, input);
        store.context.startDismissRef.current = button;
      } else {
        removeDismissButton(button);
      }
    },
  );
  onCleanup(() => {
    removeDismissButton(untrack(getDismissButton));
  });

  return renderedInput;
}

export interface ComboboxInputState extends FieldRootState {
  /**
   * Whether the corresponding popup is open.
   */
  open: boolean;
  /**
   * Indicates which side the corresponding popup is positioned relative to its anchor.
   */
  popupSide: Side | null;
  /**
   * Present when the corresponding items list is empty.
   */
  listEmpty: boolean;
  /**
   * Whether the component should ignore user edits.
   */
  readOnly: boolean;
}

export interface ComboboxInputProps extends BaseUIComponentProps<'input', ComboboxInputState> {
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | undefined;
}

export namespace ComboboxInput {
  export type State = ComboboxInputState;
  export type Props = ComboboxInputProps;
}
