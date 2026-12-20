// Port of packages/react/src/utils/popups/types.ts
//
// Solid: `React.RefObject<T>` becomes `{ current: T }` and `React.HTMLProps` the port's `HTMLProps`.
// Upstream takes `UseFloatingOptions`/`UseFloatingReturn` from `@floating-ui/react-dom`, which has no
// Solid build. `UsePositionOptions`/`UsePositionFloatingReturn` below restate the parts of those
// types that Base UI uses, on top of `@floating-ui/dom`, for `positioning/floatingUIReactDOM.ts`
// (the port of react-dom's `useFloating`).
import type {
  ComputePositionConfig,
  ComputePositionReturn,
  Placement,
  VirtualElement,
} from '@floating-ui/dom';
import type { JSX } from '@solidjs/web';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { FloatingUIOpenChangeDetails, HTMLProps } from '../../internals/types';

import type { PopupTreeRegistry } from './tree/PopupTreeRegistry';
import type { EventEmitter } from './createEventEmitter';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import type { PopupTriggerMap } from './popupTriggerMap';

type Prettify<T> = {
  [K in keyof T]: T[K];
} & {};

/**
 * Solid-only: the options of `@floating-ui/react-dom`'s `useFloating` (see the file header).
 */
export type UsePositionOptions = Prettify<
  Partial<ComputePositionConfig> & {
    /**
     * Object of external elements as an alternative to the `refs` object setters.
     */
    elements?:
      | {
          reference?: ReferenceType | null | undefined;
          floating?: HTMLElement | null | undefined;
        }
      | undefined;
    /**
     * Whether the floating element is open, so the position is only computed while it is.
     */
    open?: boolean | undefined;
    /**
     * Keeps the position updated while both elements are mounted. Returns a cleanup function.
     */
    whileElementsMounted?:
      | ((reference: ReferenceType, floating: HTMLElement, update: () => void) => () => void)
      | undefined;
    /**
     * Whether to position the floating element with `transform` rather than `top`/`left`.
     */
    transform?: boolean | undefined;
  }
>;

/**
 * Solid-only: the return value of `@floating-ui/react-dom`'s `useFloating` (see the file header).
 */
export type UsePositionFloatingReturn<RT extends ReferenceType = ReferenceType> = Prettify<
  ComputePositionReturn & {
    /**
     * Whether the position has been computed since the floating element opened.
     */
    isPositioned: boolean;
    /**
     * Updates the position.
     */
    update: () => void;
    /**
     * The styles to apply to the floating element.
     */
    floatingStyles: JSX.CSSProperties;
    refs: {
      reference: { current: RT | null };
      floating: { current: HTMLElement | null };
      setReference: (node: RT | null) => void;
      setFloating: (node: HTMLElement | null) => void;
    };
    elements: {
      reference: RT | null;
      floating: HTMLElement | null;
    };
  }
>;

export type Delay = number | Partial<{ open: number; close: number }>;

export type NarrowedElement<T> = T extends Element ? T : Element;

export interface ExtendedRefs {
  reference: { current: ReferenceType | null };
  floating: { current: HTMLElement | null };
  setReference(node: ReferenceType | null): void;
  setFloating(node: HTMLElement | null): void;
  setPositionReference(node: ReferenceType | null): void;
}

export interface ExtendedElements {
  reference: ReferenceType | null;
  floating: HTMLElement | null;
  domReference: NarrowedElement<ReferenceType> | null;
}

/**
 * The events of one popup's interaction hooks.
 */
export interface PopupEventMap {
  /**
   * An accepted open change, emitted by `dispatchOpenChange`.
   */
  openChange: FloatingUIOpenChangeDetails;
  /**
   * A close request dropped because the popup was already closed, emitted by the popup store so a
   * pending hover open is cancelled.
   */
  droppedClose: undefined;
}

export type PopupEvents = EventEmitter<PopupEventMap>;

/**
 * What `useFloating()` publishes about a positioned popup for the interaction hooks: its placement
 * and elements. Written in a layout effect after every render.
 */
export interface FloatingPositioningData {
  placement: Placement;
  elements: ExtendedElements;
  refs: { floating: { current: HTMLElement | null } };
}

/**
 * Reads the interaction state of a popup by key.
 */
export interface PopupInteractionReader {
  (key: 'open'): boolean;
  (key: 'transitionStatus'): TransitionStatus | undefined;
  /**
   * The active trigger's element. Popup stores keep it after the popup unmounts;
   * `FloatingRootStore` clears it while the popup isn't mounted.
   */
  (key: 'anchorElement'): Element | null;
  /**
   * The anchor the interaction hooks see: the anchor override, such as the cursor position from
   * `useClientPoint`, or else the owner's anchor (usually the active trigger). A Positioner's
   * `anchor` prop isn't included; positioning applies it on its own.
   */
  (key: 'anchor'): ReferenceType | null;
  /**
   * The popup's positioner element, or the popup itself when it has no positioner.
   */
  (key: 'positionerElement'): HTMLElement | null;
  /**
   * The popup's id unless its element sets one.
   */
  (key: 'defaultPopupId'): string | undefined;
  /**
   * The popup tree the popup belongs to or reads, if any.
   */
  (key: 'popupTree'): PopupTreeRegistry | null;
  /**
   * The id of the popup's own node in its popup tree. Only tree members have one.
   */
  (key: 'popupNodeId'): string | undefined;
  /**
   * The id of the node the popup is nested in, if any.
   */
  (key: 'popupParentNodeId'): string | null;
}

