// Port of packages/react/src/menu/root/MenuRoot.tsx
//
// Solid:
// - The component runs once. Props are read lazily; `parentFromContext` is decided at setup, as the
//   contexts it reads are static (upstream's memo over them never changes for a mounted Root).
// - `store.useState(key)` returns accessors. Layout and passive effects become two-phase
//   `createEffect`s whose compute reads the dependencies; `[]`-deps effects become `onSettled`.
// - The interaction hooks return live props objects; their bags are read through live views
//   (`liveBag`) so the merged trigger and popup props stay one object each.
// - `React.useImperativeHandle` becomes effects that assign the context menu's refs.
// - `getCommittedOpenState` reads a snapshot an effect takes after each flush, so a request the
//   Root hasn't rendered yet still compares against the committed state (upstream: the values of
//   the last render).
// - `PopupTreeContext` gets the tree the menu is in when the Root sets up: Solid context values
//   are static. Upstream re-provides it when a detached trigger moves the menu into another tree;
//   the menu's own parts read the tree from the store and follow it, only unrelated popups nested
//   in the menu keep the first tree.
import {
  createEffect,
  onCleanup,
  onSettled,
  untrack,
  useContext,
  type Accessor,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useTimeout } from '../../base-utils/useTimeout';
import { EMPTY_ARRAY, EMPTY_OBJECT } from '../../base-utils/empty';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { signal } from '../../base-utils/signal';
import { PopupTreeContext } from '../../utils/popups/tree/PopupTree';
import { useDismiss } from '../../utils/popups/interactions/useDismiss';
import { useListNavigation } from '../../utils/popups/interactions/useListNavigation';
import { usePopupTypeahead } from '../../utils/popups/interactions/usePopupTypeahead';
import { MenuDisabledContext, MenuRootContext, useMenuRootContext } from './MenuRootContext';
import { MenubarContext } from '../../menubar/MenubarContext';
import { TYPEAHEAD_RESET_MS } from '../../internals/constants';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { useOpenInteractionType } from '../../utils/popups/interactions/useOpenInteractionType';
import { createGenericEventDetails } from '../../internals/createBaseUIEventDetails';
import type {
  BaseUIChangeEventDetails,
  BaseUIHighlightEventDetails,
} from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { getHighlightReason } from '../../utils/getHighlightReason';
import type { ContextMenuRootContext } from '../../context-menu/root/ContextMenuRootContext';
import { useContextMenuRootContext } from '../../context-menu/root/ContextMenuRootContext';
import { mergeProps, mergePropsN } from '../../merge-props';
import { useAnimationsFinished } from '../../internals/useAnimationsFinished';
import { MenuStore } from '../store/MenuStore';
import type { MenuHandle } from '../store/MenuHandle';
import type { PayloadChildRenderFunction } from '../../utils/popups/popupRoot';
import { usePopupRootWithPopupId, renderPopupRootChildren } from '../../utils/popups/popupRoot';
import {
  FOCUSABLE_POPUP_PROPS,
  usePopupInteractionProps,
} from '../../utils/popups/popupStoreUtils';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { MenuFilterProviderContext } from '../filter-provider/MenuFilterProviderContext';
import type { ElementProps } from '../../utils/popups/types';
import type { HTMLProps } from '../../internals/types';
import { abortQuietly } from '../../internals/abortQuietly';

/**
 * Solid-only: a live view of one bag of an interaction hook's live props object, which has no keys
 * while the hook is disabled (upstream reads `hook.bag`, rebuilt on every render).
 */
function liveBag(props: ElementProps, key: keyof ElementProps): HTMLProps {
  return createLiveProps(() => (props[key] ?? EMPTY_OBJECT) as HTMLProps);
}

/**
 * @internal
 */
