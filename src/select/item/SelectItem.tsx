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
// - Without a `render` prop, the element is rendered with its attributes bound directly (see
//   `renderFastPath`).
import { createMemo, omit, untrack } from 'solid-js';
import { useSelection } from '../../base-utils/store/useStore';
import type { JSX } from '@solidjs/web';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import type {
  BaseUIComponentProps,
  NonNativeButtonProps,
} from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
} from '../../utils/directProps';
import { useMergedRefsN } from '../../base-utils/useMergedRefs';
import { makeEventPreventable } from '../../merge-props';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import type { BaseUIEvent } from '../../internals/types';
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
  id?: string | false | undefined;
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

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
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

  const defaultProps = {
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

  // Solid-only: the common case binds the element's attributes directly in JSX instead of merging
  // the props layers (see `CheckboxRoot`). The values and handlers are the merged path's, chained
  // in the order `mergeProps` chains them. The merged path is kept for a `render` prop,
  // `nativeButton`, props passed through a spread and a prop that sets a bound attribute.
  const otherKeys = getOtherPropKeys(componentProps, ITEM_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isDefaultRender(componentProps) &&
    !untrack(() => componentProps.nativeButton);

  if (!fastPath) {
    return <SelectItemContext value={contextValue}>{renderElement()}</SelectItemContext>;
  }

  // The root's item props (list navigation): a live bag whose handlers are read when the event
  // fires, as the merged path reads them.
  const itemProps = untrack(itemRoot).props as Record<string, ((event: any) => void) | undefined>;
  const userProps = componentProps as Record<string, any>;
  // `[elementProps, defaultProps, itemProps]` chained rightmost first, as `mergeProps` does.
  const external =
    (key: string, own: ((event: any) => void) | undefined, root: boolean) =>
    (event: any) =>
      runHandlers(event, userProps[key], own, root ? itemProps[key] : undefined);
  const buttonHandlers = getButtonEventHandlers({
    onClick: external('onClick', defaultProps.onClick, false),
    onKeyDown: external('onKeyDown', defaultProps.onKeyDown, false),
    onPointerDown: external('onPointerDown', defaultProps.onPointerDown, false),
    onMouseDown: (event) => userProps.onMouseDown?.(event),
    onKeyUp: (event) => userProps.onKeyUp?.(event),
  });
  // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers.
  const onKeyDown = (event: KeyboardEvent) =>
    runHandlers(event, focusableWhenDisabledProps.onKeyDown, buttonHandlers.onKeyDown);
  const onFocus = external('onFocus', undefined, true);
  const onMouseMove = external('onMouseMove', undefined, true);
  const onPointerLeave = external('onPointerLeave', undefined, true);
  const onPointerEnter = external('onPointerEnter', defaultProps.onPointerEnter, false);
  const onPointerMove = external('onPointerMove', defaultProps.onPointerMove, false);
  const onMouseUp = external('onMouseUp', defaultProps.onMouseUp, false);

  const userRef = untrack(() => userProps.ref);
  const setItemRef = (element: HTMLElement) => {
    itemRef.current = element;
  };
  const ref = useMergedRefsN<HTMLElement>([userRef, buttonRef, listItem.ref, setItemRef]);

  // Solid: the element is created as the provider's child, so its children resolve the context.
  const renderFastPath = () => {
    const element = (
      <div
        role="option"
        aria-selected={selected() ? 'true' : 'false'}
        aria-disabled={focusableWhenDisabledProps['aria-disabled'] ? 'true' : undefined}
        tabindex={activeWhileOpen() ? 0 : -1}
        data-disabled={disabled() ? '' : undefined}
        data-selected={selected() ? '' : undefined}
        data-highlighted={highlighted() ? '' : undefined}
        class={resolveClassName(userProps.class, state)}
        style={resolveStyle(userProps.style, state)}
        ref={ref!}
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
        onFocus={onFocus}
        onMouseMove={onMouseMove}
        onPointerLeave={onPointerLeave}
        onPointerEnter={onPointerEnter}
        onPointerMove={onPointerMove}
        onMouseUp={onMouseUp}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys!, ITEM_DIRECT_PROPS);
    return element;
  };

  return <SelectItemContext value={contextValue}>{renderFastPath()}</SelectItemContext>;
}

/**
 * Solid-only: calls the handlers in order (the order `mergeProps` chains them, rightmost first)
 * until one calls `event.preventBaseUIHandler()`.
 */
function runHandlers(
  event: Event,
  ...handlers: Array<((event: any) => void) | undefined>
) {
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

const ITEM_DIRECT_PROPS = createDirectProps(
  // The props the item reads itself.
  [
    'render',
    'class',
    'style',
    'value',
    'label',
    'disabled',
    'nativeButton',
    'ref',
    'children',
    // Chained with the item's, the root's and the button's handlers.
    'onClick',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
    'onMouseDown',
    'onFocus',
    'onMouseMove',
    'onPointerLeave',
    'onPointerEnter',
    'onPointerMove',
    'onMouseUp',
  ],
  // The attributes the item binds itself.
  [
    'role',
    'aria-selected',
    'aria-disabled',
    'tabindex',
    'tabIndex',
    'data-disabled',
    'data-selected',
    'data-highlighted',
  ],
);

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
