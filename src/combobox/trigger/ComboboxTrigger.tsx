// Port of packages/react/src/combobox/trigger/ComboboxTrigger.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props. Store and
//   context reads are accessors, the state is a getter object and the handlers read the latest
//   values when they fire. Events are native.
// - Solid never calls refs with `null`, so the trigger clears `triggerElement` in `onCleanup`.
// - Without a `render` prop, the element is rendered with its attributes bound directly (see the
//   fast path below).
import { omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useTimeout } from '../../base-utils/useTimeout';
import { ownerDocument } from '../../base-utils/owner';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NativeButtonProps,
} from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
  ariaValue,
} from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { makeEventPreventable } from '../../merge-props';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useButton } from '../../internals/use-button';
import {
  useComboboxDisabledContext,
  useComboboxInputValueContext,
  useComboboxRootContext,
} from '../root/ComboboxRootContext';
import { triggerStateAttributesMapping } from '../utils/stateAttributesMapping';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { stopEvent } from '../../utils/popups/event';
import { isMouseWithinBounds } from '../../utils/getPseudoElementBounds';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { useClick } from '../../utils/popups/interactions/useClick';
import { usePopupTypeahead } from '../../utils/popups/interactions/usePopupTypeahead';
import type { Side } from '../../internals/useAnchorPositioning';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import { resolveAriaLabelledBy } from '../../utils/resolveAriaLabelledBy';
import { getComboboxPopupId } from '../root/utils';
import { useListEmpty, usePopupSide } from '../utils/parts';

