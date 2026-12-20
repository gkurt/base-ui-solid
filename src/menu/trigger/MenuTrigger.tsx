// Port of packages/react/src/menu/trigger/MenuTrigger.tsx
//
// Solid:
// - The component runs once. Props are read lazily; the store a detached trigger reads can change
//   (its handle's fallback store until a Root attaches), so `store` is an accessor and the reads
//   that upstream redoes on every render read it.
// - `ref` stays in the element props (see PORTING.md), so `forwardedRef` is not listed in the refs.
// - The focus guards are inserted next to the trigger while it opened the menu (see below), and
//   publish their elements through ref callbacks, cleared when they unmount.
// - Events are native: `event.nativeEvent` is the event itself.
// - Solid-only: outside a Menubar and with no `render` prop the `<button>` is rendered with its
//   attributes bound directly (see `renderDirect`).
import {
  children,
  createEffect,
  createRoot,
  createSignal,
  getOwner,
  isStatic,
  omit,
  onCleanup,
  runWithOwner,
  untrack,
  useContext,
  type Accessor,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useTimeout } from '../../base-utils/useTimeout';
import { ownerDocument } from '../../base-utils/owner';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { makeEventPreventable, mergePropsN } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { safePolygon } from '../../utils/popups/interactions/safePolygon';
import { useClick } from '../../utils/popups/interactions/useClick';
import { usePopupTree, usePopupParentNodeId } from '../../utils/popups/tree/PopupTree';
import { useHoverTriggerInteraction } from '../../utils/popups/interactions/useHoverTriggerInteraction';
import { MenuDisabledContext, useMenuRootContext } from '../root/MenuRootContext';
import { pressableTriggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NativeButtonProps,
} from '../../internals/types';
import { useButton } from '../../internals/use-button/useButton';
import { isMouseWithinBounds } from '../../utils/getPseudoElementBounds';
import { useCompositeRootContext } from '../../internals/composite/root/CompositeRootContext';
import { findRootOwnerId } from '../utils/findRootOwnerId';
import { usePopupHandleStore } from '../../utils/popups/usePopupHandleStore';
import { useTriggerDataForwarding } from '../../utils/popups/popupStoreUtils';
import { useTriggerFocusGuards } from '../../utils/popups/useTriggerFocusGuards';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { REASONS } from '../../internals/reasons';
import type { MenuHandle } from '../store/MenuHandle';
import type { MenuHandleStore, State as MenuStoreState } from '../store/MenuStore';
import type { PopupTriggerDataStore } from '../../utils/popups/store';
import { MenubarContext } from '../../menubar/MenubarContext';
import type { MenuParent } from '../root/MenuRoot';
import { PATIENT_CLICK_THRESHOLD } from '../../internals/constants';
import { FocusGuard } from '../../utils/popups/focus/FocusGuard';
import { getMenuTreeEvents } from '../utils/menuTreeEvents';
import { createMenuStoreView } from '../utils/createMenuStoreView';
import { useSelection } from '../../base-utils/store/useStore';

const NO_PARENT: MenuParent = { type: undefined };

