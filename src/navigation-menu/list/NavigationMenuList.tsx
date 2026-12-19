// Port of packages/react/src/navigation-menu/list/NavigationMenuList.tsx
//
// Solid: runs once.
// - WORKAROUND(shared bug): `useHoverPopupInteraction` and `useDismiss` take a fixed store, but the
//   List's store is the active trigger's, which changes (upstream re-runs their effects with it).
//   They are re-created under a memo whenever the store changes, which disposes the previous ones.
// - The dismiss context holds an accessor of the dismiss props.
// - The element is created inside the dismiss provider (see PORTING.md). `className` is `class`,
//   and the component's `ref` stays in its element props.
import { createMemo, omit, untrack, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { closest, getTarget } from '../../base-utils/shadowDom';
import { useDismiss } from '../../utils/popups/interactions/useDismiss';
import { useHoverPopupInteraction } from '../../utils/popups/interactions/useHoverPopupInteraction';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { CompositeRoot } from '../../internals/composite/root/CompositeRoot';
import { useNavigationMenuRootContext } from '../root/NavigationMenuRootContext';
import { NAVIGATION_MENU_TRIGGER_IDENTIFIER } from '../utils/constants';
import { NavigationMenuDismissContext } from './NavigationMenuDismissContext';
import { getEmptyRootStore } from '../../utils/popups/floating-root/getEmptyRootStore';
import type { FloatingRootStore } from '../../utils/popups/floating-root/FloatingRootStore';
import type { ElementProps } from '../../utils/popups/types';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * Solid: see the file header.
 */
function useWithStore<S, R>(store: Accessor<S>, hook: (store: S) => R): Accessor<R> {
  return createMemo(() => {
    const currentStore = store();
    return untrack(() => hook(currentStore));
  });
}

/**
 * Contains a list of navigation menu items.
 * Renders a `<ul>` element.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuList(componentProps: NavigationMenuList.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const rootContext = useNavigationMenuRootContext();
  const nested = rootContext.nested;

  const fallbackStore = getEmptyRootStore();
  const store = (): FloatingRootStore => rootContext.floatingRootStore || fallbackStore;

  const interactionsEnabled = () =>
    rootContext.positionerElement != null || rootContext.value == null;
  const hoverInteractionsEnabled = () =>
    rootContext.positionerElement != null ||
    rootContext.viewportElement != null ||
    rootContext.value == null;

  const dismiss = useWithStore(store, (currentStore) => {
    useHoverPopupInteraction(currentStore, {
      get enabled() {
        return Boolean(rootContext.floatingRootStore) && hoverInteractionsEnabled();
      },
      get closeDelay() {
        return rootContext.closeDelay;
      },
    });

    return useDismiss(currentStore, {
      get enabled() {
        return interactionsEnabled();
      },
      outsidePressEvent: 'intentional',
      outsidePress(event) {
        const target = getTarget(event) as HTMLElement | null;
        return closest(target, `[${NAVIGATION_MENU_TRIGGER_IDENTIFIER}]`) === null;
      },
    });
  });

  const dismissProps = (): ElementProps | undefined =>
    rootContext.floatingRootStore ? dismiss() : undefined;

  const state: NavigationMenuListState = {
    get open() {
      return rootContext.open;
    },
  };

  // `stopEventPropagation` won't stop the propagation if the end of the list is reached,
  // but we want to block it in this case.
  // When nested, skip this handler so arrow keys can reach the parent CompositeRoot.
  const defaultProps: HTMLProps = nested
    ? EMPTY_OBJECT
    : {
        onKeyDown(event: KeyboardEvent) {
          const orientation = untrack(() => rootContext.orientation);
          if (
            (orientation === 'horizontal' &&
              (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) ||
            (orientation === 'vertical' && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))
          ) {
            event.stopPropagation();
          }
        },
      };

  const props = [
    createLiveProps(() => (dismissProps()?.floating ?? EMPTY_OBJECT) as Record<string, any>),
    defaultProps,
    elementProps,
  ];

  // When nested, skip the CompositeRoot wrapper so that triggers can participate
  // in the parent Content's composite navigation context. The key propagation
  // guard is already omitted through `defaultProps` above.
  return (
    <NavigationMenuDismissContext value={dismissProps}>
      {nested
        ? untrack(() =>
            useRenderElement('ul', componentProps, {
              state,
              props,
            }),
          )
        : untrack(() => (
            <CompositeRoot
              render={componentProps.render}
              class={componentProps.class}
              style={componentProps.style}
              state={state}
              props={props}
              loopFocus={false}
              orientation={rootContext.orientation}
              tag="ul"
            />
          ))}
    </NavigationMenuDismissContext>
  );
}

export interface NavigationMenuListState {
  /**
   * If `true`, the popup is open.
   */
  open: boolean;
}

export interface NavigationMenuListProps extends BaseUIComponentProps<
  'ul',
  NavigationMenuListState
> {}

export namespace NavigationMenuList {
  export type State = NavigationMenuListState;
  export type Props = NavigationMenuListProps;
}