/**
 * A button that opens the popup.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxTrigger(componentProps: ComboboxTrigger.Props): JSX.Element {
  const fieldRootContext = useFieldRootContext();
  const { setTouched, validation } = fieldRootContext;
  const labelableContext = useLabelableContext();
  const store = useComboboxRootContext();

  const selectionMode = store.useState('selectionMode');
  const comboboxDisabled = useComboboxDisabledContext();
  const readOnly = store.useState('readOnly');
  const required = store.useState('required');
  const listElement = store.useState('listElement');
  const storedPopupId = store.useState('popupElementId');
  const triggerProps = store.useState('triggerProps', true);
  const inputInsidePopup = store.useState('inputInsidePopup');
  const rootId = store.useState('id');
  const comboboxLabelId = store.useState('labelId');
  const open = store.useState('open');
  const activeIndex = store.useState('activeIndex');
  const selectedIndex = store.useState('selectedIndex');
  const hasSelectedValue = store.useState('hasSelectedValue');

  const inputValue = useComboboxInputValueContext();

  const focusTimeout = useTimeout();

  const disabled = () =>
    fieldRootContext.disabled || comboboxDisabled() || (componentProps.disabled ?? false);
  const listEmpty = useListEmpty();
  const popupSide = usePopupSide(store);

  const triggerRef: { current: HTMLElement | null } = { current: null };
  const setFocused = useSetFieldFocused(disabled, triggerRef);

  useLabelableId({
    get id() {
      return inputInsidePopup() ? componentProps.id : undefined;
    },
  });
  const id = () => (inputInsidePopup() ? (componentProps.id ?? rootId()) : componentProps.id);
  const ariaLabelledBy = () => resolveAriaLabelledBy(labelableContext.labelId, comboboxLabelId());

  const ariaControls = () => {
    if (open() && inputInsidePopup()) {
      // Fall back to the default id while the popup registers its own (custom ids are stored once the
      // popup mounts), so `aria-controls` is set on the same commit `open` becomes `true`.
      return storedPopupId() ?? getComboboxPopupId(rootId());
    }
    if (open()) {
      return listElement()?.id;
    }
    return undefined;
  };

  const currentPointerTypeRef: { current: string } = { current: '' };

  function trackPointerType(event: PointerEvent) {
    currentPointerTypeRef.current = event.pointerType;
  }

  const triggerTypeahead = usePopupTypeahead(store.interactions, {
    // Typeahead on a closed trigger commits a value rather than moving a highlight, so it stays
    // gated on `readOnly`.
    get enabled() {
      return !open() && !readOnly() && !comboboxDisabled() && selectionMode() === 'single';
    },
    listRef: store.context.labelsRef,
    get activeIndex() {
      return activeIndex();
    },
    get selectedIndex() {
      return selectedIndex();
    },
    onMatch(index) {
      const nextSelectedValue = store.context.valuesRef.current[index];
      if (nextSelectedValue !== undefined) {
        store.context.setSelectedValue(nextSelectedValue, createChangeEventDetails(REASONS.none));
      }
    },
  });

  const triggerClick = useClick(store.interactions, {
    get enabled() {
      return !comboboxDisabled();
    },
    event: 'mousedown',
    // A Combobox never opens on hover or focus, so a press always toggles it, even when a key
    // press, such as typing or an arrow key, opened it.
    stickIfOpen: false,
  });

  const { buttonRef, getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps } = useButton({
    get native() {
      return componentProps.nativeButton ?? true;
    },
    get disabled() {
      return disabled();
    },
  });

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: ComboboxTriggerState = {
    get touched() {
      return fieldState.touched;
    },
    get dirty() {
      return fieldState.dirty;
    },
    get valid() {
      return fieldState.valid;
    },
    get filled() {
      return fieldState.filled;
    },
    get focused() {
      return fieldState.focused;
    },
    get readOnly() {
      return readOnly();
    },
    get open() {
      return open();
    },
    get disabled() {
      return disabled();
    },
    get popupSide() {
      return popupSide();
    },
    get listEmpty() {
      return listEmpty();
    },
    get placeholder() {
      return selectionMode() === 'none' ? false : !hasSelectedValue();
    },
  };

  const setTriggerElement = store.useStateSetter('triggerElement');

  // Solid: refs are never called with `null` (see the file header).
  onCleanup(() => {
    const element = triggerRef.current;
    triggerRef.current = null;
    if (element && store.state.triggerElement === element) {
      setTriggerElement(null);
    }
  });

  const defaultProps = {
    get id() {
      return id();
    },
    get tabindex() {
      return inputInsidePopup() ? 0 : -1;
    },
    get role() {
      return inputInsidePopup() ? 'combobox' : undefined;
    },
    get 'aria-expanded'() {
      return open() ? 'true' : 'false';
    },
    get 'aria-haspopup'() {
      return inputInsidePopup() ? 'dialog' : 'listbox';
    },
    get 'aria-controls'() {
      return ariaControls();
    },
    get 'aria-required'() {
      return inputInsidePopup() && required() ? 'true' : undefined;
    },
    // Only valid alongside the `combobox` role; without it the trigger is a plain button, and
    // the `Combobox.Input` outside the popup already carries `aria-readonly`.
    get 'aria-readonly'() {
      return inputInsidePopup() && readOnly() ? 'true' : undefined;
    },
    get 'aria-labelledby'() {
      return ariaLabelledBy();
    },
    onPointerDown: trackPointerType,
    onPointerEnter: trackPointerType,
    onFocus() {
      setFocused(true);

      if (untrack(disabled)) {
        return;
      }

      focusTimeout.start(0, store.context.forceMount);
    },
    onBlur(event: FocusEvent) {
      // If focus is moving into the popup, don't count it as a blur.
      if (contains(store.state.positionerElement, event.relatedTarget as Element | null)) {
        return;
      }

      setTouched(true);
      setFocused(false);

      if (fieldRootContext.validationMode === 'onBlur') {
        const valueToValidate =
          store.state.selectionMode === 'none' ? untrack(inputValue) : store.state.selectedValue;
        validation.commit(valueToValidate);
      }
    },
    onMouseDown(event: MouseEvent & { currentTarget: HTMLElement }) {
      if (untrack(disabled)) {
        return;
      }

      const isInputInsidePopup = store.state.inputInsidePopup;

      if (!isInputInsidePopup) {
        store.interactions.set('anchorElement', event.currentTarget);
      }

      // Ensure items are registered for initial selection highlight.
      store.context.forceMount();

      if (currentPointerTypeRef.current !== 'touch') {
        store.context.inputRef.current?.focus();

        if (!isInputInsidePopup) {
          event.preventDefault();
        }
      }

      if (untrack(open)) {
        return;
      }

      const doc = ownerDocument(event.currentTarget);

      function handleMouseUp(mouseEvent: MouseEvent) {
        const currentTriggerElement = store.state.triggerElement;
        if (!currentTriggerElement) {
          return;
        }

        const mouseUpTarget = getTarget(mouseEvent) as Element | null;
        const positioner = store.state.positionerElement;
        const list = store.state.listElement;

        if (
          contains(currentTriggerElement, mouseUpTarget) ||
          contains(positioner, mouseUpTarget) ||
          contains(list, mouseUpTarget)
        ) {
          return;
        }

        if (isMouseWithinBounds(mouseEvent, currentTriggerElement)) {
          return;
        }

        store.setOpen(false, createChangeEventDetails(REASONS.cancelOpen, mouseEvent));
      }

      if (isInputInsidePopup) {
        doc.addEventListener('mouseup', handleMouseUp, { once: true });
      }
    },
    onKeyDown(event: KeyboardEvent) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        stopEvent(event);
        store.setOpen(true, createChangeEventDetails(REASONS.listNavigation, event));
        store.context.inputRef.current?.focus();
      }
    },
  };

  const setTriggerRef = (element: HTMLElement) => {
    triggerRef.current = element;
  };

  // Solid-only: the common case binds the element's attributes directly in JSX instead of merging
  // the props layers (see `CheckboxRoot`). The interaction props (the store's trigger props, the
  // trigger's click and typeahead props) hold only event handlers: they are read when the event
  // fires and chained in the order `mergeProps` chains them. The merged path is kept for a
  // `render` prop, `nativeButton={false}`, interaction props with other keys, props passed through
  // a spread and a prop that sets a bound attribute.
  const otherKeys = getOtherPropKeys(componentProps, TRIGGER_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isDefaultRender(componentProps) &&
    untrack(() => componentProps.nativeButton) !== false &&
    untrack(() =>
      [triggerProps(), triggerClick.reference, triggerTypeahead.reference].every((bag) =>
        Object.keys(bag ?? {}).every((key) => INTERACTION_HANDLERS.has(key)),
      ),
    )
  ) {
    type Handlers = Record<string, ((event: any) => void) | undefined> | undefined;
    const userProps = componentProps as Record<string, any>;
    // `[triggerProps, click, typeahead, defaultProps, elementProps]` chained rightmost first, as
    // `mergeProps` does.
    const external =
      (key: string, own?: (event: any) => void) =>
      (event: any): void =>
        runHandlers(
          event,
          userProps[key],
          own,
          (triggerTypeahead.reference as Handlers)?.[key],
          (triggerClick.reference as Handlers)?.[key],
          (untrack(triggerProps) as Handlers)?.[key],
        );
    const buttonHandlers = getButtonEventHandlers({
      onClick: external('onClick'),
      onKeyDown: external('onKeyDown', defaultProps.onKeyDown),
      onKeyUp: external('onKeyUp'),
      onMouseDown: external('onMouseDown', defaultProps.onMouseDown),
      onPointerDown: external('onPointerDown', defaultProps.onPointerDown),
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers.
    const onKeyDown = (event: KeyboardEvent) =>
      runHandlers(event, focusableWhenDisabledProps.onKeyDown, buttonHandlers.onKeyDown);
    const describedProps = validation.getValidationProps(disabled, componentProps as HTMLProps);
    const ref = useMergedRefs<HTMLElement>(
      untrack(() => userProps.ref),
      buttonRef,
      setTriggerRef,
      setTriggerElement,
    );
    const valid = () => state.valid;
    const side = () => state.popupSide;

    const element = (
      <button
        type="button"
        id={id()}
        tabindex={inputInsidePopup() ? 0 : -1}
        role={defaultProps.role}
        aria-expanded={open() ? 'true' : 'false'}
        aria-haspopup={defaultProps['aria-haspopup']}
        aria-controls={ariaControls()}
        aria-required={defaultProps['aria-required']}
        aria-readonly={defaultProps['aria-readonly']}
        aria-labelledby={ariaLabelledBy()}
        aria-describedby={describedProps['aria-describedby']}
        aria-invalid={ariaValue(describedProps['aria-invalid'])}
        disabled={focusableWhenDisabledProps.disabled}
        data-touched={state.touched ? '' : undefined}
        data-dirty={state.dirty ? '' : undefined}
        data-valid={valid() === true ? '' : undefined}
        data-invalid={valid() === false ? '' : undefined}
        data-filled={state.filled ? '' : undefined}
        data-focused={state.focused ? '' : undefined}
        data-readonly={readOnly() ? '' : undefined}
        data-popup-open={open() ? '' : undefined}
        data-pressed={open() ? '' : undefined}
        data-disabled={disabled() ? '' : undefined}
        data-popup-side={side() ?? undefined}
        data-list-empty={state.listEmpty ? '' : undefined}
        data-placeholder={state.placeholder ? '' : undefined}
        class={resolveClassName(userProps.class, state)}
        style={resolveStyle(userProps.style, state)}
        ref={ref!}
        onClick={buttonHandlers.onClick}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onMouseDown={buttonHandlers.onMouseDown}
        onPointerDown={buttonHandlers.onPointerDown}
        onPointerEnter={external('onPointerEnter', defaultProps.onPointerEnter)}
        onFocus={external('onFocus', defaultProps.onFocus)}
        onBlur={external('onBlur', defaultProps.onBlur)}
        onFocusOut={external('onFocusOut')}
      >
        {componentProps.children}
      </button>
    ) as HTMLButtonElement;
    spreadOtherProps(element, componentProps, otherKeys, TRIGGER_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'nativeButton',
    'disabled',
    'id',
    'style',
  );
  return useRenderElement('button', componentProps, {
    ref: [buttonRef, setTriggerRef, setTriggerElement],
    state,
    props: [
      createLiveProps(() => triggerProps() as HTMLProps),
      createLiveProps(() => (triggerClick.reference ?? {}) as HTMLProps),
      createLiveProps(() => (triggerTypeahead.reference ?? {}) as HTMLProps),
      defaultProps as HTMLProps,
      validation.getValidationProps(disabled, elementProps as HTMLProps),
      getButtonProps,
    ],
    stateAttributesMapping: triggerStateAttributesMapping,
  });
}

/** The handler keys the trigger's interaction props can hold. */
const INTERACTION_HANDLERS = new Set([
  'onClick',
  'onKeyDown',
  'onKeyUp',
  'onMouseDown',
  'onPointerDown',
  'onPointerEnter',
  'onFocus',
  'onBlur',
  'onFocusOut',
]);

