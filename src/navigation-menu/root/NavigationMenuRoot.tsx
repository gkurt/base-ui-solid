// Port of packages/react/src/navigation-menu/root/NavigationMenuRoot.tsx
//
// Solid: runs once.
// - Props are read lazily. The context is one static object whose changing fields are getters.
// - `setValue` compares against the committed value (`untrack`), as upstream reads the rendered
//   value in its stable callback.
// - `useImperativeHandle(actionsRef)` becomes an effect that assigns `actionsRef.current`.
// - The Root's element is created inside the providers (see PORTING.md: a component that provides
//   a context and renders its own element), and the tree is built through functions so
//   `PopupTree`'s context is in place when the parts below it set up.
// - The component's `ref` stays in its element props.
import { createEffect, createMemo, createSignal, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { isHTMLElement } from '@floating-ui/utils/dom';
import { useControlled } from '../../base-utils/useControlled';
import { ownerDocument } from '../../base-utils/owner';
import { activeElement, contains } from '../../base-utils/shadowDom';
import { signal } from '../../base-utils/signal';
import {
  PopupTreeNode,
  PopupTree,
  usePopupNodeId,
  usePopupParentNodeId,
} from '../../utils/popups/tree/PopupTree';
import type { FloatingRootStore } from '../../utils/popups/floating-root/FloatingRootStore';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  type NavigationMenuTriggerStoreEntry,
  NavigationMenuRootContext,
  NavigationMenuTreeContext,
  useNavigationMenuRootContext,
} from './NavigationMenuRootContext';
import type { BaseUIComponentProps } from '../../internals/types';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useUnmountAfterClose } from '../../internals/useUnmountAfterClose';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { registerAfterHydration } from '../../utils/ssr';

const blockedReturnFocusReasons = new Set<string | undefined>([
  REASONS.triggerHover,
  REASONS.outsidePress,
  REASONS.focusOut,
]);

