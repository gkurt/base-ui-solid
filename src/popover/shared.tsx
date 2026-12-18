import {
  children as resolveChildren,
  createContext,
  mergeProps as solidMergeProps,
  createEffect,
  createSignal,
  on,
  onCleanup,
  Show,
  untrack,
  useContext,
  type Accessor,
  type JSX,
} from 'solid-js';
import { Portal } from 'solid-js/web';
import {
  createAnchorPositioning,
  createBaseUIId,
  createChangeEventDetails,
  createControllableSignal,
  createTransitionStatus,
  renderElement,
  transitionAttributes,
  useDirection,
  type Align,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type Side,
  type TransitionStatus,
} from '../utils';

/**
 * Workaround for a utils bug: `mergeProps`' `children` getter resolves function sources (the
 * state-attribute source), so Solid's children effect tracks component state and recreates the
 * children on every state change. Memoizing children once keeps them stable.
 */
export function stableChildren<P extends { children?: any }>(props: P): P {
  const memo = resolveChildren(() => props.children);
  return solidMergeProps(props, {
    get children() {
      return memo();
    },
  }) as P;
}

/* ------------------------------------------------------------------------------------------------
 * Shared overlay building blocks for Dialog, AlertDialog, Popover and PreviewCard.
 * ----------------------------------------------------------------------------------------------*/

export type OpenChangeReason =
  | 'trigger-press'
  | 'trigger-hover'
  | 'trigger-focus'
  | 'outside-press'
  | 'escape-key'
  | 'close-press'
  | 'focus-out'
  | 'imperative-action'
  | 'none';

export type OpenChangeDetails = BaseUIChangeEventDetails<OpenChangeReason>;

export interface OverlayActions {
  close(): void;
}

export interface OverlayRootProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: OpenChangeDetails) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  /** Imperative handle: `actionsRef.current.close()`. */
  actionsRef?: { current?: OverlayActions | null };
}

export const OVERLAY_ROOT_KEYS = ['open', 'defaultOpen', 'onOpenChange', 'onOpenChangeComplete', 'actionsRef'] as const;

export interface OverlayStore {
  open: Accessor<boolean>;
  setOpen(next: boolean, reason: OpenChangeReason, event?: Event, trigger?: Element): void;
  /** Reason of the last open change (e.g. 'trigger-hover'). */
  openReason: Accessor<OpenChangeReason | undefined>;
  setOpenReason(reason: OpenChangeReason): void;
  mounted: Accessor<boolean>;
  transitionStatus: Accessor<TransitionStatus>;
  triggerEl: Accessor<HTMLElement | undefined>;
  setTriggerEl(el: HTMLElement | undefined): void;
  popupEl: Accessor<HTMLElement | undefined>;
  setPopupEl(el: HTMLElement | undefined): void;
  popupId: string;
  titleId: Accessor<string | undefined>;
  setTitleId(id: string | undefined): void;
  descriptionId: Accessor<string | undefined>;
  setDescriptionId(id: string | undefined): void;
}

export function createOverlayStore(props: OverlayRootProps, idPrefix: string): OverlayStore {
  const [open, setOpenState] = createControllableSignal({
    value: () => props.open,
    defaultValue: () => props.defaultOpen ?? false,
  });
  const [openReason, setOpenReason] = createSignal<OpenChangeReason>();
  const [triggerEl, setTriggerEl] = createSignal<HTMLElement>();
  const [popupEl, setPopupEl] = createSignal<HTMLElement>();
  const [titleId, setTitleId] = createSignal<string>();
  const [descriptionId, setDescriptionId] = createSignal<string>();
  const { mounted, status } = createTransitionStatus(open, popupEl);

  const setOpen: OverlayStore['setOpen'] = (next, reason, event, trigger) => {
    if (next === untrack(open)) return;
    const details = createChangeEventDetails<OpenChangeReason>(reason, event, trigger);
    props.onOpenChange?.(next, details);
    if (details.isCanceled) return;
    setOpenReason(reason);
    setOpenState(next);
  };

  // onOpenChangeComplete: after the enter animation settles, or after unmount on close.
  createEffect(
    on(
      () => [status(), mounted()] as const,
      ([s, m], prev) => {
        if (s === 'idle' && open() && prev?.[0] !== 'idle') props.onOpenChangeComplete?.(true);
        if (!m && prev?.[1]) props.onOpenChangeComplete?.(false);
      },
      { defer: true },
    ),
  );

  if (props.actionsRef) {
    props.actionsRef.current = { close: () => setOpen(false, 'imperative-action') };
  }

  return {
    open,
    setOpen,
    openReason,
    setOpenReason,
    mounted,
    transitionStatus: status,
    triggerEl,
    setTriggerEl,
    popupEl,
    setPopupEl,
    popupId: createBaseUIId(`${idPrefix}-popup`),
    titleId,
    setTitleId,
    descriptionId,
    setDescriptionId,
  };
}

