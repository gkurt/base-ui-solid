// Port of packages/react/src/menu/checkbox-item/MenuCheckboxItem.tsx
//
// Solid: props are read lazily; the state is a getter object, which is also the context value.
// `ref` stays in the element props (see PORTING.md). A filtered-out item renders nothing
// through a `<Show>` over `useMenuFilterItem`'s `visible` accessor.
import { omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../../base-utils/useControlled';
import { NOOP } from '../../base-utils/empty';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { mergeProps } from '../../merge-props';
import { MenuCheckboxItemContext } from './MenuCheckboxItemContext';
import { useRegularMenuItem } from '../item/useMenuItem';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, NonNativeButtonProps } from '../../internals/types';
import { itemMapping } from '../utils/stateAttributesMapping';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type { MenuRoot } from '../root/MenuRoot';

function MenuCheckboxItemPlain(componentProps: MenuCheckboxItem.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'id',
    'label',
    'nativeButton',
    'disabled',
    'closeOnClick',
    'checked',
    'onCheckedChange',
    'style',
  );
  const checked = () => componentProps.checked ?? false;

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
      return componentProps.closeOnClick ?? false;
    },
    get nativeButton() {
      return componentProps.nativeButton ?? false;
    },
  });

  const state: MenuCheckboxItemState = {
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

    componentProps.onCheckedChange?.(!checked(), details);
  }

  return (
    <MenuCheckboxItemContext value={state}>
      {useRenderElement('div', componentProps, {
        state,
        stateAttributesMapping: itemMapping,
        props: [
          itemProps,
          {
            role: 'menuitemcheckbox',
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
    </MenuCheckboxItemContext>
  );
}

/**
 * A menu item that toggles a setting on or off.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuCheckboxItem(props: MenuCheckboxItem.Props): JSX.Element {
  const plainProps = omit(props, 'checked', 'defaultChecked', 'onCheckedChange');

  // Owned above the element so an uncontrolled item keeps its state while a filter hides it.
  const [checked, setChecked] = useControlled({
    controlled: () => props.checked,
    default: props.defaultChecked ?? false,
    name: 'MenuCheckboxItem',
    state: 'checked',
  });

  const filterItem = useMenuFilterItem(props);

  function handleCheckedChange(
    nextChecked: boolean,
    eventDetails: MenuCheckboxItem.ChangeEventDetails,
  ) {
    props.onCheckedChange?.(nextChecked, eventDetails);
    if (!eventDetails.isCanceled) {
      setChecked(nextChecked);
    }
  }

  // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to the
  // spread's own `ref`.
  const itemProps = mergeProps<MenuCheckboxItem.Props>(plainProps, {
    get checked() {
      return checked();
    },
    onCheckedChange: handleCheckedChange,
    ref: filterItem.ref ?? undefined,
  });

  const element = () => (
    <MenuCheckboxItemPlain {...itemProps} />
  );

  return filterItem.filtered ? <Show when={filterItem.visible()}>{element()}</Show> : element();
}

export interface MenuCheckboxItemState {
  /**
   * Whether the checkbox item should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the checkbox item is currently highlighted.
   */
  highlighted: boolean;
  /**
   * Whether the checkbox item is currently ticked.
   */
  checked: boolean;
}

export interface MenuCheckboxItemProps
  extends NonNativeButtonProps, BaseUIComponentProps<'div', MenuCheckboxItemState> {
  /**
   * Whether the checkbox item is currently ticked.
   *
   * To render an uncontrolled checkbox item, use the `defaultChecked` prop instead.
   */
  checked?: boolean | undefined;
  /**
   * Whether the checkbox item is initially ticked.
   *
   * To render a controlled checkbox item, use the `checked` prop instead.
   * @default false
   */
  defaultChecked?: boolean | undefined;
  /**
   * Event handler called when the checkbox item is ticked or unticked.
   */
  onCheckedChange?:
    | ((checked: boolean, eventDetails: MenuCheckboxItem.ChangeEventDetails) => void)
    | undefined;
  /**
   * The click handler for the menu item.
   */
  onClick?: BaseUIComponentProps<'div', MenuCheckboxItemState>['onClick'] | undefined;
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

export type MenuCheckboxItemChangeEventReason = MenuRoot.ChangeEventReason;
export type MenuCheckboxItemChangeEventDetails = MenuRoot.ChangeEventDetails;

export namespace MenuCheckboxItem {
  export type State = MenuCheckboxItemState;
  export type Props = MenuCheckboxItemProps;
  export type ChangeEventReason = MenuCheckboxItemChangeEventReason;
  export type ChangeEventDetails = MenuCheckboxItemChangeEventDetails;
}