/**
 * A button that opens the menu.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuTrigger<Payload>(componentProps: MenuTrigger.Props<Payload>): JSX.Element {
  const disabledProp = () => componentProps.disabled ?? false;
  const nativeButton = () => componentProps.nativeButton ?? true;
  const delay = () => componentProps.delay ?? 100;
  const closeDelay = () => componentProps.closeDelay ?? 0;

  const rootContext = useMenuRootContext(true);
  const handleStore = usePopupHandleStore(() => componentProps.handle);
  if (!untrack(handleStore) && !rootContext?.store) {
    throw new Error(
      '<Menu.Trigger> must be either used within a <Menu.Root> component or provided with a handle.',
    );
  }
  const store: Accessor<MenuHandleStore<Payload>> = () =>
    (handleStore() ?? rootContext!.store) as MenuHandleStore<Payload>;
  // WORKAROUND(shared bug): `useClick` and `useTriggerFocusGuards` take a plain store and
  // `useClick` keeps `store.context` from setup, so they would stay on a detached trigger's
  // fallback store once its Root attaches. They get a view that forwards to the current store.
  const storeView = createMenuStoreView(store);

  const thisTriggerId = useBaseUiId(() => componentProps.id as string | undefined);

  const isTriggerActive = useSelection(
    () => store().select('isTriggerActive', thisTriggerId()) as boolean,
  );
  const isOpenedByThisTrigger = useSelection(
    () => store().select('isOpenedByTrigger', thisTriggerId()) as boolean,
  );
  const controlsId = useSelection(() => store().select('triggerControlsId', thisTriggerId()));

  const triggerElementRef: { current: HTMLElement | null } = { current: null };

  const menubar = useContext(MenubarContext);
  const parent = menubar?.parent ?? NO_PARENT;
  const isInMenubar = parent.type === 'menubar';
  const compositeRootContext = useCompositeRootContext(true);
  const tree = usePopupTree();
  const parentNodeId = usePopupParentNodeId();

  const { registerTrigger, isMountedByThisTrigger } = useTriggerDataForwarding(
    thisTriggerId,
    triggerElementRef,
    store as Accessor<PopupTriggerDataStore<MenuStoreState<Payload>>>,
    {
      get payload() {
        return componentProps.payload;
      },
      get closeDelay() {
        return closeDelay();
      },
      parent,
      triggerTree: tree,
      triggerParentNodeId: parentNodeId,
      // Only a Menubar navigates between menus with keys pressed inside them.
      keyboardEventRelay: isInMenubar ? compositeRootContext?.relayKeyboardEvent : undefined,
    },
  );

  const storeDisabled = () => store().select('disabled');
  const contextDisabled = useContext(MenuDisabledContext);
  // A detached trigger outside its own root can only read the store.
  const rootDisabled = () =>
    rootContext?.store === store() ? contextDisabled() : storeDisabled();

  const disabled = () =>
    disabledProp() || rootDisabled() || (isInMenubar && parent.context.disabled);

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return nativeButton();
    },
  });

  createEffect(
    () => [store(), isOpenedByThisTrigger()] as const,
    ([currentStore, isOpened]) => {
      if (!isOpened && parent.type === undefined) {
        currentStore.context.allowMouseUpTriggerRef.current = false;
      }
    },
  );

  const allowMouseUpTriggerTimeout = useTimeout();

  const handleDocumentMouseUp = (mouseEvent: MouseEvent) => {
    if (!triggerElementRef.current) {
      return;
    }

    const currentStore = store();

    allowMouseUpTriggerTimeout.clear();
    currentStore.context.allowMouseUpTriggerRef.current = false;

    const mouseUpTarget = getTarget(mouseEvent) as Element | null;

    if (
      contains(triggerElementRef.current, mouseUpTarget) ||
      contains(currentStore.select('positionerElement'), mouseUpTarget) ||
      mouseUpTarget === triggerElementRef.current
    ) {
      return;
    }

    if (mouseUpTarget != null && findRootOwnerId(mouseUpTarget) === currentStore.select('rootId')) {
      return;
    }

    if (isMouseWithinBounds(mouseEvent, triggerElementRef.current)) {
      return;
    }

    getMenuTreeEvents(currentStore.select('popupTree')).emit('treeClose', {
      domEvent: mouseEvent,
      reason: REASONS.cancelOpen,
    });
  };

  createEffect(
    () => [isOpenedByThisTrigger(), store()] as const,
    ([isOpened, currentStore]) => {
      const doc = ownerDocument(triggerElementRef.current);

      if (isOpened && currentStore.select('lastOpenChangeReason') === REASONS.triggerHover) {
        doc.addEventListener('mouseup', handleDocumentMouseUp, { once: true });

        return () => {
          doc.removeEventListener('mouseup', handleDocumentMouseUp);
        };
      }

      return undefined;
    },
  );

  const parentMenubarHasSubmenuOpen = () => isInMenubar && parent.context.hasSubmenuOpen;
  const openOnHover = () => componentProps.openOnHover ?? parentMenubarHasSubmenuOpen();

  const hoverProps = useHoverTriggerInteraction(store as Accessor<any>, {
    get enabled() {
      return (
        openOnHover() &&
        !disabled() &&
        (!isInMenubar || (parentMenubarHasSubmenuOpen() && !isMountedByThisTrigger()))
      );
    },
    handleClose: safePolygon({ blockPointerEvents: !isInMenubar }),
    mouseOnly: true,
    move: false,
    get restMs() {
      return parent.type === undefined ? delay() : undefined;
    },
    get delay() {
      return { close: closeDelay() };
    },
    triggerElementRef,
    get isActiveTrigger() {
      return isTriggerActive();
    },
  });

  // Whether to ignore clicks to open the menu.
  // `lastOpenChangeReason` doesn't need to be reactive here, as we need to run this
  // only when `isOpenedByThisTrigger` changes.
  const stickIfOpen = useStickIfOpen(isOpenedByThisTrigger, () =>
    untrack(() => store().select('lastOpenChangeReason')),
  );

  const click = useClick(storeView, {
    get enabled() {
      return !disabled();
    },
    get event() {
      return isOpenedByThisTrigger() && isInMenubar ? 'click' : 'mousedown';
    },
    toggle: true,
    ignoreMouse: false,
    get stickIfOpen() {
      return parent.type === undefined ? stickIfOpen() : false;
    },
  });

  const clickProps = createLiveProps(() => (click.reference ?? EMPTY_OBJECT) as HTMLProps);
  const rootTriggerProps = createLiveProps(
    () => store().select('triggerProps', isMountedByThisTrigger()) as HTMLProps,
  );
  // A filterable menu keeps real focus inside its popup and publishes what its trigger needs.
  const filterTriggerProps = createLiveProps(
    () => store().select('filterTriggerProps') as HTMLProps,
  );

  const { handlePreFocusGuardFocus, handleFocusTargetFocus } = useTriggerFocusGuards(
    storeView,
    triggerElementRef,
  );

  const state: MenuTriggerState = {
    get disabled() {
      return disabled();
    },
    get open() {
      return isOpenedByThisTrigger();
    },
  };

  const ref = [
    buttonRef,
    registerTrigger,
    (element: HTMLElement) => {
      triggerElementRef.current = element;
    },
  ];
  onCleanup(() => {
    triggerElementRef.current = null;
  });

  const onTriggerMouseDown = (event: MouseEvent) => {
    const currentStore = store();
    if (currentStore.select('open')) {
      return;
    }

    // mousedown -> mouseup on menu item should not trigger it within 200ms.
    allowMouseUpTriggerTimeout.start(200, () => {
      currentStore.context.allowMouseUpTriggerRef.current = true;
    });

    const doc = ownerDocument(event.currentTarget as Element);
    doc.addEventListener('mouseup', handleDocumentMouseUp, { once: true });
  };

  const getProps = (menubarProps?: HTMLProps) => [
    clickProps,
    hoverProps ?? EMPTY_OBJECT,
    rootTriggerProps,
    {
      'aria-haspopup': 'menu' as const,
      get 'aria-controls'() {
        return controlsId();
      },
      get id() {
        return thisTriggerId();
      },
      onMouseDown: onTriggerMouseDown,
    },
    filterTriggerProps,
    menubarProps,
    omit(
      componentProps,
      'render',
      'class',
      'style',
      'disabled',
      'nativeButton',
      'id',
      'openOnHover',
      'delay',
      'closeDelay',
      'handle',
      'payload',
    ),
    getButtonProps,
  ];

  if (menubar) {
    const MenubarTrigger = menubar.Trigger;
    return (
      <MenubarTrigger
        // Solid: the store view (upstream: `store`), as `useFocus` keeps the store it gets.
        store={storeView}
        focusEnabled={!disabled() && parentMenubarHasSubmenuOpen()}
        render={componentProps.render}
        class={componentProps.class}
        style={componentProps.style}
        state={state}
        refs={ref}
        getProps={getProps}
      />
    );
  }

  // Solid-only: the common case binds the `<button>`'s attributes directly in JSX (see
  // `utils/directProps.ts`). Every value comes from the same hooks as the merged path. The
  // interaction hooks' props and the store's trigger props are read through two merges: one for
  // the event handlers, read when an event fires (`mergeProps` chains them in the same order, the
  // user's first) and wrapped by the button's handlers as `getButtonProps` does, and one for the
  // ARIA attributes those props carry. The merged path is kept for a `render` prop,
  // `nativeButton={false}`, props passed through a spread and a prop that sets an attribute this
  // component binds.
  const otherKeys = getOtherPropKeys(componentProps, TRIGGER_DIRECT_PROPS);
  const element =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    untrack(nativeButton)
      ? renderDirect(otherKeys)
      : useRenderElement('button', componentProps, {
          stateAttributesMapping: pressableTriggerOpenStateMapping,
          state,
          ref,
          props: getProps() as any,
        });

  function renderDirect(keys: string[]) {
    const handlers = mergePropsN<Record<string, any>>([
      clickProps,
      hoverProps,
      rootTriggerProps,
      { onMouseDown: onTriggerMouseDown },
      filterTriggerProps,
      componentProps,
    ]);
    const attributes = mergePropsN<Record<string, any>>([
      rootTriggerProps,
      { 'aria-haspopup': 'menu' },
      filterTriggerProps,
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
      untrack(() => (componentProps as HTMLProps).ref),
      ref[0],
      ref[1],
      ref[2],
    );
    const button = (
      <button
        type="button"
        id={thisTriggerId()}
        aria-haspopup={attributes['aria-haspopup']}
        aria-expanded={attributes['aria-expanded']}
        aria-activedescendant={attributes['aria-activedescendant']}
        aria-controls={controlsId()}
        aria-disabled={ariaValue(focusableWhenDisabledProps['aria-disabled'])}
        disabled={focusableWhenDisabledProps.disabled}
        tabindex={focusableWhenDisabledProps.tabindex}
        data-disabled={disabled() ? '' : undefined}
        data-popup-open={isOpenedByThisTrigger() ? '' : undefined}
        data-pressed={isOpenedByThisTrigger() ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={mergedRef!}
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
        onPointerEnter={on('onPointerEnter')}
        onMouseMove={on('onMouseMove')}
        onFocus={on('onFocus')}
        onFocusOut={on('onFocusOut')}
      >
        {componentProps.children}
      </button>
    ) as HTMLButtonElement;
    spreadOtherProps(button, componentProps, keys, TRIGGER_DIRECT_PROPS);
    return button as JSX.Element;
  }

  // Solid: the focus guards are inserted next to the trigger imperatively. Rendered in `<Show>`
  // around `{element}`, the fragment is reconciled when they mount and the trigger `<button>` is
  // removed and re-inserted, which drops its focus (JSDOM moves it to `body` without a blur). Upstream
  // React keeps the node in place.
  const owner = getOwner();
  createEffect(
    () => isOpenedByThisTrigger(),
    (opened) => {
      const triggerElement = triggerElementRef.current;
      if (!opened || !triggerElement) {
        return undefined;
      }
      return runWithOwner(owner, () =>
        createRoot((dispose) => {
          // `children` resolves the component to its `<span>`.
          const beforeGuard = untrack(children(() => (
            <TriggerFocusGuard
              guardRef={() => store().context.beforeTriggerFocusGuardRef}
              onFocus={handlePreFocusGuardFocus}
            />
          ))) as HTMLElement;
          const afterGuard = untrack(children(() => (
            <TriggerFocusGuard
              guardRef={() => store().context.triggerFocusTargetRef}
              onFocus={handleFocusTargetFocus}
            />
          ))) as HTMLElement;
          triggerElement.before(beforeGuard);
          triggerElement.after(afterGuard);
          return () => {
            beforeGuard.remove();
            afterGuard.remove();
            dispose();
          };
        }),
      );
    },
  );

  return element;
}

// The event handlers the direct path binds: those the interaction hooks, the store's trigger props
// (list navigation, typeahead, dismiss, open method), a filter's trigger props and the button can
// produce. The user's are chained in.
const TRIGGER_EVENT_KEYS = [
  'onClick',
  'onMouseDown',
  'onKeyDown',
  'onKeyUp',
  'onPointerDown',
  'onPointerEnter',
  'onMouseMove',
  'onFocus',
  'onFocusOut',
];

const TRIGGER_DIRECT_PROPS = createDirectProps(
  [
    'render',
    'class',
    'style',
    'disabled',
    'nativeButton',
    'id',
    'openOnHover',
    'delay',
    'closeDelay',
    'handle',
    'payload',
    'ref',
    'children',
    ...TRIGGER_EVENT_KEYS,
  ],
  [
    'aria-haspopup',
    'aria-expanded',
    'aria-activedescendant',
    'aria-controls',
    'aria-disabled',
    'tabindex',
    'tabIndex',
    'data-disabled',
    'data-popup-open',
    'data-pressed',
  ],
);

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

/**
 * Solid-only: a `FocusGuard` that publishes its element to a store ref while mounted (upstream
 * passes the ref object, which React clears on unmount).
 */
