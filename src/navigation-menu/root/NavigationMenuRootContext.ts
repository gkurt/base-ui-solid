// Port of packages/react/src/navigation-menu/root/NavigationMenuRootContext.ts
//
// Solid: contexts default to `null` (see PORTING.md). The Root provides one static object whose
// changing fields are getters; the setters take a value or an updater, like React's.
import { createContext, useContext } from 'solid-js';
import type { FloatingRootStore } from '../../utils/popups/floating-root/FloatingRootStore';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import type { NavigationMenuRoot } from './NavigationMenuRoot';

type SetState<T> = (value: T | ((prev: T) => T)) => void;
type RefObject<T> = { current: T };

export interface NavigationMenuRootContext<Value = any> {
  open: boolean;
  value: NavigationMenuRoot.Value<Value>;
  setValue: (
    value: NavigationMenuRoot.Value<Value>,
    eventDetails: Omit<NavigationMenuRoot.ChangeEventDetails, 'preventUnmountOnClose'>,
  ) => void;
  transitionStatus: TransitionStatus;
  mounted: boolean;
  popupElement: HTMLElement | null;
  setPopupElement: SetState<HTMLElement | null>;
  positionerElement: HTMLElement | null;
  setPositionerElement: SetState<HTMLElement | null>;
  viewportElement: HTMLElement | null;
  setViewportElement: SetState<HTMLElement | null>;
  viewportTargetElement: HTMLElement | null;
  setViewportTargetElement: SetState<HTMLElement | null>;
  activationDirection: 'left' | 'right' | 'up' | 'down' | null;
  setActivationDirection: SetState<'left' | 'right' | 'up' | 'down' | null>;
  floatingRootStore: FloatingRootStore | undefined;
  setFloatingRootStore: SetState<FloatingRootStore | undefined>;
  /**
   * Solid-only: registers a trigger's interaction store under its item value, so the Root derives
   * `floatingRootStore` from the active value (upstream's trigger sets it from a layout effect).
   * Returns the unregister function.
   */
  registerTriggerStore: (entry: NavigationMenuTriggerStoreEntry) => () => void;
  currentContentRef: RefObject<HTMLDivElement | null>;
  nested: boolean;
  rootRef: RefObject<HTMLDivElement | null>;
  beforeInsideRef: RefObject<HTMLSpanElement | null>;
  afterInsideRef: RefObject<HTMLSpanElement | null>;
  beforeOutsideRef: RefObject<HTMLSpanElement | null>;
  afterOutsideRef: RefObject<HTMLSpanElement | null>;
  prevTriggerElementRef: RefObject<Element | null | undefined>;
  delay: number;
  closeDelay: number;
  orientation: 'horizontal' | 'vertical';
  viewportInert: boolean;
  setViewportInert: SetState<boolean>;
}

// Solid: upstream sets `displayName` outside production; a Solid context takes its debug name as
// the `name` option, which becomes the description of its `id` symbol.
export const NavigationMenuRootContext = createContext<NavigationMenuRootContext<any> | null>(
  null,
  process.env.NODE_ENV !== 'production' ? { name: 'NavigationMenuRootContext' } : undefined,
);

function useNavigationMenuRootContext<Value = any>(
  optional?: false,
): NavigationMenuRootContext<Value>;
function useNavigationMenuRootContext<Value = any>(
  optional: true,
): NavigationMenuRootContext<Value> | undefined;
function useNavigationMenuRootContext<Value = any>(optional?: boolean) {
  const context = (useContext(NavigationMenuRootContext) ?? undefined) as
    | NavigationMenuRootContext<Value>
    | undefined;
  if (context === undefined && !optional) {
    throw new Error(
      'NavigationMenuRootContext is missing. Navigation Menu parts must be placed within <NavigationMenu.Root>.',
    );
  }
  return context;
}

export const NavigationMenuTreeContext = createContext<string | null>(null);

function useNavigationMenuTreeContext(): string | undefined {
  return useContext(NavigationMenuTreeContext) ?? undefined;
}

export { useNavigationMenuRootContext, useNavigationMenuTreeContext };

/**
 * Solid-only: a trigger's interaction store and the value of its item (see
 * `registerTriggerStore`).
 */
export interface NavigationMenuTriggerStoreEntry {
  value: () => unknown;
  store: FloatingRootStore;
}