export function MenuRootInternal<Payload>(props: MenuRootInternalProps<Payload>): JSX.Element {
  const loopFocus = () => props.loopFocus ?? true;
  const orientation = () => props.orientation ?? 'vertical';
  const closeParentOnEsc = () => props.closeParentOnEsc ?? false;
  const highlightItemOnHover = () => props.highlightItemOnHover ?? true;
  const disabledProp = () => props.disabled ?? false;
  const allowEscape = () => props.allowEscape ?? true;
  const resetOnPointerLeave = () => props.resetOnPointerLeave ?? true;
  // Solid: internal props a filter root passes once.
  const { isSubmenu, virtualFocus, virtualFocusRef } = untrack(() => ({
    isSubmenu: props.isSubmenu ?? false,
    virtualFocus: props.virtualFocus ?? false,
    virtualFocusRef: props.virtualFocusRef,
  }));

  const contextMenuContext = useContextMenuRootContext(true);
  const parentMenuRootContext = useMenuRootContext(true);
  const menubarContext = useContext(MenubarContext);

  // Depend on the stable pieces rather than the parent context object, so a parent context
  // invalidation doesn't cascade into every descendant root's context.
  const enclosingMenuStore = parentMenuRootContext?.store;
  const parentVirtualFocus = parentMenuRootContext?.virtualFocus ?? false;

  const parentFromContext: MenuParent = (() => {
    if (isSubmenu && enclosingMenuStore) {
      return {
        type: 'menu',
        store: enclosingMenuStore,
      };
    }

    if (menubarContext) {
      return menubarContext.parent;
    }

    // Ensure this is not a Menu nested inside ContextMenu.Trigger.
    // ContextMenu parentContext is always undefined as ContextMenu.Root is instantiated with
    // <MenuRootContext.Provider value={undefined}>
    if (contextMenuContext && !enclosingMenuStore) {
      return {
        type: 'context-menu',
        context: contextMenuContext,
      };
    }

    return {
      type: undefined,
    };
  })();

  const rootId = useBaseUiId();
  // React 17 resolves generated ids in an effect, so they must be read live rather than captured
  // in a state initializer.
  const generatedPopupId = useBaseUiId();

  const [renderedPopupId, setRenderedPopupId] = signal<string | undefined>(undefined);

  // A registered `''` means the popup rendered with an explicitly empty id, so nothing may point
  // at the generated fallback.
  const defaultPopupId = () => (renderedPopupId() ?? generatedPopupId()) || undefined;

  const parentMenuStore = parentFromContext.type === 'menu' ? parentFromContext.store : undefined;
  // An initially open submenu should animate in only when the user watches it appear, i.e. when
  // its subtree mounts because the parent popup is playing its own enter transition. A parent
  // that was `defaultOpen` at page load never passes through `'starting'`, and under a
  // `keepMounted` parent these initializers run at page load while the parent's status is still
  // `undefined` — in both cases the submenu is page-load content that must not animate. Gated on
  // being open at mount so a closed submenu doesn't seed `instantType` it would never clear. Read
  // during the first render only — consumed exclusively by first-render initializers below
  // (`useState` and the store's initial state).
  const animateInitialOpen = untrack(
    () =>
      (props.open ?? props.defaultOpen ?? false) &&
      parentMenuStore?.state.transitionStatus === 'starting',
  );

  // Mirror an instantly-opened parent (e.g. keyboard click) so `[data-instant]` styling
  // suppresses the enter transition on both popups or neither. Captured once —
  // `animateInitialOpen` is only meaningful during the first render.
  const seededInstantType = untrack(() =>
    animateInitialOpen ? parentMenuStore?.state.instantType : undefined,
  );

  const { store, open, payload, transitionStatus } = usePopupRootWithPopupId(
    props,
    (initialState, initialPopupId) => {
      const menuStore = new MenuStore<Payload>(
        {
          ...initialState,
          parent: parentFromContext,
          disabled: disabledProp(),
          highlightItemOnHover: highlightItemOnHover(),
          modal: parentFromContext.type === undefined ? props.modal : undefined,
          rootId: rootId(),
          instantType: seededInstantType,
        },
        initialPopupId,
      );
      // A stable ref object, so descendants can read it during render from the first commit.
      menuStore.context.virtualFocusRef = virtualFocusRef;
      return menuStore;
    },
    defaultPopupId,
    { animateInitialOpen, ownsTreeNode: true },
  );

  const floatingTreeRoot = store.useState('popupTree');

  const activeTriggerElement = store.useState('activeTriggerElement');
  const positionerElement = store.useState('positionerElement');
  const hoverEnabled = store.useState('hoverEnabled');
  const disabled = store.useState('disabled');
  const parent = store.useState('parent');
  const activeIndex = store.useState('activeIndex');
  const keyboardOpen = store.useState('keyboardOpen');

  const allowOutsidePressDismissalRef = {
    current: untrack(parent).type !== 'context-menu',
  };
  const allowOutsidePressDismissalTimeout = useTimeout();

  if (process.env.NODE_ENV !== 'production') {
    // Solid: checked once, at setup.
    if (untrack(parent).type !== undefined && untrack(() => props.modal) !== undefined) {
      console.warn(
        'Base UI: The `modal` prop is not supported on nested menus. It will be ignored.',
      );
    }
  }

  const { openMethod, triggerProps: interactionTypeProps } = useOpenInteractionType(open);

  store.useSyncedValues({
    get disabled() {
      return disabledProp();
    },
    get highlightItemOnHover() {
      return highlightItemOnHover();
    },
    get modal() {
      return parent().type === undefined ? props.modal : undefined;
    },
    get openMethod() {
      return openMethod();
    },
    get rootId() {
      return rootId();
    },
  });

  const popupNodeId = store.useState('popupNodeId');

  createEffect(popupNodeId, (nodeId) => {
    if (!nodeId) {
      return undefined;
    }

    return store.registerTreeNode(nodeId);
  });

  // An inherited `instantType` is only for the initial reveal. A later controlled `open` flip
  // bypasses `setOpen`, so nothing would reset it and `[data-instant]` would wrongly suppress
  // every subsequent transition. Clear it once the enter phase settles, unless an interactive
  // open change already replaced it.
  // Solid: `seededInstantType` is fixed at setup, so a Root without one (most) skips the effect.
  const runOnceAnimationsFinish =
    seededInstantType === undefined ? undefined : useAnimationsFinished(store.context.popupRef);
  if (runOnceAnimationsFinish) {
    createEffect(
      () => [open(), transitionStatus()] as const,
      ([isOpen, status]) => {
        const clearSeededInstantType = () => {
          if (store.state.instantType === seededInstantType) {
            store.set('instantType', undefined);
          }
        };

        // A controlled close can interrupt the initial enter before the animations-finished
        // cleanup below fires (its abort cancels the pending callback, and a closed popup schedules
        // no new one). Nothing is left to protect once closing starts — the exit's suppression was
        // already decided at its trigger commit — so clear now or the next reopen renders a stale
        // `[data-instant]`.
        if (!isOpen) {
          clearSeededInstantType();
          return undefined;
        }

        if (status !== undefined) {
          return undefined;
        }

        // With no popup element (e.g. its subtree is suspended or waiting on data), there is no
        // enter transition to protect, and `useAnimationsFinished` would return without invoking
        // the callback — a ref assignment alone would never rerun this effect, leaving the seed
        // stuck. Clear immediately: a popup that appears after the reveal settles is
        // page-load-like content.
        if (store.context.popupRef.current == null) {
          clearSeededInstantType();
          return undefined;
        }

        const abortController = new AbortController();
        runOnceAnimationsFinish!(clearSeededInstantType, abortController.signal);

        return () => {
          abortQuietly(abortController);
        };
      },
    );
  }

  // Solid: both contexts are fixed at setup, so only a context menu root registers this.
  if (contextMenuContext && !parentMenuRootContext) {
    onSettled(() => {
      // This is a context menu root.
      // It doesn't support detached triggers yet, so we have to sync the parent context manually.
      store.set('parent', {
        type: 'context-menu',
        context: contextMenuContext,
      });
    });
  }

  createEffect(
    () => [open(), parent().type] as const,
    ([isOpen, parentType]) => {
      if (!isOpen) {
        store.context.lastOpenChangeEvent = undefined;
      }

      if (parentType !== 'context-menu') {
        return;
      }

      if (!isOpen) {
        allowOutsidePressDismissalTimeout.clear();
        allowOutsidePressDismissalRef.current = false;
        return;
      }

      // With `mousedown` outside press events and long press touch input, there
      // needs to be a grace period after opening to ensure the dismissal event
      // doesn't fire immediately after open.
      allowOutsidePressDismissalTimeout.start(500, () => {
        allowOutsidePressDismissalRef.current = true;
      });
    },
  );

  onCleanup(store.context.allowTouchToCloseTimeout.disposeEffect());

  // Solid: `MenuStore.setState` keeps hover enabled while closed, so this only applies to a close
  // through the `open` prop. It tracks `open` alone and reads `hoverEnabled` when it runs, so it
  // doesn't re-run on its own write (EFFECT_WRITES_OWN_SOURCE).
  createEffect(open, (isOpen) => {
    if (!isOpen && !store.state.hoverEnabled) {
      store.set('hoverEnabled', true);
    }
  });

  onSettled(() => store.subscribeToParentMenu());

  const lastOpenChangeReason = store.useState('lastOpenChangeReason');
  // Repeated open requests are compared against what this Root last committed.
  // Solid: a snapshot taken after each flush (see the file header).
  let committedOpenState: MenuCommittedOpenStateSnapshot = untrack(() => ({
    open: open(),
    activeTriggerElement: activeTriggerElement(),
    openChangeReason: lastOpenChangeReason(),
  }));
  createEffect(
    () => ({
      open: open(),
      activeTriggerElement: activeTriggerElement(),
      openChangeReason: lastOpenChangeReason(),
    }),
    (snapshot) => {
      committedOpenState = snapshot;
    },
  );
  const getCommittedOpenState = () => committedOpenState;

  // Open changes are run only while this Root is mounted. A request made before it mounts, such as
  // `handle.open()` from a child's first layout effect, or after it unmounts, is dropped.
  // Solid: an effect, not `onSettled`, so it runs in the same phase as `PopupHandleAttachment`'s
  // `attachStore` effect. Solid settles shallower owners first, so with `onSettled` a later
  // sibling's `onSettled` would run before this nested Root registers (upstream: the sibling's
  // layout effect runs after the Root's).
  createEffect(
    () => store,
    (currentStore) => {
      currentStore.context.getCommittedOpenState = getCommittedOpenState;
      return () => {
        currentStore.context.getCommittedOpenState = undefined;
      };
    },
  );

  const ctx = () => {
    const currentParent = parent();
    return currentParent.type === 'context-menu' ? currentParent.context : undefined;
  };

  // Solid: the parent is a context menu only under a `ContextMenu.Root` (see the `onSettled` above),
  // a context fixed at setup, so other Roots skip both effects.
  // React.useImperativeHandle(ctx?.positionerRef, () => positionerElement)
  if (contextMenuContext) {
    createEffect(
      () => [ctx()?.positionerRef, positionerElement()] as const,
      ([positionerRef, element]) => {
        if (!positionerRef) {
          return undefined;
        }
        positionerRef.current = element;
        return () => {
          positionerRef.current = null;
        };
      },
    );

    // React.useImperativeHandle(ctx?.actionsRef, () => ({ setOpen: store.setOpen }))
    createEffect(
      () => ctx()?.actionsRef,
      (actionsRef) => {
        if (!actionsRef) {
          return undefined;
        }
        actionsRef.current = { setOpen: store.setOpen };
        return () => {
          actionsRef.current = null;
        };
      },
    );
  }

  const dismiss = useDismiss(store, {
    get enabled() {
      return !disabled();
    },
    get bubbles() {
      return { escapeKey: closeParentOnEsc() && parent().type === 'menu' };
    },
    outsidePress() {
      if (
        store.state.parent.type !== 'context-menu' ||
        store.context.lastOpenChangeEvent?.type === 'contextmenu'
      ) {
        return true;
      }

      return allowOutsidePressDismissalRef.current;
    },
  });

  const direction = useDirection();

  const hasParentList = () =>
    parent().type === 'menubar' || (!virtualFocus && parent().type === 'menu');

  const listNavigation = useListNavigation(store, {
    get enabled() {
      return !disabled();
    },
    listRef: store.context.itemDomElements,
    get activeIndex() {
      return activeIndex();
    },
    virtual: virtualFocus,
    get nested() {
      return hasParentList();
    },
    get parentOrientation() {
      const currentParent = parent();
      return currentParent.type === 'menubar' ? currentParent.context.orientation : undefined;
    },
    get loopFocus() {
      return loopFocus();
    },
    // Filtered menus keep DOM focus on the input, while keyboard and virtual opens initially
    // highlight an item as ordinary menus do. The input stays in the arrow-key loop unless the
    // filter highlights automatically.
    get focusItemOnOpen() {
      return virtualFocus ? keyboardOpen() : undefined;
    },
    get allowEscape() {
      return virtualFocus && loopFocus() && allowEscape();
    },
    get orientation() {
      return orientation();
    },
    // A virtual-focus list can navigate on either axis, but its trigger always opens on the
    // vertical one.
    get triggerOrientation() {
      return virtualFocus ? 'vertical' : orientation();
    },
    get rtl() {
      return direction() === 'rtl';
    },
    disabledIndices: EMPTY_ARRAY,
    onNavigate(nextActiveIndex, event) {
      store.setActiveIndex(nextActiveIndex, getHighlightReason(event), event);
    },
    // A virtual-focus submenu's keyboard opening is orchestrated by its navigation wrapper based
    // on both menus' orientations; the generic arrow-key opening would also react to the parent's
    // forwarded cross-axis keys while closed.
    get openOnArrowKeyDown() {
      return parent().type !== 'context-menu' && !(virtualFocus && isSubmenu);
    },
    // A root context menu's focus manager is modal, so its guard swallows Tab when no item is
    // tabbable. Close it here instead, as a regular menu closes when Tab moves focus out.
    get closeOnTab() {
      return parent().type === 'context-menu';
    },
    nestedReturnFocusRef: parentMenuStore?.context.virtualFocusRef,
    get focusItemOnHover() {
      return highlightItemOnHover();
    },
    get resetOnPointerLeave() {
      return resetOnPointerLeave();
    },
  });

  const onTyping = (nextTyping: boolean) => {
    store.context.typingRef.current = nextTyping;
  };

  const typeahead = usePopupTypeahead(store, {
    // Under virtual focus the input owns typing, so typeahead would race the filter query.
    get enabled() {
      return !disabled() && !virtualFocus;
    },
    listRef: store.context.itemLabels,
    elementsRef: store.context.itemDomElements,
    get activeIndex() {
      return activeIndex();
    },
    resetMs: TYPEAHEAD_RESET_MS,
    onMatch: (index, event) => {
      if (untrack(open) && index !== store.state.activeIndex) {
        store.setActiveIndex(index, REASONS.keyboard, event);
      }
    },
    onTyping,
  });

  const lastHighlightIndexRef = { current: -1 };

  // Runs when `activeIndex` commits and again when the item registry settles, since an index
  // can come to point at a different element while its value stays the same.
  const syncHighlightedItem = () =>
    untrack(() => {
      const index = store.state.activeIndex;
      const item =
        index === null ? undefined : (store.context.itemDomElements.current[index] ?? undefined);
      // An item removed in this commit stays registered until the list flushes, which calls back
      // here with the settled registry.
      if (item?.isConnected === false) {
        return;
      }

      const itemIndex = item === undefined ? -1 : index!;
      if (lastHighlightIndexRef.current === itemIndex && store.context.reportedItem === item) {
        return;
      }

      lastHighlightIndexRef.current = itemIndex;
      store.context.reportedItem = item;
      // Only virtual focus renders from the highlighted element. Publishing it in every menu would
      // notify each item's subscription on every highlight change.
      if (virtualFocus) {
        store.set('highlightedItem', item);
      }
      // The tag left by the write that produced this committed value.
      const { highlightReason, highlightEvent } = store.context;
      store.context.highlightReason = REASONS.none;
      store.context.highlightEvent = undefined;
      const onItemHighlighted = props.onItemHighlighted;
      if (!onItemHighlighted) {
        return;
      }
      onItemHighlighted(
        item,
        createGenericEventDetails(highlightReason, highlightEvent as any, {
          label:
            item === undefined
              ? undefined
              : (store.context.itemLabels.current[itemIndex] ?? undefined),
        }),
      );
    });

  createEffect(activeIndex, () => {
    syncHighlightedItem();
  });

  // Under virtual focus an element inside the popup holds real focus, so it takes the
  // navigation's reference props (`aria-activedescendant` and the key handling) and the trigger
  // keeps only the props that open the menu.
  const openTriggerProps: HTMLProps = createLiveProps(() => {
    if (!virtualFocus) {
      return (listNavigation.reference ?? EMPTY_OBJECT) as HTMLProps;
    }
    if (!listNavigation.trigger) {
      return EMPTY_OBJECT as HTMLProps;
    }
    // Focusing the trigger while the menu is open must not seed the virtual highlight. This can
    // happen before a pointer press closes the menu in Safari.
    const { onFocus, ...rest } = listNavigation.trigger as HTMLProps;
    return rest;
  });

  store.useSyncedValue('inputProps', () =>
    virtualFocus ? ((listNavigation.reference ?? EMPTY_OBJECT) as HTMLProps) : EMPTY_OBJECT,
  );

  // Solid: `mergePropsN`, as the port's `mergeProps` takes at most five arguments.
  const activeTriggerProps = mergePropsN<HTMLProps>([
    liveBag(typeahead, 'reference'),
    openTriggerProps,
    liveBag(dismiss, 'reference'),
    {
      onMouseMove() {
        store.set('allowMouseEnter', true);
      },
    },
    interactionTypeProps,
    // Upstream assigns these after merging.
    {
      'aria-haspopup': 'menu',
      get 'aria-expanded'() {
        return open();
      },
    },
  ]);

  const inactiveTriggerProps = mergeProps<HTMLProps>(
    liveBag(listNavigation, 'trigger'),
    liveBag(dismiss, 'trigger'),
    interactionTypeProps,
    // Upstream assigns these after merging.
    {
      'aria-haspopup': 'menu',
      'aria-expanded': false,
    },
  );

  // The initial render has no store subscribers yet. Seed these props before triggers render so
  // the synchronization effect below doesn't make every trigger render twice in the first commit.
  store.update({ inactiveTriggerProps });

  const popupProps = mergeProps<HTMLProps>(
    FOCUSABLE_POPUP_PROPS,
    {
      onMouseMove() {
        store.set('allowMouseEnter', true);
        if (store.state.parent.type === 'menu') {
          store.set('hoverEnabled', false);
        }
      },
      onClick() {
        if (store.select('hoverEnabled')) {
          store.set('hoverEnabled', false);
        }
      },
      onKeyDown(event: KeyboardEvent) {
        // The Menubar's CompositeRoot ignores keys from its portaled menus, so forward them
        // explicitly to move between the Menubar's menus.
        // Solid: `cancelBubble` reports a `stopPropagation()` call on the native event (upstream:
        // `event.isPropagationStopped()`).
        const relay = store.select('keyboardEventRelay');
        if (relay && !event.cancelBubble) {
          relay(event);
        }
      },
    },
    liveBag(typeahead, 'floating'),
    liveBag(listNavigation, 'floating'),
    liveBag(dismiss, 'floating'),
  );

  const itemProps = liveBag(listNavigation, 'item');

  usePopupInteractionProps(store, {
    activeTriggerProps,
    inactiveTriggerProps,
    popupProps,
    itemProps,
  });

  const context: MenuRootContext<Payload> = {
    store,
    parent: parentFromContext,
    get orientation() {
      return orientation();
    },
    get loopFocus() {
      return loopFocus();
    },
    get allowEscape() {
      return allowEscape();
    },
    get generatedPopupId() {
      return generatedPopupId();
    },
    setRenderedPopupId,
    virtualFocus,
    parentVirtualFocus,
    syncHighlightedItem,
  };

  const content = () => (
    <MenuRootContext value={context as MenuRootContext}>
      <MenuDisabledContext value={disabledProp}>
        {renderPopupRootChildren({
          store,
          get handle() {
            return props.handle;
          },
          get children() {
            return props.children as JSX.Element | PayloadChildRenderFunction<Payload>;
          },
          payload: payload as Accessor<Payload | undefined>,
        })}
      </MenuDisabledContext>
    </MenuRootContext>
  );

  if (parentFromContext.type === undefined || parentFromContext.type === 'context-menu') {
    return <PopupTreeContext value={untrack(floatingTreeRoot)}>{content()}</PopupTreeContext>;
  }

  return content();
}

