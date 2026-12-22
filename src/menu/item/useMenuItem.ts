// Port of packages/react/src/menu/item/useMenuItem.ts
//
// Solid: `params` is read lazily (pass getters for values that change); `disabled` and
// `highlighted` are returned as accessors. The component's own `ref` stays in its props, so
// `useRegularMenuItem` takes no forwarded ref. `getItemProps` is a props getter for
// `useRenderElement`'s props list.
// Solid-only: `getItemEventHandlers` and `getItemAttributes` give the same props as
// `getItemProps`, split for items that bind their element's attributes directly in JSX (see
// `utils/directProps.ts`).
import { untrack, type Accessor } from 'solid-js';
import type { IdProp } from '../../base-utils/useId';
import { useSelection } from '../../base-utils/store/useStore';
import { useButton } from '../../internals/use-button';
import { makeEventPreventable, mergeProps, mergePropsN } from '../../merge-props';
import type { BaseUIEvent, HTMLProps } from '../../internals/types';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useMenuItemCommonProps } from './useMenuItemCommonProps';
import type { UseMenuItemCommonPropsParameters } from './useMenuItemCommonProps';
import { useMenuRootContext } from '../root/MenuRootContext';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';

export function useMenuItem(params: UseMenuItemParameters): UseMenuItemReturnValue {
  const itemRef: { current: HTMLElement | null } = { current: null };

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return params.disabled;
    },
    focusableWhenDisabled: true,
    get native() {
      return params.nativeButton;
    },
    composite: true,
  });

  const commonProps = useMenuItemCommonProps({
    get closeOnClick() {
      return params.closeOnClick;
    },
    get highlighted() {
      return params.highlighted;
    },
    get id() {
      return params.id;
    },
    itemRef,
    isSubmenuTrigger: untrack(() => params.isSubmenuTrigger),
  });

  function getItemProps(externalProps?: HTMLProps): HTMLProps {
    return mergeProps<HTMLProps>(commonProps, externalProps, getButtonProps);
  }

  // Solid-only: the event handlers of `getItemProps(mergeProps(...externalLayers))`. The handlers
  // are read from the layers when an event fires, chained as `mergeProps` chains them (rightmost
  // first) and wrapped by the button's handlers as `getButtonProps` does.
  function getItemEventHandlers(externalLayers: Array<Record<string, any> | undefined>) {
    const handlers = mergePropsN<Record<string, any>>([commonProps, ...externalLayers]);
    const on = (key: string) => (event: Event) => handlers[key]?.(event);
    const buttonHandlers = getButtonEventHandlers({
      onClick: on('onClick'),
      onMouseDown: on('onMouseDown'),
      onKeyDown: on('onKeyDown'),
      onKeyUp: on('onKeyUp'),
      onPointerDown: on('onPointerDown'),
    });
    return {
      ...buttonHandlers,
      // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers, so its
      // `onKeyDown` runs first.
      onKeyDown(nativeEvent: KeyboardEvent) {
        const event = makeEventPreventable(nativeEvent as BaseUIEvent<KeyboardEvent>);
        focusableWhenDisabledProps.onKeyDown(event);
        if (!event.baseUIHandlerPrevented) {
          buttonHandlers.onKeyDown(event);
        }
      },
      // Passed through by `getButtonProps`: the item's own and the menu's list navigation item
      // props (`onFocus`, `onMouseMove`, `onPointerLeave`).
      onMouseMove: on('onMouseMove'),
      onMouseUp: on('onMouseUp'),
      onFocus: on('onFocus'),
      onPointerLeave: on('onPointerLeave'),
    };
  }

  // Solid-only: the attributes of `getItemProps` other than the component's own `role` (which
  // overrides the common props' `menuitem`). Boolean `aria-*` values become strings, as
  // `mergeProps` does.
  const itemAttributes: MenuItemAttributes = {
    get id() {
      return commonProps.id as string | undefined;
    },
    get tabindex() {
      return commonProps.tabindex as number;
    },
    get 'aria-selected'() {
      return ariaValue(commonProps['aria-selected']);
    },
    get 'aria-disabled'() {
      return ariaValue(focusableWhenDisabledProps['aria-disabled']);
    },
  };

  return {
    getItemProps,
    getItemEventHandlers,
    itemAttributes,
    // useMergedRefs(itemRef, buttonRef)
    itemRef: (element: HTMLElement | null) => {
      itemRef.current = element;
      buttonRef(element);
    },
  };
}

/**
 * `useMenuItem` for an item of the nearest menu, with the list registration and store state every
 * such item needs.
 */
