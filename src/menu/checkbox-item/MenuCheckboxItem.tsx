// Port of packages/react/src/menu/checkbox-item/MenuCheckboxItem.tsx
//
// Solid: props are read lazily; the state is a getter object, which is also the context value.
// `ref` stays in the element props (see PORTING.md). A filtered-out item renders nothing
// through a `<Show>` over `useMenuFilterItem`'s `visible` accessor.
// Solid-only: with no `render` prop the `<div>` is rendered with its attributes bound directly
// (see `MenuCheckboxItemPlain`).
import { isStatic, omit, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../../base-utils/useControlled';
import { NOOP } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { mergeProps } from '../../merge-props';
import { MenuCheckboxItemContext } from './MenuCheckboxItemContext';
import {
  MENU_ITEM_BOUND_ATTRIBUTES,
  MENU_ITEM_EVENT_KEYS,
  useRegularMenuItem,
} from '../item/useMenuItem';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps, NonNativeButtonProps } from '../../internals/types';
import { itemMapping } from '../utils/stateAttributesMapping';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type { MenuRoot } from '../root/MenuRoot';

type RefCallback = (instance: HTMLElement) => void;

// Solid: the user's props, the checked state owned by `MenuCheckboxItem` and the filter's ref
// (which wraps the user's `ref`) are passed apart, so the direct path reads the user's own props
// object (a spread at the call site would make them a merged proxy).
function MenuCheckboxItemPlain(wrapperProps: {
  props: MenuCheckboxItem.Props;
  checked: () => boolean;
  onCheckedChange: NonNullable<MenuCheckboxItem.Props['onCheckedChange']>;
  filterRef: RefCallback | undefined;
}): JSX.Element {
  // eslint-disable-next-line solid/reactivity
  const { props: componentProps, checked, onCheckedChange, filterRef } = wrapperProps;

  const { disabled, highlighted, itemProps, getItemProps, getItemEventHandlers, itemAttributes, ref } =
    useRegularMenuItem({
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

    onCheckedChange(!checked(), details);
  }

  const checkboxProps = {
    role: 'menuitemcheckbox',
    get 'aria-checked'() {
      return checked();
    },
    onClick: handleClick,
  };

  // Solid-only: the common case binds the item's attributes directly in JSX (see
  // `utils/directProps.ts`): every value comes from the same hooks as the merged path below. The
  // merged path is kept for a `render` prop, `nativeButton`, props passed through a spread and a
  // prop that sets an attribute this component binds. The element is created as the provider's
  // child, so its children resolve the context.
  const otherKeys = getOtherPropKeys(componentProps, CHECKBOX_ITEM_DIRECT_PROPS);
  const renderElement =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    !untrack(() => componentProps.nativeButton)
      ? () => {
          const handlers = getItemEventHandlers([
            itemProps,
            checkboxProps,
            componentProps as HTMLProps,
          ]);
          const mergedRef = useMergedRefs<HTMLElement>(filterRef, ref[0], ref[1]);
          const element = (
            <div
              id={itemAttributes.id}
              role="menuitemcheckbox"
              aria-checked={checked() ? 'true' : 'false'}
              tabindex={itemAttributes.tabindex}
              aria-selected={itemAttributes['aria-selected']}
              aria-disabled={itemAttributes['aria-disabled']}
              data-disabled={disabled() ? '' : undefined}
              data-highlighted={highlighted() ? '' : undefined}
              data-checked={checked() ? '' : undefined}
              data-unchecked={checked() ? undefined : ''}
              class={resolveClassName(componentProps.class as any, state)}
              style={resolveStyle(componentProps.style as any, state)}
              ref={mergedRef!}
              onClick={handlers.onClick}
              onMouseDown={handlers.onMouseDown}
              onKeyDown={handlers.onKeyDown}
              onKeyUp={handlers.onKeyUp}
              onPointerDown={handlers.onPointerDown}
              onMouseMove={handlers.onMouseMove}
              onMouseUp={handlers.onMouseUp}
              onFocus={handlers.onFocus}
              onPointerLeave={handlers.onPointerLeave}
            >
              {componentProps.children}
            </div>
          ) as HTMLDivElement;
          spreadOtherProps(element, componentProps, otherKeys, CHECKBOX_ITEM_DIRECT_PROPS);
          return element;
        }
      : () => {
          // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to
          // the spread's own `ref`.
          const mergedProps = mergeProps<MenuCheckboxItem.Props>(
            omit(componentProps, 'checked', 'defaultChecked', 'onCheckedChange'),
            { ref: filterRef },
          );
          const elementProps = omit(
            mergedProps,
            'render',
            'class',
            'id',
            'label',
            'nativeButton',
            'disabled',
            'closeOnClick',
            'style',
          );
          return useRenderElement('div', mergedProps, {
            state,
            stateAttributesMapping: itemMapping,
            props: [itemProps, checkboxProps, elementProps, getItemProps],
            ref,
          });
        };

  return <MenuCheckboxItemContext value={state}>{renderElement()}</MenuCheckboxItemContext>;
}

const CHECKBOX_ITEM_DIRECT_PROPS = createDirectProps(
  [
    'render',
    'class',
    'style',
    'id',
    'label',
    'nativeButton',
    'disabled',
    'closeOnClick',
    'checked',
    'defaultChecked',
    'onCheckedChange',
    'ref',
    'children',
    ...MENU_ITEM_EVENT_KEYS,
  ],
  [...MENU_ITEM_BOUND_ATTRIBUTES, 'aria-checked', 'data-checked', 'data-unchecked'],
);

/**
 * A menu item that toggles a setting on or off.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuCheckboxItem(props: MenuCheckboxItem.Props): JSX.Element {
  // Owned above the element so an uncontrolled item keeps its state while a filter hides it.
  const [checked, setChecked] = useControlled({
    controlled: () => props.checked,
    default: untrack(() => props.defaultChecked) ?? false,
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

  const element = () => (
    <MenuCheckboxItemPlain
      props={props}
      checked={checked}
      onCheckedChange={handleCheckedChange}
      filterRef={(filterItem.ref ?? undefined) as RefCallback | undefined}
    />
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
  id?: string | false | undefined;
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
