// Port of packages/react/src/select/trigger/SelectTrigger.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props.
// - Store reads are accessors and the state is a getter object. The store's trigger props are a
//   live props object.
// - Upstream overwrites `props.role` after merging (so a nested `useButton` keeps the combobox
//   role); here a last `{ role: 'combobox' }` bag does the same.
// - Solid never calls refs with `null`, so the trigger clears `triggerElement` in `onCleanup`.
// - Without a `render` prop, the element is rendered with its attributes bound directly (see
//   `renderFastPath`).
import { createEffect, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import { ownerDocument } from '../../base-utils/owner';
import { useTimeout } from '../../base-utils/useTimeout';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useSelectDisabledContext, useSelectRootContext } from '../root/SelectRootContext';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NativeButtonProps,
} from '../../internals/types';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { pressableTriggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import { useRenderElement } from '../../internals/useRenderElement';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { isMouseWithinBounds } from '../../utils/getPseudoElementBounds';
import { getFloatingFocusElement } from '../../utils/popups/element';
import { makeEventPreventable, mergeProps } from '../../merge-props';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
  ariaValue,
} from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useButton } from '../../internals/use-button';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { NOOP } from '../../internals/noop';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import { resolveAriaLabelledBy } from '../../utils/resolveAriaLabelledBy';
import type { Side } from '../../internals/useAnchorPositioning';
import * as SelectTriggerDataAttributes from './SelectTriggerDataAttributes';
import { useSelectFilterImpl, useUnfilteredTriggerProps } from '../filter-root/SelectFilterContext';

const SELECTED_DELAY = 400;

const stateAttributesMapping: StateAttributesMapping<SelectTriggerState> = {
  ...pressableTriggerOpenStateMapping,
  ...fieldValidityMapping,
  popupSide: (side: Side | null) =>
    side ? { [SelectTriggerDataAttributes.popupSide]: side } : null,
  value: () => null,
};