export function useRegularMenuItem(
  params: UseRegularMenuItemParameters,
): UseRegularMenuItemReturnValue {
  const { store } = useMenuRootContext();

  const listItem = useCompositeListItem({
    guess: true,
    get label() {
      return params.label;
    },
  });
  const id = useBaseUiId(() => params.id);

  const rootDisabled = store.useState('disabled');
  // Solid: `useSelection`, so a change of the selected index or value only updates the items
  // whose result changes, as upstream's `useStore` compares each item's selected value before
  // re-rendering it.
  const highlighted = useSelection(() => store.select('isActive', listItem.index()));
  const itemProps = createLiveProps(() => store.select('itemProps'));

  const disabled = () => params.disabled || rootDisabled();

  const { getItemProps, getItemEventHandlers, itemAttributes, itemRef } = useMenuItem({
    get closeOnClick() {
      return params.closeOnClick;
    },
    get disabled() {
      return disabled();
    },
    get highlighted() {
      return highlighted();
    },
    get id() {
      return id();
    },
    get nativeButton() {
      return params.nativeButton;
    },
  });

  return {
    disabled,
    highlighted,
    itemProps,
    getItemProps,
    getItemEventHandlers,
    itemAttributes,
    ref: [itemRef, listItem.ref],
  };
}

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

/**
 * Solid-only: the event handlers a directly bound item element takes from
 * `getItemEventHandlers`.
 */
export const MENU_ITEM_EVENT_KEYS = [
  'onClick',
  'onMouseDown',
  'onKeyDown',
  'onKeyUp',
  'onPointerDown',
  'onMouseMove',
  'onMouseUp',
  'onFocus',
  'onPointerLeave',
];

/** Solid-only: the attributes a directly bound item element takes from `itemAttributes`. */
export const MENU_ITEM_BOUND_ATTRIBUTES = [
  'role',
  'tabindex',
  'tabIndex',
  'aria-selected',
  'aria-disabled',
  'data-disabled',
  'data-highlighted',
];

export interface MenuItemAttributes {
  id: IdProp;
  tabindex: number;
  'aria-selected': 'true' | 'false' | undefined;
  'aria-disabled': 'true' | 'false' | undefined;
}

export type MenuItemEventHandlers = ReturnType<UseMenuItemReturnValue['getItemEventHandlers']>;

export interface UseRegularMenuItemParameters extends Pick<
  UseMenuItemParameters,
  'closeOnClick' | 'disabled' | 'id' | 'nativeButton'
> {
  /**
   * Overrides the text used for keyboard text navigation and filtering.
   */
  label: string | undefined;
}

export interface UseRegularMenuItemReturnValue extends Pick<
  UseMenuItemReturnValue,
  'getItemProps' | 'getItemEventHandlers' | 'itemAttributes'
> {
  /**
   * Whether the item or its menu is disabled.
   */
  disabled: Accessor<boolean>;
  /**
   * Whether the item is highlighted.
   */
  highlighted: Accessor<boolean>;
  /**
   * The list navigation props of the menu.
   */
  itemProps: HTMLProps;
  /**
   * The refs to attach to the item's element.
   */
  ref: Array<(element: HTMLElement) => void>;
}

export interface UseMenuItemParameters extends Omit<UseMenuItemCommonPropsParameters, 'itemRef'> {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the component renders a native `<button>` element when replacing it
   * via the `render` prop.
   * Set to `false` if the rendered element is not a button (for example, `<div>`).
   * @default false
   */
  nativeButton: boolean;
}

export interface UseMenuItemReturnValue {
  /**
   * Resolver for the root slot's props.
   * @param externalProps event handlers for the root slot
   * @returns props that should be spread on the root slot
   */
  getItemProps: (externalProps?: HTMLProps) => HTMLProps;
  /**
   * Solid-only: the event handlers of `getItemProps` over the given layers, for an element bound
   * directly.
   */
  getItemEventHandlers: (externalLayers: Array<Record<string, any> | undefined>) => {
    onClick: (event: MouseEvent) => void;
    onMouseDown: (event: MouseEvent) => void;
    onKeyDown: (event: KeyboardEvent) => void;
    onKeyUp: (event: KeyboardEvent) => void;
    onPointerDown: (event: PointerEvent) => void;
    onMouseMove: (event: MouseEvent) => void;
    onMouseUp: (event: MouseEvent) => void;
    onFocus: (event: FocusEvent) => void;
    onPointerLeave: (event: PointerEvent) => void;
  };
  /**
   * Solid-only: the attributes of `getItemProps` other than `role`, for an element bound directly.
   */
  itemAttributes: MenuItemAttributes;
  /**
   * The ref to the component's root DOM element.
   */
  itemRef: (element: HTMLElement | null) => void;
}

export interface UseMenuItemState {}
