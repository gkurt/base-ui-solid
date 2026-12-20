// Port of packages/react/src/select/item/SelectItem.tsx
// Solid:
// - A plain function component (no `React.memo`); the component's `ref` stays in the element
//   props.
// - Store reads are accessors; selectors whose argument changes (`isActive`, `isActiveWhileOpen`,
//   `isSelected`) are read through `store.select`.
// - The handlers read reactive values when they fire. Events are native, so `event.nativeEvent` is
//   the event itself.
// - The context value is a static object with getters, and the element renders inside the
//   provider so `Select.ItemText` and `Select.ItemIndicator` resolve it.
import { createMemo, omit, untrack } from 'solid-js';
import { useSelection } from '../../base-utils/store/useStore';
import type { JSX } from '@solidjs/web';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import type {
  BaseUIComponentProps,
  HTMLProps,
  NonNativeButtonProps,
} from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { SelectItemContext } from './SelectItemContext';
import { useButton } from '../../internals/use-button';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { removeItem } from '../../internals/itemEquality';
import { isVirtualClick } from '../../utils/popups/event';
import { dispatchClickWithModifiers } from '../../utils/dispatchClickWithModifiers';
import { useSelectFilterImpl } from '../filter-root/SelectFilterContext';
import type { SelectItemMetadata } from '../store';

interface SelectItemPlainProps extends SelectItemProps {
  /** Set by the filter, which points the input's `aria-activedescendant` at the option. */
  id?: string | undefined;
}

