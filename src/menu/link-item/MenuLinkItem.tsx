// Port of packages/react/src/menu/link-item/MenuLinkItem.tsx
// Solid: props are read lazily and the state is a getter object. `ref` stays in the element props
// (see PORTING.md).
import { omit, Show } from 'solid-js';
import { useSelection } from '../../base-utils/store/useStore';
import type { JSX } from '@solidjs/web';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { useMenuRootContext } from '../root/MenuRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { useBaseUiId } from '../../internals/useBaseUiId';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import { useMenuItemCommonProps } from '../item/useMenuItemCommonProps';
import { useButton } from '../../internals/use-button';
import { mergeProps } from '../../merge-props';
import { createLiveProps } from '../../base-utils/createLiveProps';

function MenuLinkItemPlain(componentProps: MenuLinkItem.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'id', 'label', 'closeOnClick', 'style');

  const { store } = useMenuRootContext();

  const linkRef: { current: HTMLElement | null } = { current: null };

  const listItem = useCompositeListItem({
    guess: true,
    get label() {
      return componentProps.label;
    },
  });
  const id = useBaseUiId(() => componentProps.id);

  // Solid: `useSelection`, so a change of the selected index or value only updates the items
  // whose result changes, as upstream's `useStore` compares each item's selected value before
  // re-rendering it.
  const highlighted = useSelection(() => store.select('isActive', listItem.index()));
  const itemProps = createLiveProps(() => store.select('itemProps'));

  const { getButtonProps, buttonRef } = useButton({
    native: false,
    composite: true,
  });

  const commonProps = useMenuItemCommonProps({
    get closeOnClick() {
      return componentProps.closeOnClick ?? false;
    },
    get highlighted() {
      return highlighted();
    },
    get id() {
      return id();
    },
    itemRef: linkRef,
  });

  function getItemProps(externalProps?: HTMLProps): HTMLProps {
    return mergeProps<HTMLProps>(commonProps, externalProps, getButtonProps);
  }

  const state: MenuLinkItemState = {
    get highlighted() {
      return highlighted();
    },
  };

  return useRenderElement('a', componentProps, {
    state,
    props: [itemProps, elementProps, getItemProps],
    ref: [
      (element: HTMLElement) => {
        linkRef.current = element;
      },
      buttonRef,
      listItem.ref,
    ],
  });
}

/**
 * A link in the menu that can be used to navigate to a different page or section.
 * Renders an `<a>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuLinkItem(props: MenuLinkItem.Props): JSX.Element {
  const filterItem = useMenuFilterItem(props);

  // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to the
  // spread's own `ref`.
  const itemProps = mergeProps<MenuLinkItem.Props>(props, { ref: filterItem.ref ?? undefined });

  const element = () => <MenuLinkItemPlain {...itemProps} />;

  return filterItem.filtered ? <Show when={filterItem.visible()}>{element()}</Show> : element();
}

export interface MenuLinkItemState {
  /**
   * Whether the item is highlighted.
   */
  highlighted: boolean;
}

export interface MenuLinkItemProps extends BaseUIComponentProps<'a', MenuLinkItemState> {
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
   * @default false
   */
  closeOnClick?: boolean | undefined;
}

export namespace MenuLinkItem {
  export type State = MenuLinkItemState;
  export type Props = MenuLinkItemProps;
}
