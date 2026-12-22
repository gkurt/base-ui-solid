// Port of packages/react/src/menu/radio-item/MenuRadioItem.tsx
//
// Solid: props are read lazily; the state is a getter object, which is also the context value.
// `ref` stays in the element props (see PORTING.md). A filtered-out item renders nothing
// through a `<Show>` over `useMenuFilterItem`'s `visible` accessor.
// Solid-only: with no `render` prop the `<div>` is rendered with its attributes bound directly
// (see `MenuRadioItemPlain`).
import { isStatic, omit, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { NOOP } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { mergeProps } from '../../merge-props';
import { useMenuRootContext } from '../root/MenuRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps, NonNativeButtonProps } from '../../internals/types';
import { useMenuRadioGroupContext } from '../radio-group/MenuRadioGroupContext';
import { MenuRadioItemContext } from './MenuRadioItemContext';
import { itemMapping } from '../utils/stateAttributesMapping';
import {
  MENU_ITEM_BOUND_ATTRIBUTES,
  MENU_ITEM_EVENT_KEYS,
  useRegularMenuItem,
} from '../item/useMenuItem';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';

type RefCallback = (instance: HTMLElement) => void;

// Solid: the user's props and the filter's ref (which wraps the user's `ref`) are passed apart, so
// the direct path reads the user's own props object (a spread at the call site would make them a
// merged proxy).
function MenuRadioItemPlain(wrapperProps: {
  props: MenuRadioItem.Props;
  filterRef: RefCallback | undefined;
}): JSX.Element {
  // eslint-disable-next-line solid/reactivity
  const { props: componentProps, filterRef } = wrapperProps;

  // Reports a missing `Menu.Root` before a missing `Menu.RadioGroup`.
  useMenuRootContext();
  const radioGroupContext = useMenuRadioGroupContext();

  const { disabled, highlighted, itemProps, getItemProps, getItemEventHandlers, itemAttributes, ref } =
    useRegularMenuItem({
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

  const radioProps = {
    role: 'menuitemradio',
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
  const otherKeys = getOtherPropKeys(componentProps, RADIO_ITEM_DIRECT_PROPS);
  const renderElement =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    !untrack(() => componentProps.nativeButton)
      ? () => {
          const handlers = getItemEventHandlers([
            itemProps,
            radioProps,
            componentProps as HTMLProps,
          ]);
          const mergedRef = useMergedRefs<HTMLElement>(filterRef, ref[0], ref[1]);
          const element = (
            <div
              id={itemAttributes.id}
              role="menuitemradio"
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
          spreadOtherProps(element, componentProps, otherKeys, RADIO_ITEM_DIRECT_PROPS);
          return element;
        }
      : () => {
          // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to
          // the spread's own `ref`.
          const mergedProps = mergeProps<MenuRadioItem.Props>(componentProps, { ref: filterRef });
          const elementProps = omit(
            mergedProps,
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
          return useRenderElement('div', mergedProps, {
            state,
            stateAttributesMapping: itemMapping,
            props: [itemProps, radioProps, elementProps, getItemProps],
            ref,
          });
        };

  return <MenuRadioItemContext value={state}>{renderElement()}</MenuRadioItemContext>;
}

const RADIO_ITEM_DIRECT_PROPS = createDirectProps(
  [
    'render',
    'class',
    'style',
    'id',
    'label',
    'nativeButton',
    'disabled',
    'closeOnClick',
    'value',
    'ref',
    'children',
    ...MENU_ITEM_EVENT_KEYS,
  ],
  [...MENU_ITEM_BOUND_ATTRIBUTES, 'aria-checked', 'data-checked', 'data-unchecked'],
);

/**
 * A menu item that works like a radio button in a given group.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuRadioItem(props: MenuRadioItem.Props): JSX.Element {
  const filterItem = useMenuFilterItem(props);

  const element = () => (
    <MenuRadioItemPlain
      props={props}
      filterRef={(filterItem.ref ?? undefined) as RefCallback | undefined}
    />
  );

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
  id?: string | false | undefined;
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