export const popupOpenMapping = {
  open: (v: boolean) => (v ? { 'data-open': '' } : { 'data-closed': '' }),
  transitionStatus: (s: TransitionStatus) => transitionAttributes(s),
};
export const triggerOpenMapping = {
  open: (v: boolean) => (v ? { 'data-popup-open': '' } : null),
};

/* --------------------------------------- Portal --------------------------------------- */

const PortalContext = createContext<Accessor<boolean>>(() => false);
/** Whether the enclosing Portal is `keepMounted` (popups then render `hidden` while closed). */
export const usePortalKeepMounted = () => useContext(PortalContext);

export interface OverlayPortalProps {
  keepMounted?: boolean;
  /** Where to mount (defaults to document.body). */
  container?: Node;
  children?: JSX.Element;
}

export function OverlayPortal(props: OverlayPortalProps & { store: OverlayStore }) {
  return (
    <Show when={props.store.mounted() || props.keepMounted}>
      <Portal
        mount={props.container}
        ref={(el: HTMLElement) => el.setAttribute('data-base-ui-layer', '')}
      >
        <PortalContext.Provider value={() => !!props.keepMounted}>{props.children}</PortalContext.Provider>
      </Portal>
    </Show>
  );
}

/* --------------------------------------- Hover --------------------------------------- */

/**
 * Hover (and optional focus) intent with delays, shared by Popover `openOnHover` and PreviewCard.
 * Moving from the trigger into the popup keeps it open.
 */
export function createHoverInteraction(
  store: OverlayStore,
  options: {
    enabled: Accessor<boolean>;
    delay: Accessor<number>;
    closeDelay: Accessor<number>;
    focus?: Accessor<boolean>;
  },
) {
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
  };
  onCleanup(clear);

  const scheduleOpen = (event: Event, reason: OpenChangeReason) => {
    clear();
    const trigger = event.currentTarget as Element;
    openTimer = setTimeout(() => store.setOpen(true, reason, event, trigger), options.delay());
  };
  const scheduleClose = (event: Event, reason: OpenChangeReason) => {
    clear();
    // Only close what hover/focus opened; a click-opened popup stays.
    const r = store.openReason();
    if (store.open() && r !== 'trigger-hover' && r !== 'trigger-focus') return;
    closeTimer = setTimeout(() => store.setOpen(false, reason, event), options.closeDelay());
  };

  const isMouse = (e: PointerEvent) => e.pointerType !== 'touch';

  const triggerProps = {
    onPointerEnter: (e: PointerEvent) => options.enabled() && isMouse(e) && scheduleOpen(e, 'trigger-hover'),
    onPointerLeave: (e: PointerEvent) => options.enabled() && isMouse(e) && scheduleClose(e, 'trigger-hover'),
    onFocus: (e: FocusEvent) => options.enabled() && options.focus?.() && scheduleOpen(e, 'trigger-focus'),
    onBlur: (e: FocusEvent) => {
      if (!options.enabled() || !options.focus?.()) return;
      if (e.relatedTarget instanceof Node && store.popupEl()?.contains(e.relatedTarget)) return;
      scheduleClose(e, 'trigger-focus');
    },
    onClick: () => clear(),
  };
  const popupProps = {
    onPointerEnter: () => options.enabled() && clearTimeout(closeTimer),
    onPointerLeave: (e: PointerEvent) => options.enabled() && isMouse(e) && scheduleClose(e, 'trigger-hover'),
  };
  return { triggerProps, popupProps, clear };
}

/* ------------------------------------- Positioner ------------------------------------- */

export interface PositionerContextValue {
  side: Accessor<Side>;
  align: Accessor<Align>;
  anchorHidden: Accessor<boolean>;
  arrowStyles: Accessor<JSX.CSSProperties>;
  setArrowEl(el: HTMLElement | undefined): void;
}
const PositionerContext = createContext<PositionerContextValue>();
export const usePositionerContext = () => useContext(PositionerContext);

export interface PositionerState {
  open: boolean;
  side: Side;
  align: Align;
  anchorHidden: boolean;
}

export interface OverlayPositionerProps extends BaseUIComponentProps<'div', PositionerState> {
  side?: Side;
  align?: Align;
  sideOffset?: number;
  alignOffset?: number;
  collisionPadding?: number;
  positionMethod?: 'absolute' | 'fixed';
  /** Element to position against (defaults to the trigger). */
  anchor?: Element | null;
}