/**
 * Solid: `store.useState(key)` returns an accessor (see base-utils `ReactStore`), so the reactive
 * reader returns accessors of the values `PopupInteractionReader` returns.
 */
export interface PopupInteractionAccessorReader {
  (key: 'open'): () => boolean;
  (key: 'transitionStatus'): () => TransitionStatus | undefined;
  (key: 'anchorElement'): () => Element | null;
  (key: 'anchor'): () => ReferenceType | null;
  (key: 'positionerElement'): () => HTMLElement | null;
  (key: 'defaultPopupId'): () => string | undefined;
  (key: 'popupTree'): () => PopupTreeRegistry | null;
  (key: 'popupNodeId'): () => string | undefined;
  (key: 'popupParentNodeId'): () => string | null;
}

/**
 * Non-reactive values shared by the interaction hooks of one popup.
 * The inert stores that detached triggers use before a Root attaches freeze their context, so
 * code that can run against them only reads these fields.
 */
export interface PopupInteractionContext {
  readonly events: PopupEvents;
  readonly triggerElements: PopupTriggerMap;
  /**
   * The event that opened the popup. Written by `dispatchOpenChange`; NavigationMenu clears it.
   */
  openEvent?: Event | undefined;
  /**
   * The popup's positioning. Written by `useFloating()`.
   */
  positioning?: FloatingPositioningData | undefined;
  /**
   * The popup's list navigation orientation, which nested lists read from their parent. Written by
   * `useListNavigation`.
   */
  orientation?: 'vertical' | 'horizontal' | 'both' | undefined;
  /**
   * Whether the current event passed through the popup's React tree, such as from a portaled
   * child, so native listeners that see it as outside ignore it. Set by `useDismiss` and the focus
   * manager, and cleared on the next tick.
   */
  insideReactTree?: boolean | undefined;
  /**
   * Whether an Escape key press bubbles to the parent popup. Written by `useDismiss` and never
   * cleared.
   */
  escapeKeyBubbles?: boolean | undefined;
  /**
   * Whether an outside press bubbles to the parent popup. Written by `useDismiss` and never
   * cleared.
   */
  outsidePressBubbles?: boolean | undefined;
}

/**
 * The store that interaction hooks, the focus manager and positioning read and write.
 * Popup stores implement it directly. Navigation Menu and Toast, which keep their open state
 * outside a store, use `FloatingRootStore`.
 */
export interface PopupInteractionStore {
  select: PopupInteractionReader;
  useState: PopupInteractionAccessorReader;
  set(key: 'anchorOverride', value: ReferenceType | null): void;
  set(key: 'anchorElement', value: Element | null): void;
  setOpen(open: boolean, eventDetails: BaseUIChangeEventDetails<string>): void;
  readonly context: PopupInteractionContext;
}

/**
 * The store anchor positioning reads and clears. Popup stores and `FloatingRootStore` implement it;
 * the narrower handle stores that triggers use don't need to.
 */
export interface PositioningInteractionStore extends PopupInteractionStore {
  /**
   * Forgets the elements positioning reads while the popup isn't mounted, so positioning doesn't
   * run for a `keepMounted` popup that is closed.
   */
  clearPositioning(): void;
  /**
   * Solid-only: registers a positioner that stays mounted while the popup is unmounted, so a store
   * that unmounts the popup itself can clear the positioning in the same flush (see
   * `BasePopupStore.resetOnUnmount`). Returns the unregister function.
   */
  keepPositionerMounted?(): () => void;
}

export type PopupPositioningContext = Omit<
  UsePositionFloatingReturn<ReferenceType>,
  'refs' | 'elements'
> & {
  open: boolean;
  refs: ExtendedRefs;
  elements: ExtendedElements;
  rootStore: PopupInteractionStore;
};

export interface ElementProps {
  reference?: HTMLProps<Element> | undefined;
  floating?: HTMLProps<HTMLElement> | undefined;
  item?: HTMLProps<HTMLElement> | undefined;
  trigger?: HTMLProps<Element> | undefined;
}

export type ReferenceType = Element | VirtualElement;

export type UseFloatingReturn = Prettify<
  UsePositionFloatingReturn & {
    /**
     * `PopupPositioningContext`
     */
    context: Prettify<PopupPositioningContext>;
    /**
     * Object containing the reference and floating refs and reactive setters.
     */
    refs: ExtendedRefs;
    elements: ExtendedElements;
  }
>;

export interface UseFloatingOptions extends Omit<UsePositionOptions, 'elements'> {
  rootStore?: PopupInteractionStore | undefined;
  /**
   * Solid-only: the anchor to register as the position reference, derived in the same flush. It
   * replaces `refs.setPositionReference` from a layout effect for anchors that are elements or
   * virtual elements; `undefined` leaves the reference to `setPositionReference`.
   */
  positionReference?: (() => ReferenceType | null | undefined) | undefined;
  /**
   * Object of external elements as an alternative to the `refs` object setters.
   */
  elements?:
    | {
        /**
         * Externally passed reference element. Store in state.
         */
        reference?: ReferenceType | null | undefined;
        /**
         * Externally passed floating element. Store in state.
         */
        floating?: HTMLElement | null | undefined;
      }
    | undefined;
  /**
   * An event callback that is invoked when the floating element is opened or
   * closed.
   */
  onOpenChange?(open: boolean, eventDetails: BaseUIChangeEventDetails<string>): void;
}
