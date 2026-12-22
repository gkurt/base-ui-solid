// Port of packages/react/src/menu/link-item/MenuLinkItem.tsx
// Solid: props are read lazily and the state is a getter object. `ref` stays in the element props
// (see PORTING.md).
// Solid-only: with no `render` prop the `<a>` is rendered with its attributes bound directly (see
// `utils/directProps.ts`).
import { isStatic, omit, Show, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useSelection } from '../../base-utils/store/useStore';
import type { JSX } from '@solidjs/web';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { useMenuRootContext } from '../root/MenuRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { useBaseUiId } from '../../internals/useBaseUiId';
import type { BaseUIComponentProps, BaseUIEvent, HTMLProps } from '../../internals/types';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import { useMenuItemCommonProps } from '../item/useMenuItemCommonProps';
import { useButton } from '../../internals/use-button';
import { makeEventPreventable, mergeProps, mergePropsN } from '../../merge-props';
import { createLiveProps } from '../../base-utils/createLiveProps';

type RefCallback = (instance: HTMLElement) => void;

// Solid: the user's props and the filter's ref (which wraps the user's `ref`) are passed apart, so
// the direct path reads the user's own props object (a spread at the call site would make them a
// merged proxy).
function MenuLinkItemPlain(wrapperProps: {
  props: MenuLinkItem.Props;
  filterRef: RefCallback | undefined;
}): JSX.Element {
  // eslint-disable-next-line solid/reactivity
  const { props: componentProps, filterRef } = wrapperProps;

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

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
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

  const setLinkElement = (element: HTMLElement) => {
    linkRef.current = element;
  };

  // Solid-only: the common case binds the link's attributes directly in JSX (see
  // `utils/directProps.ts`): every value comes from the same hooks as the merged path below. The
  // handlers are read when an event fires, chained as `mergeProps` chains them (the user's first)
  // and wrapped by the button's handlers as `getButtonProps` does. The merged path is kept for a
  // `render` prop, props passed through a spread and a prop that sets an attribute this component
  // binds.
  const otherKeys = getOtherPropKeys(componentProps, LINK_ITEM_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const handlers = mergePropsN<Record<string, any>>([
      commonProps,
      itemProps,
      componentProps as HTMLProps,
    ]);
    const on = (key: string) => (event: Event) => handlers[key]?.(event);
    const buttonHandlers = getButtonEventHandlers({
      onClick: on('onClick'),
      onMouseDown: on('onMouseDown'),
      onKeyDown: on('onKeyDown'),
      onKeyUp: on('onKeyUp'),
      onPointerDown: on('onPointerDown'),
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers, so its
    // `onKeyDown` runs first.
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<KeyboardEvent>);
      focusableWhenDisabledProps.onKeyDown(event);
      if (!event.baseUIHandlerPrevented) {
        buttonHandlers.onKeyDown(event);
      }
    };
    const mergedRef = useMergedRefs<HTMLElement>(
      filterRef,
      setLinkElement,
      buttonRef,
      listItem.ref,
    );
    const element = (
      <a
        id={commonProps.id as string | undefined}
        role="menuitem"
        tabindex={commonProps.tabindex as number}
        aria-selected={ariaValue(commonProps['aria-selected'])}
        aria-disabled={ariaValue(focusableWhenDisabledProps['aria-disabled'])}
        data-highlighted={highlighted() ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={mergedRef!}
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
        onMouseMove={on('onMouseMove')}
        onMouseUp={on('onMouseUp')}
        onFocus={on('onFocus')}
        onPointerLeave={on('onPointerLeave')}
      >
        {componentProps.children}
      </a>
    ) as HTMLAnchorElement;
    spreadOtherProps(element, componentProps, otherKeys, LINK_ITEM_DIRECT_PROPS);
    return element;
  }

  // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to the
  // spread's own `ref`.
  const mergedProps = mergeProps<MenuLinkItem.Props>(componentProps, { ref: filterRef });
  const elementProps = omit(mergedProps, 'render', 'class', 'id', 'label', 'closeOnClick', 'style');

  return useRenderElement('a', mergedProps, {
    state,
    props: [itemProps, elementProps, getItemProps],
    ref: [setLinkElement, buttonRef, listItem.ref],
  });
}

const LINK_ITEM_DIRECT_PROPS = createDirectProps(
  [
    'render',
    'class',
    'style',
    'id',
    'label',
    'closeOnClick',
    'ref',
    'children',
    'onClick',
    'onMouseDown',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
    'onMouseMove',
    'onMouseUp',
    'onFocus',
    'onPointerLeave',
  ],
  ['role', 'tabindex', 'tabIndex', 'aria-selected', 'aria-disabled', 'data-highlighted'],
);

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

/**
 * A link in the menu that can be used to navigate to a different page or section.
 * Renders an `<a>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuLinkItem(props: MenuLinkItem.Props): JSX.Element {
  const filterItem = useMenuFilterItem(props);

  const element = () => (
    <MenuLinkItemPlain
      props={props}
      filterRef={(filterItem.ref ?? undefined) as RefCallback | undefined}
    />
  );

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
  id?: string | false | undefined;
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