/**
 * Solid-only: the snapshot `getCommittedOpenState` returns.
 */
type MenuCommittedOpenStateSnapshot = {
  open: boolean;
  activeTriggerElement: Element | null;
  openChangeReason: MenuRoot.ChangeEventReason | null;
};

/**
 * Groups all parts of the menu.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuRoot<Payload>(props: MenuRoot.Props<Payload>): JSX.Element {
  const filterProvider = useContext(MenuFilterProviderContext);

  if (filterProvider === null) {
    return <MenuRootInternal {...props} />;
  }

  const FilterRoot = filterProvider.Root;

  return (
    // The root consumes its provider so a plain submenu inside doesn't inherit it.
    <MenuFilterProviderContext value={null}>
      <FilterRoot {...filterProvider.options} {...props} />
    </MenuFilterProviderContext>
  );
}

export interface MenuRootState {}

interface MenuRootInternalProps<Payload> extends MenuRoot.Props<Payload> {
  /**
   * Marks this root as a submenu of the enclosing menu.
   */
  isSubmenu?: boolean | undefined;
  /**
   * Keeps real focus on an element inside the popup and navigates the list with
   * `aria-activedescendant`.
   */
  virtualFocus?: boolean | undefined;
  /**
   * The element that retains real focus while virtual list navigation is active.
   */
  virtualFocusRef?: { current: HTMLElement | null } | undefined;
  /**
   * Whether virtual focus can leave the list during arrow navigation.
   */
  allowEscape?: boolean | undefined;
  /**
   * Whether pointer leave should clear the active item.
   */
  resetOnPointerLeave?: boolean | undefined;
}