function TriggerFocusGuard(props: {
  guardRef: () => { current: HTMLElement | null };
  onFocus: (event: FocusEvent) => void;
}) {
  let element: HTMLElement | null = null;
  onCleanup(() => {
    const guardRef = untrack(props.guardRef);
    if (guardRef.current === element) {
      guardRef.current = null;
    }
  });
  return (
    <FocusGuard
      ref={(el: HTMLSpanElement) => {
        element = el;
        untrack(props.guardRef).current = el;
      }}
      onFocus={props.onFocus}
    />
  );
}

export interface MenuTriggerProps<Payload = unknown>
  extends NativeButtonProps, BaseUIComponentProps<'button', MenuTriggerState> {
  children?: JSX.Element;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * A handle to associate the trigger with a menu.
   */
  handle?: MenuHandle<Payload> | undefined;
  /**
   * A payload to pass to the menu when it is opened.
   */
  payload?: Payload | undefined;
  /**
   * How long to wait before the menu may be opened on hover. Specified in milliseconds.
   *
   * Requires the `openOnHover` prop.
   * @default 100
   */
  delay?: number | undefined;
  /**
   * How long to wait before closing the menu that was opened on hover.
   * Specified in milliseconds.
   *
   * Requires the `openOnHover` prop.
   * @default 0
   */
  closeDelay?: number | undefined;
  /**
   * Whether the menu should also open when the trigger is hovered.
   */
  openOnHover?: boolean | undefined;
}