/**
 * Groups all parts of the navigation menu.
 * Renders a `<nav>` element at the root, or `<div>` element when nested.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuRoot<Value = any>(
  componentProps: NavigationMenuRoot.Props<Value>,
): JSX.Element {
  const elementProps = omit(
    componentProps,
    'defaultValue',
    'value',
    'onValueChange',
    'actionsRef',
    'delay',
    'closeDelay',
    'orientation',
    'onOpenChangeComplete',
    'class',
    'render',
    'style',
  );
  const delay = () => componentProps.delay ?? 50;
  const closeDelay = () => componentProps.closeDelay ?? 50;
  const orientation = () => componentProps.orientation ?? 'horizontal';

  const parentRootContext = useNavigationMenuRootContext(true);
  const nested = parentRootContext != null;
  const popupParentNodeId = usePopupParentNodeId();

  const [controlledValue, setValueUnwrapped] = useControlled<NavigationMenuRoot.Value<Value>>({
    controlled: () => componentProps.value,
    default: untrack(() => componentProps.defaultValue ?? null),
    name: 'NavigationMenu',
    state: 'value',
  });
  // Solid: a memo, so re-setting the same value (a hover over the active trigger) doesn't notify
  // dependents; React bails out of identical state updates.
  const value = createMemo(controlledValue);

  // Derive open state from value being non-nullish
  const open = createMemo(() => value() != null);

  const closeReasonRef: { current: NavigationMenuRoot.ChangeEventReason | undefined } = {
    current: undefined,
  };
  const rootRef: { current: HTMLDivElement | null } = { current: null };

  const [positionerElement, setPositionerElement] = signal<HTMLElement | null>(null);
  const [popupElement, setPopupElement] = signal<HTMLElement | null>(null);
  const [viewportElement, setViewportElement] = signal<HTMLElement | null>(null);
  const [viewportTargetElement, setViewportTargetElement] = signal<HTMLElement | null>(null);
  const [activationDirection, setActivationDirection] =
    signal<NavigationMenuRootContext['activationDirection']>(null);
  // Solid: upstream's active trigger writes its store here from a layout effect. Read a flush
  // after `value`, it made readers of both (the List's interaction hooks) run twice per change.
  // Triggers register their store instead, and the active one is derived from `value`. It's a
  // writable derived signal: closing writes `undefined`, which holds until `value` changes, and a
  // closed menu keeps the last store, as upstream's state does.
  const triggerStores = new Set<NavigationMenuTriggerStoreEntry>();
  const [triggerStoresVersion, setTriggerStoresVersion] = signal(0);
  const registerTriggerStore = (entry: NavigationMenuTriggerStoreEntry) =>
    registerAfterHydration(() => {
      triggerStores.add(entry);
      setTriggerStoresVersion((version) => version + 1);
      return () => {
        triggerStores.delete(entry);
        setTriggerStoresVersion((version) => version + 1);
      };
    });
  const [floatingRootStore, setFloatingRootStore] = createSignal<FloatingRootStore | undefined>(
    (prev) => {
      triggerStoresVersion();
      if (open()) {
        const currentValue = value();
        for (const entry of triggerStores) {
          if (entry.value() === currentValue) {
            return entry.store;
          }
        }
      }
      return prev;
    },
    { ownedWrite: true },
  );
  const [viewportInert, setViewportInert] = signal(false);

  const prevTriggerElementRef: { current: Element | null | undefined } = { current: null };
  const currentContentRef: { current: HTMLDivElement | null } = { current: null };
  const beforeInsideRef: { current: HTMLSpanElement | null } = { current: null };
  const afterInsideRef: { current: HTMLSpanElement | null } = { current: null };
  const beforeOutsideRef: { current: HTMLSpanElement | null } = { current: null };
  const afterOutsideRef: { current: HTMLSpanElement | null } = { current: null };

  const [preventUnmountOnClose, setPreventUnmountOnClose] = signal(false);
  const {
    mounted,
    transitionStatus,
    preventUnmountingOnClose,
    forceUnmount: handleUnmount,
  } = useUnmountAfterClose({
    get open() {
      return open();
    },
    ref: {
      get current() {
        return untrack(popupElement);
      },
    },
    get preventUnmountOnClose() {
      return preventUnmountOnClose();
    },
    setPreventUnmountOnClose,
    onUnmount() {
      untrack(() => {
        const popup = popupElement();
        const doc = ownerDocument(rootRef.current);
        const activeEl = activeElement(doc);

        if (
          !blockedReturnFocusReasons.has(closeReasonRef.current) &&
          isHTMLElement(prevTriggerElementRef.current) &&
          (activeEl === ownerDocument(popup).body || contains(popup, activeEl)) &&
          popup
        ) {
          prevTriggerElementRef.current.focus({ preventScroll: true });
          prevTriggerElementRef.current = undefined;
        }

        componentProps.onOpenChangeComplete?.(false);
      });
      setActivationDirection(null);
      setFloatingRootStore(undefined);

      currentContentRef.current = null;
      closeReasonRef.current = undefined;
    },
  });

  // The viewport target may be the animated element instead of the popup.
  useOpenChangeComplete({
    get enabled() {
      return mounted() && !open() && !preventUnmountingOnClose();
    },
    get open() {
      return open();
    },
    // Solid: read untracked; the element is resolved inside the completion effect's callback.
    ref: {
      get current() {
        return untrack(viewportTargetElement);
      },
    },
    onComplete() {
      if (!untrack(open)) {
        handleUnmount();
      }
    },
  });

  createEffect(value, () => {
    setViewportInert(false);
  });

  const setValue = (
    nextValue: NavigationMenuRoot.Value<Value>,
    eventDetails: Omit<NavigationMenuRoot.ChangeEventDetails, 'preventUnmountOnClose'>,
  ) => {
    const currentValue = untrack(value);

    if (nextValue == null) {
      closeReasonRef.current = eventDetails.reason;
    }

    const changeEventDetails = eventDetails as NavigationMenuRoot.ChangeEventDetails;
    // Navigation Menu only takes the request from `onValueChange` itself, not after an `await`.
    let unmountPrevented = false;
    changeEventDetails.preventUnmountOnClose = () => {
      unmountPrevented = true;
    };

    if (nextValue !== currentValue) {
      untrack(() => componentProps.onValueChange)?.(nextValue, changeEventDetails);
    }

    if (eventDetails.isCanceled) {
      return;
    }

    if (nextValue == null) {
      // A redundant close (for example the trigger's blur after an imperative close) skips
      // `onValueChange`, so it can't opt out again and must not discard the recorded opt-out.
      if (currentValue != null) {
        setPreventUnmountOnClose(unmountPrevented);
      }
      setActivationDirection(null);
      setFloatingRootStore(undefined);
    }

    setValueUnwrapped(nextValue);

    if (parentRootContext && nextValue == null && eventDetails.reason === REASONS.linkPress) {
      parentRootContext.setValue(null, eventDetails);
    }
  };

  // React.useImperativeHandle(actionsRef, ...)
  createEffect(
    () => componentProps.actionsRef,
    (actionsRef) => {
      if (!actionsRef) {
        return undefined;
      }
      actionsRef.current = {
        unmount: handleUnmount,
        close: () => setValue(null, createChangeEventDetails(REASONS.imperativeAction)),
      };
      return () => {
        actionsRef.current = null;
      };
    },
  );

  const contextValue: NavigationMenuRootContext<Value> = {
    get open() {
      return open();
    },
    get value() {
      return value();
    },
    setValue,
    get mounted() {
      return mounted();
    },
    get transitionStatus() {
      return transitionStatus();
    },
    get positionerElement() {
      return positionerElement();
    },
    setPositionerElement,
    get popupElement() {
      return popupElement();
    },
    setPopupElement,
    get viewportElement() {
      return viewportElement();
    },
    setViewportElement,
    get viewportTargetElement() {
      return viewportTargetElement();
    },
    setViewportTargetElement,
    get activationDirection() {
      return open() ? activationDirection() : null;
    },
    setActivationDirection,
    get floatingRootStore() {
      return floatingRootStore();
    },
    setFloatingRootStore,
    registerTriggerStore,
    currentContentRef,
    nested,
    rootRef,
    beforeInsideRef,
    afterInsideRef,
    beforeOutsideRef,
    afterOutsideRef,
    prevTriggerElementRef,
    get delay() {
      return delay();
    },
    get closeDelay() {
      return closeDelay();
    },
    get orientation() {
      return orientation();
    },
    get viewportInert() {
      return viewportInert();
    },
    setViewportInert,
  };

  const jsx = () => (
    <NavigationMenuRootContext value={contextValue}>
      <TreeContext componentProps={componentProps} elementProps={elementProps} />
    </NavigationMenuRootContext>
  );

  // Reuse the popup tree for nested menus and menus inside other popups.
  return nested || popupParentNodeId != null ? jsx() : <PopupTree>{jsx()}</PopupTree>;
}

function TreeContext<Value>(props: {
  componentProps: NavigationMenuRoot.Props<Value>;
  elementProps: Record<string, any>;
}) {
  const nodeId = usePopupNodeId();
  const rootContext = useNavigationMenuRootContext();

  const state: NavigationMenuRootState = {
    get open() {
      return rootContext.open;
    },
    get nested() {
      return rootContext.nested;
    },
  };

  return (
    <NavigationMenuTreeContext value={nodeId ?? null}>
      <PopupTreeNode id={nodeId}>
        {untrack(() =>
          useRenderElement(rootContext.nested ? 'div' : 'nav', props.componentProps, {
            state,
            ref: (element: HTMLElement) => {
              rootContext.rootRef.current = element as HTMLDivElement;
            },
            props: props.elementProps,
          }),
        )}
      </PopupTreeNode>
    </NavigationMenuTreeContext>
  );
}

export interface NavigationMenuRootState {
  /**
   * If `true`, the popup is open.
   */
  open: boolean;
  /**
   * Whether the navigation menu is nested.
   */
  nested: boolean;
}

