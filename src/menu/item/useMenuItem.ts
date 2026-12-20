// Port of packages/react/src/menu/item/useMenuItem.ts
//
// Solid: `params` is read lazily (pass getters for values that change); `disabled` and
// `highlighted` are returned as accessors. The component's own `ref` stays in its props, so
// `useRegularMenuItem` takes no forwarded ref. `getItemProps` is a props getter for
// `useRenderElement`'s props list.
import { untrack, type Accessor } from 'solid-js';
import { useSelection } from '../../base-utils/store/useStore';
import { useButton } from '../../internals/use-button';
import { mergeProps } from '../../merge-props';
import type { HTMLProps } from '../../internals/types';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useMenuItemCommonProps } from './useMenuItemCommonProps';
import type { UseMenuItemCommonPropsParameters } from './useMenuItemCommonProps';
import { useMenuRootContext } from '../root/MenuRootContext';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';

export function useMenuItem(params: UseMenuItemParameters): UseMenuItemReturnValue {
  const itemRef: { current: HTMLElement | null } = { current: null };

  const { getButtonProps, buttonRef } = useButton({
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

  return {
    getItemProps,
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

  const { getItemProps, itemRef } = useMenuItem({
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
    ref: [itemRef, listItem.ref],
  };
}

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
  'getItemProps'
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
   * The ref to the component's root DOM element.
   */
  itemRef: (element: HTMLElement | null) => void;
}

export interface UseMenuItemState {}
