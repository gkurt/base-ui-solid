// Port of packages/react/src/combobox/chip/ComboboxChip.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. Store
// reads are accessors and the handlers read the latest values when they fire. Events are native.
// `ReactDOM.flushSync(fn)` becomes `fn(); flush()`. The context holds an accessor of the index,
// and the element renders inside the provider so `Combobox.ChipRemove` resolves it.
import { flush, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import { useComboboxChipsContext } from '../chips/ComboboxChipsContext';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import { ComboboxChipContext } from './ComboboxChipContext';
import { stopEvent } from '../../utils/popups/event';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { getChipNavigationKeys, getIndexAfterChipRemoval } from '../utils/parts';

/**
 * An individual chip that represents a value in a multiselectable input.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxChip(componentProps: ComboboxChip.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const store = useComboboxRootContext();
  const chipsRef = useComboboxChipsContext()!;
  const direction = useDirection();

  const disabled = store.useState('disabled');
  const readOnly = store.useState('readOnly');

  const { ref, index } = useCompositeListItem();

  function handleKeyDown(event: KeyboardEvent) {
    const currentIndex = untrack(index);
    const selectedValue = store.state.selectedValue;
    let nextIndex: number | undefined = currentIndex;
    const [previousChipKey, nextChipKey] = getChipNavigationKeys(untrack(direction));

    if (event.key === previousChipKey) {
      event.preventDefault();
      nextIndex = currentIndex > 0 ? currentIndex - 1 : undefined;
    } else if (event.key === nextChipKey) {
      event.preventDefault();
      nextIndex = currentIndex < chipsRef.current.length - 1 ? currentIndex + 1 : undefined;
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      nextIndex = getIndexAfterChipRemoval(currentIndex, selectedValue.length);

      stopEvent(event);

      // Commit the removal before focusing so `chipsRef` reflects the remaining chips.
      store.context.setIndices({
        activeIndex: null,
        selectedIndex: null,
        type: REASONS.keyboard,
        event,
      });
      store.context.setSelectedValue(
        selectedValue.filter((_: any, i: number) => i !== currentIndex),
        createChangeEventDetails(REASONS.none, event),
      );
      // ReactDOM.flushSync
      flush();
    } else if (event.key === 'Enter' || event.key === ' ') {
      stopEvent(event);
      nextIndex = undefined;
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      stopEvent(event);
      // The input may mount when opening.
      store.setOpen(true, createChangeEventDetails(REASONS.listNavigation, event));
      // ReactDOM.flushSync
      flush();
      nextIndex = undefined;
    } else if (
      // Check for printable characters (letters, numbers, symbols)
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      nextIndex = undefined;
    }

    return nextIndex;
  }

  const state: ComboboxChipState = {
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return readOnly();
    },
  };

  const renderElement = () =>
    useRenderElement('div', componentProps, {
      ref: ref as (element: Element) => void,
      state,
      props: [
        {
          tabindex: -1,
          get 'aria-disabled'() {
            return disabled() ? 'true' : undefined;
          },
          onKeyDown(event: KeyboardEvent) {
            if (store.state.disabled || store.state.readOnly) {
              return;
            }

            const nextIndex = handleKeyDown(event);

            if (nextIndex === undefined) {
              store.context.inputRef.current?.focus();
            } else {
              chipsRef.current[nextIndex]?.focus();
            }
          },
        },
        elementProps,
      ],
    });

  return <ComboboxChipContext value={index}>{renderElement()}</ComboboxChipContext>;
}

export interface ComboboxChipState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the user should be unable to remove the chip.
   */
  readOnly: boolean;
}

export interface ComboboxChipProps extends BaseUIComponentProps<'div', ComboboxChipState> {}

export namespace ComboboxChip {
  export type State = ComboboxChipState;
  export type Props = ComboboxChipProps;
}
