// Port of packages/react/src/menu/popup/MenuPopup.tsx
//
// Solid:
// - The component runs once; props and store values are read lazily (getters, accessors).
// - `ref` stays in the element props (see PORTING.md). The popup element refs are cleared when the
//   popup unmounts (Solid never calls refs with `null`).
// - The props whose key set depends on `listElement` are a live props object.
// - Events are native.
import { createEffect, createMemo, omit, onCleanup, untrack, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { FloatingFocusManager } from '../../utils/popups/focus/FloatingFocusManager';
import { useHoverPopupInteraction } from '../../utils/popups/interactions/useHoverPopupInteraction';
import type { FloatingFocusManagerProps } from '../../utils/popups/focus/FloatingFocusManager';
import { useMenuRootContext } from '../root/MenuRootContext';
import type { MenuRoot } from '../root/MenuRoot';
import { useMenuPositionerContext } from '../positioner/MenuPositionerContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import type { Side, Align } from '../../internals/useAnchorPositioning';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { useToolbarRootContext } from '../../toolbar/root/ToolbarRootContext';
import { COMPOSITE_KEYS } from '../../internals/composite/composite';
import { getDisabledMountTransitionStyles } from '../../internals/getDisabledMountTransitionStyles';
import { useMenuSubmenuRootContext } from '../submenu-root/MenuSubmenuRootContext';
import { useRenderedId } from '../../internals/resolveRenderedId';
import { resolvePopupLabel } from '../../internals/resolvePopupLabel';
import { MenuFilterImplContext, useMenuFilterImpl } from '../filter-root/MenuFilterContext';
import type { MenuFilterParentHandoff } from '../filter-root/MenuFilterContext';
import { getMenuTreeEvents } from '../utils/menuTreeEvents';

interface MenuPopupPlainProps extends MenuPopup.Props {
  /** A filter root's own initial focus target; the plain default focuses the popup or its list. */
  initialFocus?: FloatingFocusManagerProps['initialFocus'] | undefined;
}

/**
 * @internal
 */
export function MenuPopupPlain(componentProps: MenuPopupPlainProps): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'finalFocus',
    'id',
    'initialFocus',
  );

  const { store, setRenderedPopupId, virtualFocus } = useMenuRootContext();
  const rootContext = useMenuRootContext();
  const inheritedSubmenuRootContext = useMenuSubmenuRootContext();
  const positionerContext = useMenuPositionerContext();
  const insideToolbar = useToolbarRootContext(true) != null;

  const open = store.useState('open');
  const transitionStatus = store.useState('transitionStatus');
  const popupProps = store.useState('popupProps');
  const mounted = store.useState('mounted');
  const instantType = store.useState('instantType');
  const activeTriggerElement = store.useState('activeTriggerElement');
  const parent = store.useState('parent');
  const lastOpenChangeReason = store.useState('lastOpenChangeReason');
  const rootId = store.useState('rootId');
  const floatingTreeRoot = store.useState('popupTree');
  const closeDelay = store.useState('closeDelay');
  const hoverEnabled = store.useState('hoverEnabled');
  const disabled = store.useState('disabled');
  const openMethod = store.useState('openMethod');
  const activeTriggerId = store.useState('activeTriggerId');
  const listElement = store.useState('listElement');

  const [id, registerIdRef] = useRenderedId(
    componentProps,
    () => rootContext.generatedPopupId,
    setRenderedPopupId,
  );

  // Solid: the trigger reads `aria-controls` off the stored popup element, which an id change alone
  // leaves in place (upstream re-renders the trigger with the tree), so subscribers are told to read
  // it again, as `MenuList` does. Mounting publishes the element itself.
  const renderedIdRef = { current: untrack(id) };
  createEffect(id, (nextId) => {
    if (renderedIdRef.current !== nextId) {
      renderedIdRef.current = nextId;
      store.notifyAll();
    }
  });

  const ariaLabelledBy = () =>
    resolvePopupLabel(componentProps as Parameters<typeof resolvePopupLabel>[0], activeTriggerElement(), activeTriggerId());

  // A dialog's menu can render under a submenu provider; only the actual submenu inherits it.
  const submenuRootContext = () =>
    parent().type === 'menu' ? inheritedSubmenuRootContext : undefined;
  const isContextMenu = () => parent().type === 'context-menu';

  const initialFocus = (): FloatingFocusManagerProps['initialFocus'] => {
    const initialFocusProp = componentProps.initialFocus;
    let value: FloatingFocusManagerProps['initialFocus'] =
      initialFocusProp ?? parent().type !== 'menu';
    const currentListElement = listElement();
    if (initialFocusProp === undefined && currentListElement && parent().type !== 'menu') {
      value = () => {
        // A keyboard or screen reader open highlights an item, which list navigation focuses.
        if (store.state.activeIndex !== null) {
          return false;
        }
        // The list holds the `menu` role, so a pointer open lands focus on it rather than on the
        // presentational popup.
        return currentListElement;
      };
    }
    return value;
  };

  useOpenChangeComplete({
    get open() {
      return open();
    },
    ref: store.context.popupRef,
    onComplete() {
      if (untrack(open)) {
        store.context.onOpenChangeComplete?.(true);
      }
    },
  });

  createEffect(floatingTreeRoot, (tree) => {
    function handleClose(event: {
      domEvent: Event | undefined;
      reason: MenuRoot.ChangeEventReason;
    }) {
      store.setOpen(false, createChangeEventDetails(event.reason, event.domEvent as any));
    }

    const menuEvents = getMenuTreeEvents(tree);
    menuEvents.on('treeClose', handleClose);

    return () => {
      menuEvents.off('treeClose', handleClose);
    };
  });

  useHoverPopupInteraction(store, {
    get enabled() {
      return (
        hoverEnabled() && !disabled() && !isContextMenu() && parent().type !== 'menubar'
      );
    },
    get closeDelay() {
      return closeDelay();
    },
  });

  const setPopupElement = store.useStateSetter('popupElement');

  // Only a menu under a filter root bundles the handoff to a filterable parent. Whether one is
  // above is fixed for a mounted popup, so the hook doesn't change between renders.
  const useParentHandoff = useContext(MenuFilterImplContext)?.useParentHandoff ?? useNoParentHandoff;
  const { parentVirtualFocusRef, handleFocus } = useParentHandoff(
    store as any,
    untrack(parent),
    open,
    virtualFocus,
  );

  const state: MenuPopupState = {
    get transitionStatus() {
      return transitionStatus();
    },
    get side() {
      return positionerContext.side;
    },
    get align() {
      return positionerContext.align;
    },
    get open() {
      return open();
    },
    get nested() {
      return parent().type === 'menu';
    },
    get instant() {
      return instantType();
    },
  };

  // Solid: clear the element refs when the popup unmounts.
  let popupElement: HTMLElement | null = null;
  onCleanup(() => {
    if (store.context.popupRef.current === popupElement) {
      store.context.popupRef.current = null;
    }
    if (store.state.popupElement === popupElement) {
      setPopupElement(null);
    }
  });

  const element = useRenderElement('div', componentProps, {
    state,
    ref: [
      (el: HTMLElement) => {
        popupElement = el;
        store.context.popupRef.current = el;
      },
      setPopupElement,
      registerIdRef,
    ],
    stateAttributesMapping: popupTransitionStateMapping,
    props: [
      createLiveProps(() => popupProps()),
      createLiveProps(
        (): HTMLProps => ({
          id: id(),
          // A rendered `Menu.List` carries the `menu` semantics instead.
          ...(listElement()
            ? { role: 'presentation' }
            : {
                role: 'menu',
                // `menu` is implicitly vertical, so only the non-default value needs to be
                // rendered.
                'aria-orientation':
                  rootContext.orientation === 'horizontal' ? 'horizontal' : undefined,
                'aria-labelledby': ariaLabelledBy(),
              }),
        }),
      ),
      {
        onKeyDown(event: KeyboardEvent) {
          submenuRootContext()?.onPopupKeyDown?.(event);
          // A portal `container` inside the toolbar puts the popup in its DOM, where the toolbar
          // can't tell the popup's keys apart from its own.
          if (insideToolbar && COMPOSITE_KEYS.has(event.key)) {
            event.stopPropagation();
          }
        },
        onFocusIn: handleFocus,
      },
      createLiveProps(() => getDisabledMountTransitionStyles(transitionStatus())),
      elementProps,
      {
        get 'data-rootownerid'() {
          return rootId();
        },
      },
    ],
  });

  // Solid: upstream's `FloatingFocusManager` returns focus with the props of the popup's last
  // render, as the popup unmounts without rendering again. Here props are live, and the unmount
  // clears `activeTriggerElement` in the same update (`resetOnUnmount`), so the value is kept from
  // while the popup was mounted. Otherwise a submenu closed with Escape doesn't return focus to its
  // trigger.
  const returnFocus = createMemo<boolean>(
    (previous) =>
      mounted()
        ? parent().type === undefined ||
          isContextMenu() ||
          activeTriggerElement() != null ||
          (parent().type === 'menubar' && lastOpenChangeReason() !== REASONS.outsidePress)
        : (previous ?? true),
  );

  // Internal defaults rather than consumer targets, so focus that already moved is respected.
  const dynamicReturnFocus = () =>
    submenuRootContext()?.getReturnElement ?? parentVirtualFocusRef;

  return (
    <FloatingFocusManager
      store={store}
      openInteractionType={openMethod()}
      modal={isContextMenu()}
      disabled={!mounted()}
      returnFocus={
        (componentProps.finalFocus ??
          dynamicReturnFocus() ??
          returnFocus()) as FloatingFocusManagerProps['returnFocus']
      }
      explicitReturnFocus={
        componentProps.finalFocus === undefined && dynamicReturnFocus() ? false : undefined
      }
      initialFocus={initialFocus()}
      restoreFocus
      getInsideElements={
        parent().type === undefined
          ? () => [store.context.beforeTriggerFocusGuardRef.current]
          : undefined
      }
      previousFocusableElement={activeTriggerElement() as HTMLElement | null}
      nextFocusableElement={
        parent().type === undefined ? store.context.triggerFocusTargetRef : undefined
      }
      beforeContentFocusGuardRef={store.context.beforeContentFocusGuardRef}
    >
      {element}
    </FloatingFocusManager>
  );
}