export interface MenuRootProps<Payload = unknown> {
  /**
   * Whether the menu is initially open.
   *
   * To render a controlled menu, use the `open` prop instead.
   * @default false
   */
  defaultOpen?: boolean | undefined;
  /**
   * Whether to loop keyboard focus back to the first item
   * when the end of the list is reached while using the arrow keys.
   * @default true
   */
  loopFocus?: boolean | undefined;
  /**
   * Whether moving the pointer over items should highlight them.
   * Disabling this prop allows CSS `:hover` to be differentiated from the `:focus` (`data-highlighted`) state.
   * @default true
   */
  highlightItemOnHover?: boolean | undefined;
  /**
   * Determines if the menu enters a modal state when open.
   * - `true`: user interaction is limited to the menu: document page scroll is locked and pointer interactions on outside elements are disabled.
   * - `false`: user interaction with the rest of the document is allowed.
   *
   * On touch devices, a `true` modal blocks outside taps but leaves the page scrollable unless the popup spans nearly the full viewport width, matching native iOS behavior.
   *
   * Nested menus ignore this prop, and menus opened by hover are never modal.
   * @default true
   */
  modal?: boolean | undefined;
  /**
   * Event handler called when the menu is opened or closed.
   */
  onOpenChange?: ((open: boolean, eventDetails: MenuRoot.ChangeEventDetails) => void) | undefined;
  /**
   * Event handler called after any animations complete when the menu is opened or closed.
   */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  /**
   * Callback fired when an item is highlighted or unhighlighted.
   * Receives the highlighted item element (or `undefined` if no item is highlighted) and details
   * containing the reason for the change, the event, and the item's text label.
   * The `reason` can be:
   * - `'keyboard'`: the highlight changed due to keyboard navigation.
   * - `'pointer'`: the highlight changed due to pointer hovering. The event may be a `MouseEvent`
   *   rather than a `PointerEvent`.
   * - `'none'`: the highlight changed for another reason, such as automatic highlighting while
   *   filtering, the item list changing, or the popup opening or closing.
   */
  onItemHighlighted?:
    | ((
        highlightedItem: HTMLElement | undefined,
        eventDetails: MenuRoot.HighlightEventDetails,
      ) => void)
    | undefined;
  /**
   * Whether the menu is currently open.
   */
  open?: boolean | undefined;
  /**
   * The visual orientation of the menu.
   * Controls whether roving focus uses up/down or left/right arrow keys.
   * @default 'vertical'
   */
  orientation?: MenuRoot.Orientation | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * When in a submenu, determines whether pressing the Escape key
   * closes the entire menu, or only the current child menu.
   * @default false
   */
  closeParentOnEsc?: boolean | undefined;
  /**
   * A ref to imperative actions.
   * - `unmount`: Ends the closing phase of the menu after an externally controlled closing animation finishes.
   *   Call `preventUnmountOnClose()` in `onOpenChange` first, otherwise the menu completes closing on its own.
   *   Whether it leaves the DOM is decided by `keepMounted` on the portal.
   * - `close`: Closes the menu imperatively when called.
   */
  actionsRef?: { current: MenuRoot.Actions | null } | undefined;
  /**
   * ID of the trigger that the menu is associated with.
   * This is useful in conjunction with the `open` prop to create a controlled menu.
   * There's no need to specify this prop when the menu is uncontrolled (that is, when the `open` prop is not set).
   */
  triggerId?: string | null | undefined;
  /**
   * ID of the trigger that the menu is associated with.
   * This is useful in conjunction with the `defaultOpen` prop to create an initially open menu.
   */
  defaultTriggerId?: string | null | undefined;
  /**
   * A handle to associate the menu with a trigger.
   * If specified, allows external triggers to control the menu's open state.
   */
  handle?: MenuHandle<Payload> | undefined;
  /**
   * The content of the menu.
   * This can be a regular Solid node or a render function that receives the `payload` of the active trigger.
   */
  children?: JSX.Element | PayloadChildRenderFunction<Payload>;
}