export const POSITIONER_KEYS = [
  'side',
  'align',
  'sideOffset',
  'alignOffset',
  'collisionPadding',
  'positionMethod',
  'anchor',
] as const;

export const positionerMapping = {
  open: (v: boolean) => (v ? { 'data-open': '' } : { 'data-closed': '' }),
};

export function OverlayPositioner(
  props: OverlayPositionerProps & { store: OverlayStore; defaultSideOffset?: number },
) {
  const store = props.store;
  const [floating, setFloating] = createSignal<HTMLElement>();
  const [arrowEl, setArrowEl] = createSignal<HTMLElement>();
  const direction = useDirection();
  const positioning = createAnchorPositioning({
    anchor: () => props.anchor ?? store.triggerEl(),
    floating,
    arrow: arrowEl,
    enabled: store.mounted,
    side: () => props.side ?? 'bottom',
    align: () => props.align ?? 'center',
    sideOffset: () => props.sideOffset ?? props.defaultSideOffset ?? 0,
    alignOffset: () => props.alignOffset ?? 0,
    collisionPadding: () => props.collisionPadding ?? 5,
    positionMethod: () => props.positionMethod ?? 'absolute',
    direction,
  });
  const state: PositionerState = {
    get open() {
      return store.open();
    },
    get side() {
      return positioning.side();
    },
    get align() {
      return positioning.align();
    },
    get anchorHidden() {
      return positioning.anchorHidden();
    },
  };
  const ctx: PositionerContextValue = {
    side: positioning.side,
    align: positioning.align,
    anchorHidden: positioning.anchorHidden,
    arrowStyles: positioning.arrowStyles,
    setArrowEl,
  };
  return (
    <PositionerContext.Provider value={ctx}>
      {renderElement({
        tag: 'div',
        props: stableChildren(props),
        state,
        stateAttributesMapping: positionerMapping,
        omit: [...POSITIONER_KEYS, 'store', 'defaultSideOffset'],
        ref: setFloating,
        internal: {
          role: 'presentation',
          get style() {
            return positioning.floatingStyles();
          },
          get hidden() {
            return store.mounted() ? undefined : true;
          },
        },
      })}
    </PositionerContext.Provider>
  );
}

/* --------------------------------------- Arrow --------------------------------------- */

export interface ArrowState {
  open: boolean;
  side: Side;
  align: Align;
}

export function OverlayArrow(props: BaseUIComponentProps<'div', ArrowState> & { store: OverlayStore }) {
  const pos = usePositionerContext();
  const state: ArrowState = {
    get open() {
      return props.store.open();
    },
    get side() {
      return pos?.side() ?? 'bottom';
    },
    get align() {
      return pos?.align() ?? 'center';
    },
  };
  return renderElement({
    tag: 'div',
    props: stableChildren(props),
    state,
    stateAttributesMapping: positionerMapping,
    omit: ['store'],
    ref: (el) => pos?.setArrowEl(el),
    internal: {
      'aria-hidden': 'true',
      get style() {
        return pos?.arrowStyles();
      },
    },
  });
}

/* ------------------------------------ Simple parts ------------------------------------ */

export interface BackdropState {
  open: boolean;
  transitionStatus: TransitionStatus;
}

export function OverlayBackdrop(
  props: BaseUIComponentProps<'div', BackdropState> & { store: OverlayStore; forceRender?: boolean; hide?: boolean },
) {
  const state: BackdropState = {
    get open() {
      return props.store.open();
    },
    get transitionStatus() {
      return props.store.transitionStatus();
    },
  };
  return (
    <Show when={props.store.mounted() && (!props.hide || props.forceRender)}>
      {renderElement({
        tag: 'div',
        props: stableChildren(props),
        state,
        stateAttributesMapping: popupOpenMapping,
        omit: ['store', 'forceRender', 'hide'],
        internal: {
          role: 'presentation',
          style: { 'user-select': 'none', '-webkit-user-select': 'none' },
        },
      })}
    </Show>
  );
}

export function OverlayTitle(props: BaseUIComponentProps<'h2', {}> & { store: OverlayStore }) {
  const id = props.id ?? createBaseUIId('title');
  props.store.setTitleId(id);
  onCleanup(() => props.store.setTitleId(undefined));
  return renderElement({ tag: 'h2', props, omit: ['store'], internal: { id } });
}

export function OverlayDescription(props: BaseUIComponentProps<'p', {}> & { store: OverlayStore }) {
  const id = props.id ?? createBaseUIId('description');
  props.store.setDescriptionId(id);
  onCleanup(() => props.store.setDescriptionId(undefined));
  return renderElement({ tag: 'p', props, omit: ['store'], internal: { id } });
}