const NO_PARENT_HANDOFF: MenuFilterParentHandoff = {
  parentVirtualFocusRef: undefined,
  handleFocus: undefined,
};

function useNoParentHandoff() {
  return NO_PARENT_HANDOFF;
}

/**
 * A container for the menu items.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuPopup(props: MenuPopup.Props): JSX.Element {
  const Popup = useMenuFilterImpl()?.Popup ?? MenuPopupPlain;
  return <Popup {...props} />;
}

export interface MenuPopupProps extends BaseUIComponentProps<'div', MenuPopupState> {
  children?: JSX.Element;
  /**
   * @ignore
   */
  id?: string | undefined;
  /**
   * Determines the element to focus when the menu is closed.
   *
   * - `false`: Do not move focus.
   * - `true`: Move focus based on the default behavior (trigger or previously focused element).
   * - `RefObject`: Move focus to the ref element.
   * - `function`: Called with the interaction type (`mouse`, `touch`, `pen`, or `keyboard`).
   *   Return an element to focus, `true` to use the default behavior, or `false`/`undefined` to do nothing.
   */
  finalFocus?:
    | boolean
    | { current: HTMLElement | null }
    | ((closeType: InteractionType) => boolean | HTMLElement | null | void)
    | undefined;
}

export interface MenuPopupState {
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side;
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * Whether the menu is currently open.
   */
  open: boolean;
  /**
   * Whether the component is nested.
   */
  nested: boolean;
  /**
   * Whether transitions should be skipped.
   */
  instant: 'dismiss' | 'click' | 'group' | 'trigger-change' | undefined;
}

export namespace MenuPopup {
  export type Props = MenuPopupProps;
  export type State = MenuPopupState;
}
