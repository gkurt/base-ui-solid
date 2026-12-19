// Port of packages/react/src/menu/item/MenuItem.tsx
//
// Solid: props are read lazily and the state is a getter object. `ref` stays in the element props
// (see PORTING.md). A filtered-out item renders nothing through a
// `<Show>` over `useMenuFilterItem`'s `visible` accessor.
import { omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { mergeProps } from '../../merge-props';
import { useRegularMenuItem } from './useMenuItem';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, NonNativeButtonProps } from '../../internals/types';

function MenuItemPlain(componentProps: MenuItem.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'id',
    'label',
    'nativeButton',
    'disabled',
    'closeOnClick',
    'style',
  );

  const { disabled, highlighted, itemProps, getItemProps, ref } = useRegularMenuItem({
    get label() {
      return componentProps.label;
    },
    get id() {
      return componentProps.id;
    },
    get disabled() {
      return componentProps.disabled ?? false;
    },
    get closeOnClick() {
      return componentProps.closeOnClick ?? true;
    },
    get nativeButton() {
      return componentProps.nativeButton ?? false;
    },
  });

  const state: MenuItemState = {
    get disabled() {
      return disabled();
    },
    get highlighted() {
      return highlighted();
    },
  };

  return useRenderElement('div', componentProps, {
    state,
    props: [itemProps, elementProps, getItemProps],
    ref,
  });
}

/**
 * An individual interactive item in the menu.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuItem(props: MenuItem.Props): JSX.Element {
  const filterItem = useMenuFilterItem(props);

  // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to the
  // spread's own `ref`.
  const itemProps = mergeProps<MenuItem.Props>(props, { ref: filterItem.ref ?? undefined });

  const element = () => <MenuItemPlain {...itemProps} />;

  return filterItem.filtered ? <Show when={filterItem.visible()}>{element()}</Show> : element();
}

export interface MenuItemState {
  /**
   * Whether the item should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the item is highlighted.
   */
  highlighted: boolean;
}

export interface MenuItemProps
  extends NonNativeButtonProps, BaseUIComponentProps<'div', MenuItemState> {
  /**
   * The click handler for the menu item.
   */
  onClick?: BaseUIComponentProps<'div', MenuItemState>['onClick'] | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Overrides the text used for keyboard text navigation and filtering.
   * Falls back to the rendered text when not provided.
   */
  label?: string | undefined;
  /**
   * @ignore
   */
  id?: string | undefined;
  /**
   * Whether to close the menu when the item is clicked.
   *
   * @default true
   */
  closeOnClick?: boolean | undefined;
}

export namespace MenuItem {
  export type State = MenuItemState;
  export type Props = MenuItemProps;
}
