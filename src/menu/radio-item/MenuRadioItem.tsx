// Port of packages/react/src/menu/radio-item/MenuRadioItem.tsx
//
// Solid: props are read lazily; the state is a getter object, which is also the context value.
// `ref` stays in the element props (see PORTING.md). A filtered-out item renders nothing
// through a `<Show>` over `useMenuFilterItem`'s `visible` accessor.
import { omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { NOOP } from '../../base-utils/empty';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { mergeProps } from '../../merge-props';
import { useMenuRootContext } from '../root/MenuRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, NonNativeButtonProps } from '../../internals/types';
import { useMenuRadioGroupContext } from '../radio-group/MenuRadioGroupContext';
import { MenuRadioItemContext } from './MenuRadioItemContext';
import { itemMapping } from '../utils/stateAttributesMapping';
import { useRegularMenuItem } from '../item/useMenuItem';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';

function MenuRadioItemPlain(componentProps: MenuRadioItem.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'id',
    'label',
    'nativeButton',
    'disabled',
    'closeOnClick',
    'value',
    'style',
  );

  // Reports a missing `Menu.Root` before a missing `Menu.RadioGroup`.
  useMenuRootContext();
  const radioGroupContext = useMenuRadioGroupContext();

  const { disabled, highlighted, itemProps, getItemProps, ref } = useRegularMenuItem({
    get label() {
      return componentProps.label;
    },
    get id() {
      return componentProps.id;
    },
    get disabled() {
      return (componentProps.disabled ?? false) || radioGroupContext.disabled;
    },
    get closeOnClick() {
      return componentProps.closeOnClick ?? false;
    },
    get nativeButton() {
      return componentProps.nativeButton ?? false;
    },
  });
  const checked = () => radioGroupContext.value === componentProps.value;

  const state: MenuRadioItemState = {
    get disabled() {
      return disabled();
    },
    get highlighted() {
      return highlighted();
    },
    get checked() {
      return checked();
    },
  };

  function handleClick(event: MouseEvent) {
    const details = createChangeEventDetails(REASONS.itemPress, event, undefined, {
      preventUnmountOnClose: NOOP,
    });

    radioGroupContext.setValue(componentProps.value, details);
  }

  return (
    <MenuRadioItemContext value={state}>
      {useRenderElement('div', componentProps, {
        state,
        stateAttributesMapping: itemMapping,
        props: [
          itemProps,
          {
            role: 'menuitemradio',
            get 'aria-checked'() {
              return checked();
            },
            onClick: handleClick,
          },
          elementProps,
          getItemProps,
        ],
        ref,
      })}
    </MenuRadioItemContext>
  );
}

/**
 * A menu item that works like a radio button in a given group.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuRadioItem(props: MenuRadioItem.Props): JSX.Element {
  const filterItem = useMenuFilterItem(props);

  // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to the
  // spread's own `ref`.
  const itemProps = mergeProps<MenuRadioItem.Props>(props, { ref: filterItem.ref ?? undefined });

  const element = () => <MenuRadioItemPlain {...itemProps} />;

  return filterItem.filtered ? <Show when={filterItem.visible()}>{element()}</Show> : element();
}

export interface MenuRadioItemState {
  /**
   * Whether the radio item should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the radio item is currently highlighted.
   */
  highlighted: boolean;
  /**
   * Whether the radio item is currently selected.
   */
  checked: boolean;
}

export interface MenuRadioItemProps
  extends NonNativeButtonProps, BaseUIComponentProps<'div', MenuRadioItemState> {
  /**
   * Value of the radio item.
   * This is the value that will be set in the MenuRadioGroup when the item is selected.
   */
  value: any;
  /**
   * The click handler for the menu item.
   */
  onClick?: BaseUIComponentProps<'div', MenuRadioItemState>['onClick'] | undefined;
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
   * @default false
   */
  closeOnClick?: boolean | undefined;
}

export namespace MenuRadioItem {
  export type State = MenuRadioItemState;
  export type Props = MenuRadioItemProps;
}