export interface MenuTriggerState {
  /**
   * Whether the menu is currently open and was opened by this trigger.
   */
  open: boolean;
  /**
   * Whether the trigger is disabled.
   */
  disabled: boolean;
}

export namespace MenuTrigger {
  export type Props<Payload = unknown> = MenuTriggerProps<Payload>;
  export type State = MenuTriggerState;
}

/**
 * Determines whether to ignore clicks after a hover-open.
 *
 * Solid: `open` and `openReason` are accessors, and the result is an accessor.
 */
function useStickIfOpen(open: Accessor<boolean>, openReason: Accessor<string | null>) {
  const stickIfOpenTimeout = useTimeout();
  // Solid: the writes upstream's layout effect makes when `open` or `openReason` change are a
  // writable derived signal, so readers see them in the same flush (EFFECT_RELAY_TEAR); the effect
  // only runs the timeout, whose write lands later as upstream's does.
  const [stickIfOpen, setStickIfOpen] = createSignal<boolean>(
    (prev) => {
      if (open() && openReason() === REASONS.triggerHover) {
        return true;
      }
      if (!open()) {
        return false;
      }
      return prev ?? false;
    },
    { ownedWrite: true },
  );

  createEffect(
    () => [open(), openReason()] as const,
    ([isOpen, reason]) => {
      if (isOpen && reason === REASONS.triggerHover) {
        // Only allow "patient" clicks to close the menu if it's open.
        // If they clicked within 500ms of the menu opening, keep it open.
        stickIfOpenTimeout.start(PATIENT_CLICK_THRESHOLD, () => {
          setStickIfOpen(false);
        });
      } else if (!isOpen) {
        stickIfOpenTimeout.clear();
      }
    },
  );

  return stickIfOpen;
}