export function SelectItemPlain(componentProps: SelectItemPlainProps): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'value',
    'label',
    'disabled',
    'nativeButton',
  );
  const itemValue = () => componentProps.value ?? null;

  const textRef: { current: HTMLElement | null } = { current: null };
  // The list publishes each item's value and text element in list order, from which the select
  // derives the selected index and the element the aligned popup measures. The list republishes
  // when the metadata object changes, so it is kept until the value changes.
  const metadata = createMemo((): SelectItemMetadata => ({ value: itemValue(), textRef }));
  const listItem = useCompositeListItem({
    guess: true,
    get label() {
      return componentProps.label;
    },
    textRef,
    get metadata() {
      return metadata();
    },
  });

  const store = useSelectRootContext();
  const itemRoot = store.useState('itemRoot');
  const multiple = () => itemRoot().multiple;
  const selectDisabled = () => itemRoot().disabled;
  const readOnly = () => itemRoot().readOnly;
  const isItemEqualToValue = () => itemRoot().isItemEqualToValue;
  const disabled = () => selectDisabled() || (componentProps.disabled ?? false);
  const index = listItem.index;
  // Solid: `useSelection`, so a change of the selected index or value only updates the items
  // whose result changes, as upstream's `useStore` compares each item's selected value before
  // re-rendering it.
  const highlighted = useSelection(() => store.select('isActive', index()));
  const activeWhileOpen = useSelection(() => store.select('isActiveWhileOpen', index()));
  const selected = useSelection(() => store.select('isSelected', itemValue()));

  const itemRef: { current: HTMLElement | null } = { current: null };

  const pointerTypeRef: { current: string } = { current: 'mouse' };
  const allowMouseSelectionRef = { current: false };

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    focusableWhenDisabled: true,
    get native() {
      return componentProps.nativeButton ?? false;
    },
    composite: true,
  });

  const state: SelectItemState = {
    get disabled() {
      return disabled();
    },
    get selected() {
      return selected();
    },
    get highlighted() {
      return highlighted();
    },
  };

  function commitSelection(event: MouseEvent | KeyboardEvent | PointerEvent) {
    untrack(() => {
      // A forced-open select (`open`/`defaultOpen`) can still receive item activations even
      // when the root is disabled or read-only, so guard the commit here too.
      if (selectDisabled() || readOnly()) {
        return;
      }

      const currentItemValue = itemValue();
      const selectedValue = store.state.selectedValue;
      if (multiple()) {
        const currentValue = Array.isArray(selectedValue) ? selectedValue : [];
        const nextValue = selected()
          ? removeItem(currentValue, currentItemValue, isItemEqualToValue())
          : [...currentValue, currentItemValue];
        store.context.setValue(nextValue, createChangeEventDetails(REASONS.itemPress, event), {
          value: currentItemValue,
        });
      } else {
        store.context.setValue(
          currentItemValue,
          createChangeEventDetails(REASONS.itemPress, event),
        );
        store.setOpen(false, createChangeEventDetails(REASONS.itemPress, event));
      }
    });
  }

  function resetDragMovement() {
    store.context.selectionRef.current.dragY = 0;
  }

  const defaultProps: HTMLProps = {
    role: 'option',
    get 'aria-selected'() {
      return selected() ? 'true' : 'false';
    },
    get tabindex() {
      return activeWhileOpen() ? 0 : -1;
    },
    onKeyDown(event: KeyboardEvent) {
      store.set('activeIndex', untrack(index));

      if (event.key === ' ' && store.context.typingRef.current) {
        // `useButton` skips Space activation for `role="option"` items when the keydown
        // is `defaultPrevented`, keeping typeahead spaces from committing a selection.
        event.preventDefault();
      }
    },
    onClick(event: MouseEvent) {
      const isMouseClick = pointerTypeRef.current !== 'touch';
      const clickPointerType = (event as PointerEvent).pointerType;
      const isVirtualMouseClick =
        isMouseClick &&
        isVirtualClick(event) &&
        // Generic no-pointer `detail === 0` clicks stay tied to highlight state. Virtual
        // clicks that carry browser pointer data, including an empty string from assistive
        // technology, can activate unhighlighted items.
        (clickPointerType !== undefined || untrack(highlighted));
      // With alignItemWithTrigger, opening can place an item under the cursor. Real mouse
      // clicks must start on the item, while virtual clicks represent explicit keyboard or
      // assistive technology activation. A filterable popup never covers the trigger, and a
      // screen reader cursor (Safari VoiceOver) presses options without highlighting them.
      const isInvalidMouseClick =
        !store.context.filterable &&
        isMouseClick &&
        !isVirtualMouseClick &&
        !allowMouseSelectionRef.current;

      allowMouseSelectionRef.current = false;

      if (untrack(disabled) || isInvalidMouseClick) {
        return;
      }

      commitSelection(event);
    },
    onPointerEnter(event: PointerEvent) {
      pointerTypeRef.current = event.pointerType;
    },
    onPointerMove(event: PointerEvent) {
      if (event.pointerType === 'mouse' && event.buttons === 1) {
        const selection = store.context.selectionRef.current;
        selection.dragY += event.movementY;

        if (selection.dragY ** 2 >= 64) {
          selection.allowUnselectedMouseUp = true;
        }
      }
    },
    onPointerDown(event: PointerEvent) {
      pointerTypeRef.current = event.pointerType;
      allowMouseSelectionRef.current = true;
      resetDragMovement();
    },
    onMouseUp(event: MouseEvent) {
      resetDragMovement();

      if (untrack(disabled) || pointerTypeRef.current === 'touch') {
        return;
      }

      // Regular clicks are committed by the click event.
      if (allowMouseSelectionRef.current) {
        return;
      }

      const selection = store.context.selectionRef.current;
      if (
        !(untrack(selected) ? selection.allowSelectedMouseUp : selection.allowUnselectedMouseUp)
      ) {
        return;
      }

      allowMouseSelectionRef.current = true;
      // Drag selection has no mousedown on the item. Focus it before the synthetic click so
      // arrow-key navigation continues from the selected item.
      if (!store.context.filterable) {
        itemRef.current?.focus({ preventScroll: true });
      }
      // `detail: 1` and `pointerType: 'mouse'` mark this as a mouse-gesture click, so the
      // close isn't treated as a keyboard activation.
      if (itemRef.current) {
        dispatchClickWithModifiers(itemRef.current, event, { detail: 1, pointerType: 'mouse' });
      }
      allowMouseSelectionRef.current = false;
    },
  };

  const contextValue: SelectItemContext = {
    get selected() {
      return selected();
    },
    get index() {
      return index();
    },
    textRef,
  };

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    useRenderElement('div', componentProps, {
      ref: [
        buttonRef,
        listItem.ref,
        (element: HTMLElement) => {
          itemRef.current = element;
        },
      ],
      state,
      props: [
        // The root's item props bag is fixed for the store's lifetime (a live props object).
        untrack(itemRoot).props,
        defaultProps,
        elementProps,
        getButtonProps,
      ],
    });

  return <SelectItemContext value={contextValue}>{renderElement()}</SelectItemContext>;
}

/**
 * An individual option in the select popup.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectItem(props: SelectItem.Props): JSX.Element {
  const Item = useSelectFilterImpl()?.Item ?? SelectItemPlain;
  return <Item {...props} />;
}

export interface SelectItemState {
  /**
   * Whether the item should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the item is selected.
   */
  selected: boolean;
  /**
   * Whether the item is highlighted.
   */
  highlighted: boolean;
}

export interface SelectItemProps
  extends NonNativeButtonProps, Omit<BaseUIComponentProps<'div', SelectItemState>, 'id'> {
  children?: JSX.Element;
  /**
   * A unique value that identifies this select item.
   * @default null
   */
  value?: any;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Overrides the text used for keyboard text navigation and filtering inside `Select.FilterProvider`.
   *
   * Defaults to the item text content if not provided.
   */
  label?: string | undefined;
}

export namespace SelectItem {
  export type State = SelectItemState;
  export type Props = SelectItemProps;
}