const TRIGGER_DIRECT_PROPS = createDirectProps(
  // The props the trigger reads itself.
  [
    'render',
    'class',
    'style',
    'id',
    'disabled',
    'nativeButton',
    'ref',
    'children',
    // Chained with the trigger's, the interaction hooks' and the button's handlers.
    ...INTERACTION_HANDLERS,
    // Merged into the bound value by `getValidationProps`.
    'aria-describedby',
    'aria-invalid',
  ],
  // The attributes the trigger binds itself.
  [
    'type',
    'tabindex',
    'tabIndex',
    'role',
    'aria-expanded',
    'aria-haspopup',
    'aria-controls',
    'aria-required',
    'aria-readonly',
    'aria-labelledby',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
    'data-readonly',
    'data-popup-open',
    'data-pressed',
    'data-disabled',
    'data-popup-side',
    'data-list-empty',
    'data-placeholder',
  ],
);

/**
 * Solid-only: calls the handlers in order (the order `mergeProps` chains them, rightmost first)
 * until one calls `event.preventBaseUIHandler()`.
 */
function runHandlers(event: Event, ...handlers: Array<((event: any) => void) | undefined>) {
  const baseUIEvent = makeEventPreventable(event as BaseUIEvent<Event>);
  for (let i = 0; i < handlers.length; i += 1) {
    const handler = handlers[i];
    if (handler) {
      handler(event);
      if (baseUIEvent.baseUIHandlerPrevented) {
        return;
      }
    }
  }
}

export interface ComboboxTriggerState extends FieldRootState {
  /**
   * Whether the popup is open.
   */
  open: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the component should ignore user edits.
   */
  readOnly: boolean;
  /**
   * Indicates which side the corresponding popup is positioned relative to its anchor.
   */
  popupSide: Side | null;
  /**
   * Present when the corresponding items list is empty.
   */
  listEmpty: boolean;
  /**
   * Whether the combobox doesn't have a value.
   */
  placeholder: boolean;
}

export interface ComboboxTriggerProps
  extends NativeButtonProps, BaseUIComponentProps<'button', ComboboxTriggerState> {
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | false | undefined;
}

export namespace ComboboxTrigger {
  export type State = ComboboxTriggerState;
  export type Props = ComboboxTriggerProps;
}
