// Port of packages/react/src/select/trigger/SelectTrigger.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props.
// - Store reads are accessors and the state is a getter object. The store's trigger props are a
//   live props object.
// - Upstream overwrites `props.role` after merging (so a nested `useButton` keeps the combobox
//   role); here a last `{ role: 'combobox' }` bag does the same.
// - Solid never calls refs with `null`, so the trigger clears `triggerElement` in `onCleanup`.
import { createEffect, merge, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import { ownerDocument } from '../../base-utils/owner';
import { useTimeout } from '../../base-utils/useTimeout';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useSelectDisabledContext, useSelectRootContext } from '../root/SelectRootContext';
import type { BaseUIComponentProps, HTMLProps, NativeButtonProps } from '../../internals/types';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { pressableTriggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import { useRenderElement } from '../../internals/useRenderElement';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { isMouseWithinBounds } from '../../utils/getPseudoElementBounds';
import { getFloatingFocusElement } from '../../utils/popups/element';
import { mergeProps } from '../../merge-props';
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
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'id',
    'disabled',
    'nativeButton',
    'style',
  );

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

  const { getButtonProps, buttonRef } = useButton({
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

  const useFilterTriggerProps = useSelectFilterImpl()?.useTriggerProps ?? useUnfilteredTriggerProps;
  const filterTriggerProps = useFilterTriggerProps();

  const mergedProps: HTMLProps = mergeProps<HTMLProps>(
    createLiveProps(() => triggerProps() as HTMLProps),
    {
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
    },
    filterTriggerProps,
    elementProps,
    getButtonProps,
  );
  const props = validation.getValidationProps(disabled, mergedProps);

  const state: SelectTriggerState = merge(fieldRootContext.state, {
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
  }) as SelectTriggerState;

  return useRenderElement('button', componentProps, {
    ref: [
      (element: HTMLElement) => {
        triggerRef.current = element;
      },
      buttonRef,
      setTriggerElement,
    ],
    state,
    stateAttributesMapping,
    // ensure nested useButton does not overwrite the combobox role:
    // <Toolbar.Button render={<Select.Trigger />} />
    props: [props, { role: 'combobox' }],
  });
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
  id?: string | undefined;
}

export namespace SelectTrigger {
  export type State = SelectTriggerState;
  export type Props = SelectTriggerProps;
}
