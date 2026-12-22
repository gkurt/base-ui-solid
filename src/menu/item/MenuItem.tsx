// Port of packages/react/src/menu/item/MenuItem.tsx
//
// Solid: props are read lazily and the state is a getter object. `ref` stays in the element props
// (see PORTING.md). A filtered-out item renders nothing through a
// `<Show>` over `useMenuFilterItem`'s `visible` accessor.
// Solid-only: with no `render` prop the `<div>` is rendered with its attributes bound directly
// (see `MenuItemPlain`).
import { isStatic, omit, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { mergeProps } from '../../merge-props';
import {
  MENU_ITEM_BOUND_ATTRIBUTES,
  MENU_ITEM_EVENT_KEYS,
  useRegularMenuItem,
} from './useMenuItem';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps, NonNativeButtonProps } from '../../internals/types';

type RefCallback = (instance: HTMLElement) => void;

// Solid: the user's props and the filter's ref (which wraps the user's `ref`) are passed apart, so
// the direct path reads the user's own props object (a spread at the call site would make them a
// merged proxy).
function MenuItemPlain(wrapperProps: {
  props: MenuItem.Props;
  filterRef: RefCallback | undefined;
}): JSX.Element {
  // eslint-disable-next-line solid/reactivity
  const { props: componentProps, filterRef } = wrapperProps;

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

  // Solid-only: the common case binds the item's attributes directly in JSX (see
  // `utils/directProps.ts`): every value comes from the same hooks as the merged path below. The
  // merged path is kept for a `render` prop, `nativeButton`, props passed through a spread and a
  // prop that sets an attribute this component binds.
  const otherKeys = getOtherPropKeys(componentProps, ITEM_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    !untrack(() => componentProps.nativeButton)
  ) {
    const handlers = getItemEventHandlers([itemProps, componentProps as HTMLProps]);
    const mergedRef = useMergedRefs<HTMLElement>(filterRef, ref[0], ref[1]);
    const element = (
      <div
        id={itemAttributes.id}
        role="menuitem"
        tabindex={itemAttributes.tabindex}
        aria-selected={itemAttributes['aria-selected']}
        aria-disabled={itemAttributes['aria-disabled']}
        data-disabled={disabled() ? '' : undefined}
        data-highlighted={highlighted() ? '' : undefined}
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
    spreadOtherProps(element, componentProps, otherKeys, ITEM_DIRECT_PROPS);
    return element;
  }

  // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to the
  // spread's own `ref`.
  const mergedProps = mergeProps<MenuItem.Props>(componentProps, { ref: filterRef });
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
    props: [itemProps, elementProps, getItemProps],
    ref,
  });
}

const ITEM_DIRECT_PROPS = createDirectProps(
  [
    'render',
    'class',
    'style',
    'id',
    'label',
    'nativeButton',
    'disabled',
    'closeOnClick',
    'ref',
    'children',
    ...MENU_ITEM_EVENT_KEYS,
  ],
  MENU_ITEM_BOUND_ATTRIBUTES,
);

/**
 * An individual interactive item in the menu.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuItem(props: MenuItem.Props): JSX.Element {
  const filterItem = useMenuFilterItem(props);

  const element = () => (
    <MenuItemPlain props={props} filterRef={(filterItem.ref ?? undefined) as RefCallback | undefined} />
  );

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
  id?: string | false | undefined;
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