export interface MenuRootActions {
  unmount: () => void;
  close: () => void;
}

export type MenuRootChangeEventReason =
  | typeof REASONS.triggerHover
  | typeof REASONS.triggerFocus
  | typeof REASONS.triggerPress
  | typeof REASONS.outsidePress
  | typeof REASONS.focusOut
  | typeof REASONS.listNavigation
  | typeof REASONS.escapeKey
  | typeof REASONS.itemPress
  | typeof REASONS.closePress
  | typeof REASONS.siblingOpen
  | typeof REASONS.cancelOpen
  | typeof REASONS.imperativeAction
  | typeof REASONS.none;

export type MenuRootChangeEventDetails = BaseUIChangeEventDetails<MenuRoot.ChangeEventReason> & {
  /** Prevents the popup from unmounting until the `unmount` action is called. */
  preventUnmountOnClose: () => void;
};

export type MenuRootHighlightEventReason =
  typeof REASONS.keyboard | typeof REASONS.pointer | typeof REASONS.none;

export type MenuRootHighlightEventDetails = BaseUIHighlightEventDetails<
  MenuRoot.HighlightEventReason,
  {
    /**
     * The highlighted item's `label` prop, or its text content when the prop is not set.
     */
    label: string | undefined;
  }
>;

export type MenuRootOrientation = 'horizontal' | 'vertical';

export type MenuParent =
  | {
      type: 'menu';
      store: MenuStore<unknown>;
    }
  | {
      type: 'menubar';
      context: MenubarContext;
    }
  | {
      type: 'context-menu';
      context: ContextMenuRootContext;
    }
  // No longer produced. Kept because `MenuParent` is part of the exported types.
  | {
      type: 'nested-context-menu';
      context: ContextMenuRootContext;
      menuContext: MenuRootContext;
    }
  | {
      type: undefined;
    };

export namespace MenuRoot {
  export type State = MenuRootState;
  export type Props<Payload = unknown> = MenuRootProps<Payload>;
  export type Actions = MenuRootActions;
  export type ChangeEventReason = MenuRootChangeEventReason;
  export type ChangeEventDetails = MenuRootChangeEventDetails;
  export type HighlightEventReason = MenuRootHighlightEventReason;
  export type HighlightEventDetails = MenuRootHighlightEventDetails;
  export type Orientation = MenuRootOrientation;
}
