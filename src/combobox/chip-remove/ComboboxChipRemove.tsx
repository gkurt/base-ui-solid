// Port of packages/react/src/combobox/chip-remove/ComboboxChipRemove.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. Store
// reads are accessors and the handlers read the latest values when they fire. Events are native.
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, NativeButtonProps } from '../../internals/types';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import { useComboboxChipContext } from '../chip/ComboboxChipContext';
import { useButton } from '../../internals/use-button';
import { stopEvent } from '../../utils/popups/event';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { getHighlightReason } from '../../utils/getHighlightReason';
import { findItemIndex } from '../../internals/itemEquality';

/**
 * A button to remove a chip.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxChipRemove(componentProps: ComboboxChipRemove.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'disabled',
    'nativeButton',
    'style',
  );

  const store = useComboboxRootContext();
  const index = useComboboxChipContext();

  const comboboxDisabled = store.useState('disabled');
  const readOnly = store.useState('readOnly');

  const disabled = () =>
    comboboxDisabled() || ((componentProps.disabled as boolean | undefined) ?? false);

  const { buttonRef, getButtonProps } = useButton({
    get native() {
      return componentProps.nativeButton ?? true;
    },
    get disabled() {
      return disabled() || readOnly();
    },
    focusableWhenDisabled: true,
  });

  const state: ComboboxChipRemoveState = {
    get disabled() {
      return disabled();
    },
  };

  function removeChip(event: MouseEvent | KeyboardEvent) {
    const eventDetails = createChangeEventDetails(REASONS.chipRemovePress, event);
    const activeIndex = store.state.activeIndex;
    const selectedValue = store.state.selectedValue;
    const currentIndex = untrack(index);

    // Clear the highlight if it's on the removed item. An item that is filtered out of the
    // visible list isn't found, and can't be the highlighted one.
    if (activeIndex != null) {
      const removedIndex = findItemIndex(
        store.context.valuesRef.current,
        selectedValue[currentIndex],
        store.state.isItemEqualToValue,
      );
      if (removedIndex !== -1 && activeIndex === removedIndex) {
        store.context.setIndices({
          activeIndex: null,
          type: getHighlightReason(event),
          event,
        });
      }
    }

    store.context.setSelectedValue(
      selectedValue.filter((_: any, i: number) => i !== currentIndex),
      eventDetails,
    );

    store.context.inputRef.current?.focus();
    return eventDetails;
  }

  return useRenderElement('button', componentProps, {
    ref: buttonRef as (element: Element) => void,
    state,
    props: [
      {
        tabindex: -1,
        onMouseDown(event: MouseEvent) {
          event.preventDefault();
        },
        onClick(event: MouseEvent) {
          const eventDetails = removeChip(event);
          if (!eventDetails.isPropagationAllowed) {
            event.stopPropagation();
          }
        },
        onKeyDown(event: KeyboardEvent) {
          if (event.key === 'Enter' || event.key === ' ') {
            const eventDetails = removeChip(event);
            if (!eventDetails.isPropagationAllowed) {
              stopEvent(event);
            }
          }
        },
      },
      elementProps,
      getButtonProps,
    ],
  });
}

export interface ComboboxChipRemoveState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
}

export interface ComboboxChipRemoveProps
  extends NativeButtonProps, BaseUIComponentProps<'button', ComboboxChipRemoveState> {}

export namespace ComboboxChipRemove {
  export type State = ComboboxChipRemoveState;
  export type Props = ComboboxChipRemoveProps;
}