export interface NavigationMenuRootProps<Value = any> extends BaseUIComponentProps<
  'nav',
  NavigationMenuRootState
> {
  /**
   * A ref to imperative actions.
   * - `unmount`: Ends the closing phase of the navigation menu popup after an externally controlled closing animation finishes.
   * Call `preventUnmountOnClose()` in `onValueChange` first, otherwise the navigation menu popup completes closing on its own.
   * Whether it leaves the DOM is decided by `keepMounted` on the portal.
   * - `close`: Closes the navigation menu imperatively when called.
   */
  actionsRef?: { current: NavigationMenuRoot.Actions | null } | undefined;
  /**
   * Event handler called after any animations complete when the navigation menu is closed.
   */
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  /**
   * The controlled value of the navigation menu item that should be currently open.
   * When non-nullish, the menu will be open. When nullish, the menu will be closed.
   *
   * To render an uncontrolled navigation menu, use the `defaultValue` prop instead.
   * @default null
   */
  value?: Value | null | undefined;
  /**
   * The uncontrolled value of the item that should be initially selected.
   *
   * To render a controlled navigation menu, use the `value` prop instead.
   * @default null
   */
  defaultValue?: Value | null | undefined;
  /**
   * Callback fired when the value changes.
   */
  onValueChange?:
    | ((value: Value | null, eventDetails: NavigationMenuRoot.ChangeEventDetails) => void)
    | undefined;
  /**
   * How long to wait before opening the navigation popup. Specified in milliseconds.
   * @default 50
   */
  delay?: number | undefined;
  /**
   * How long to wait before closing the navigation popup. Specified in milliseconds.
   * @default 50
   */
  closeDelay?: number | undefined;
  /**
   * The orientation of the navigation menu.
   * @default 'horizontal'
   */
  orientation?: 'horizontal' | 'vertical' | undefined;
}

export interface NavigationMenuRootActions {
  unmount: () => void;
  close: () => void;
}

export type NavigationMenuRootChangeEventReason =
  | typeof REASONS.triggerPress
  | typeof REASONS.triggerHover
  | typeof REASONS.outsidePress
  | typeof REASONS.listNavigation
  | typeof REASONS.focusOut
  | typeof REASONS.escapeKey
  | typeof REASONS.linkPress
  | typeof REASONS.imperativeAction
  | typeof REASONS.none;

export type NavigationMenuRootChangeEventDetails =
  BaseUIChangeEventDetails<NavigationMenuRoot.ChangeEventReason> & {
    /** Prevents the popup from unmounting until the `unmount` action is called. */
    preventUnmountOnClose: () => void;
  };

export namespace NavigationMenuRoot {
  export type State = NavigationMenuRootState;
  export type Props<TValue = any> = NavigationMenuRootProps<TValue>;
  export type Value<TValue = any> = TValue | null;
  export type Actions = NavigationMenuRootActions;
  export type ChangeEventReason = NavigationMenuRootChangeEventReason;
  export type ChangeEventDetails = NavigationMenuRootChangeEventDetails;
}