/**
 * A button that opens the select popup.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectTrigger(componentProps: SelectTrigger.Props): JSX.Element {
  const fieldRootContext = useFieldRootContext();
  const { setTouched, validation } = fieldRootContext;
  const labelableContext = useLabelableContext();
  const store = useSelectRootContext();
  const readOnly = store.useState('readOnly');
  const required = store.useState('required');
  const selectDisabled = useSelectDisabledContext();
  const disabled = () =>
    fieldRootContext.disabled || selectDisabled() || (componentProps.disabled ?? false);

  const open = store.useState('open');
  const mounted = store.useState('mounted');
  const value = store.useState('selectedValue');
  const triggerProps = store.useState('triggerProps', true);
  const positionerElement = store.useState('positionerElement');
  const listElement = store.useState('listElement');
  const popupSideValue = store.useState('popupSide');
  const rootId = store.useState('id');
  const selectLabelId = store.useState('labelId');
  const hasSelectedValue = store.useState('hasSelectedValue');
  const popupSide = () => (mounted() && positionerElement() ? popupSideValue() : null);

  const id = () => componentProps.id ?? rootId();
  const ariaLabelledBy = () => resolveAriaLabelledBy(labelableContext.labelId, selectLabelId());

  useLabelableId({
    get id() {
      return componentProps.id;
    },
  });

  const positionerRef = {
    get current() {
      return untrack(positionerElement);
    },
  };

  const triggerRef: { current: HTMLElement | null } = { current: null };
  const setFocused = useSetFieldFocused(disabled, triggerRef);

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
  });

  const setTriggerElement = store.useStateSetter('triggerElement');

  // Solid: refs are never called with `null` (see the file header).
  onCleanup(() => {
    const element = triggerRef.current;
    triggerRef.current = null;
    if (element && store.state.triggerElement === element) {
      setTriggerElement(null);
    }
  });

  const timeoutFocus = useTimeout();
  const selectedDelayTimeout = useTimeout();
  const removeMouseUpListenerRef: { current: () => void } = { current: NOOP };

  createEffect(open, (isOpen) => {
    if (isOpen) {
      // A mousedown on the trigger can open the popup under the cursor. Keep mouseup selection
      // disabled briefly so releasing over either the selected item or a neighboring item doesn't
      // commit an accidental selection. SelectItem can still opt into unselected mouseup sooner
      // after a real drag over the item.
      selectedDelayTimeout.start(SELECTED_DELAY, () => {
        store.context.selectionRef.current.allowUnselectedMouseUp = true;
        store.context.selectionRef.current.allowSelectedMouseUp = true;
      });

      return () => {
        selectedDelayTimeout.clear();
        removeMouseUpListenerRef.current();
      };
    }

    store.context.selectionRef.current = {
      allowSelectedMouseUp: false,
      allowUnselectedMouseUp: false,
      dragY: 0,
    };

    return undefined;
  });

  const filterImpl = useSelectFilterImpl();
  const useFilterTriggerProps = filterImpl?.useTriggerProps ?? useUnfilteredTriggerProps;
  const filterTriggerProps = useFilterTriggerProps();

  const ownProps = {
    get id() {
      return id();
    },
    role: 'combobox',
    get 'aria-expanded'() {
      return open();
    },
    'aria-haspopup': 'listbox',
    get 'aria-controls'() {
      return open()
        ? (listElement()?.id ?? getFloatingFocusElement(positionerElement())?.id)
        : undefined;
    },
    get 'aria-labelledby'() {
      return ariaLabelledBy();
    },
    get 'aria-readonly'() {
      return readOnly() || undefined;
    },
    get 'aria-required'() {
      return required() || undefined;
    },
    get tabindex() {
      return disabled() ? -1 : 0;
    },
    onFocus(event: FocusEvent) {
      setFocused(true);

      // The popup element shouldn't obscure the focused trigger.
      if (store.select('open') && store.context.alignItemWithTriggerActiveRef.current) {
        store.setOpen(false, createChangeEventDetails(REASONS.none, event));
      }

      // Saves a re-render on initial click: `forceMounted === true` mounts
      // the items before `open === true`. We could sync those cycles better
      // without a timeout, but this is enough for now.
      timeoutFocus.start(0, () => {
        store.set('forceMounted', true);
      });
    },
    onBlur(event: FocusEvent) {
      // If focus is moving into the popup, don't count it as a blur.
      if (contains(untrack(positionerElement), event.relatedTarget as Element | null)) {
        return;
      }

      setTouched(true);
      setFocused(false);

      if (fieldRootContext.validationMode === 'onBlur') {
        validation.commit(untrack(value));
      }
    },
    onMouseDown(event: MouseEvent & { currentTarget: HTMLElement }) {
      if (store.select('open')) {
        return;
      }

      const doc = ownerDocument(event.currentTarget);

      function handleMouseUp(mouseEvent: MouseEvent) {
        if (!triggerRef.current) {
          return;
        }

        const mouseUpTarget = getTarget(mouseEvent) as Element | null;

        // Don't treat the release as an outside press when it lands on the trigger or inside
        // the popup positioner (or their children).
        if (
          contains(triggerRef.current, mouseUpTarget) ||
          contains(positionerRef.current, mouseUpTarget)
        ) {
          return;
        }

        if (isMouseWithinBounds(mouseEvent, triggerRef.current)) {
          return;
        }

        store.setOpen(false, createChangeEventDetails(REASONS.cancelOpen, mouseEvent));
      }

      removeMouseUpListenerRef.current();
      removeMouseUpListenerRef.current = addEventListener(doc, 'mouseup', handleMouseUp, {
        once: true,
      });
    },
  };

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: SelectTriggerState = {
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
    get open() {
      return open();
    },
    get disabled() {
      return disabled();
    },
    get value() {
      return value();
    },
    get readOnly() {
      return readOnly();
    },
    get popupSide() {
      return popupSide();
    },
    get placeholder() {
      return !hasSelectedValue();
    },
  };

  const setTriggerRef = (element: HTMLElement) => {
    triggerRef.current = element;
  };

  // Solid-only: the common case binds the element's attributes directly in JSX instead of merging
  // the props layers (see `CheckboxRoot`). The store's trigger props hold only event handlers
  // (from the interaction hooks): they are read from the store when the event fires and chained in
  // the order `mergeProps` chains them. The merged path is kept for a `render` prop,
  // `nativeButton={false}`, a filterable select (its trigger props come from the filter), store
  // trigger props with other keys, props passed through a spread and a prop that sets a bound
  // attribute.
  const otherKeys = getOtherPropKeys(componentProps, TRIGGER_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isDefaultRender(componentProps) &&
    untrack(() => componentProps.nativeButton) !== false &&
    filterImpl === undefined &&
    untrack(() =>
      Object.keys(triggerProps() ?? {}).every((key) => STORE_TRIGGER_HANDLERS.has(key)),
    )
  ) {
    const userProps = componentProps as Record<string, any>;
    const storeHandler = (key: string) =>
      (untrack(triggerProps) as Record<string, ((event: any) => void) | undefined> | undefined)?.[
        key
      ];
    // `[triggerProps, ownProps, elementProps]` chained rightmost first, as `mergeProps` does.
    const external =
      (key: string, own?: (event: any) => void) =>
      (event: any): void =>
        runHandlers(event, userProps[key], own, storeHandler(key));
    const buttonHandlers = getButtonEventHandlers({
      onClick: external('onClick'),
      onKeyDown: external('onKeyDown'),
      onKeyUp: external('onKeyUp'),
      onMouseDown: external('onMouseDown', ownProps.onMouseDown),
      onPointerDown: external('onPointerDown'),
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers.
    const onKeyDown = (event: KeyboardEvent) =>
      runHandlers(event, focusableWhenDisabledProps.onKeyDown, buttonHandlers.onKeyDown);
    const describedProps = validation.getValidationProps(disabled, componentProps as HTMLProps);
    const ref = useMergedRefs<HTMLElement>(
      untrack(() => userProps.ref),
      setTriggerRef,
      buttonRef,
      setTriggerElement,
    );
    const valid = () => state.valid;
    const side = () => state.popupSide;

    const element = (
      <button
        type="button"
        id={ownProps.id}
        role="combobox"
        aria-expanded={open() ? 'true' : 'false'}
        aria-haspopup="listbox"
        aria-controls={ownProps['aria-controls']}
        aria-labelledby={ariaLabelledBy()}
        aria-readonly={readOnly() ? 'true' : undefined}
        aria-required={required() ? 'true' : undefined}
        aria-describedby={describedProps['aria-describedby']}
        aria-invalid={ariaValue(describedProps['aria-invalid'])}
        tabindex={disabled() ? -1 : 0}
        disabled={focusableWhenDisabledProps.disabled}
        data-disabled={disabled() ? '' : undefined}
        data-touched={state.touched ? '' : undefined}
        data-dirty={state.dirty ? '' : undefined}
        data-valid={valid() === true ? '' : undefined}
        data-invalid={valid() === false ? '' : undefined}
        data-filled={state.filled ? '' : undefined}
        data-focused={state.focused ? '' : undefined}
        data-popup-open={open() ? '' : undefined}
        data-pressed={open() ? '' : undefined}
        data-readonly={readOnly() ? '' : undefined}
        data-popup-side={side() ?? undefined}
        data-placeholder={state.placeholder ? '' : undefined}
        class={resolveClassName(userProps.class, state)}
        style={resolveStyle(userProps.style, state)}
        ref={ref!}
        onClick={buttonHandlers.onClick}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onMouseDown={buttonHandlers.onMouseDown}
        onPointerDown={buttonHandlers.onPointerDown}
        onFocus={external('onFocus', ownProps.onFocus)}
        onBlur={external('onBlur', ownProps.onBlur)}
        onFocusOut={external('onFocusOut')}
        onPointerEnter={external('onPointerEnter')}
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
    'id',
    'disabled',
    'nativeButton',
    'style',
  );
  const mergedProps: HTMLProps = mergeProps<HTMLProps>(
    createLiveProps(() => triggerProps() as HTMLProps),
    ownProps,
    filterTriggerProps,
    elementProps,
    getButtonProps,
  );
  const props = validation.getValidationProps(disabled, mergedProps);

  return useRenderElement('button', componentProps, {
    ref: [setTriggerRef, buttonRef, setTriggerElement],
    state,
    stateAttributesMapping,
    // ensure nested useButton does not overwrite the combobox role:
    // <Toolbar.Button render={<Select.Trigger />} />
    props: [props, { role: 'combobox' }],
  });
}

/** The handler keys the store's trigger props can hold (from the interaction hooks). */
const STORE_TRIGGER_HANDLERS = new Set([
  'onClick',
  'onKeyDown',
  'onKeyUp',
  'onMouseDown',
  'onPointerDown',
  'onFocus',
  'onBlur',
  'onFocusOut',
  'onPointerEnter',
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
    // Chained with the trigger's, the store's and the button's handlers.
    ...STORE_TRIGGER_HANDLERS,
    // Merged into the bound value by `getValidationProps`.
    'aria-describedby',
    'aria-invalid',
  ],
  // The attributes the trigger binds itself.
  [
    'type',
    'role',
    'aria-expanded',
    'aria-haspopup',
    'aria-controls',
    'aria-labelledby',
    'aria-readonly',
    'aria-required',
    'tabindex',
    'tabIndex',
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
    'data-popup-open',
    'data-pressed',
    'data-readonly',
    'data-popup-side',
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

export interface SelectTriggerState extends FieldRootState {
  /**
   * Whether the select popup is currently open.
   */
  open: boolean;
  /**
   * Whether the select popup is readonly.
   */
  readOnly: boolean;
  /**
   * Indicates which side the corresponding popup is positioned relative to its anchor.
   */
  popupSide: Side | null;
  /**
   * The value of the currently selected item.
   */
  value: any;
  /**
   * Whether the select doesn't have a value.
   */
  placeholder: boolean;
}

export interface SelectTriggerProps
  extends NativeButtonProps, BaseUIComponentProps<'button', SelectTriggerState> {
  children?: JSX.Element;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled?: boolean | undefined;
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | false | undefined;
}

export namespace SelectTrigger {
  export type State = SelectTriggerState;
  export type Props = SelectTriggerProps;
}
