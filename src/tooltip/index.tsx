import { createContext, onCleanup, untrack, useContext, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  buttonProps,
  createBaseUIId,
  createDismissableLayer,
  REASONS,
  signal,
  type Align,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type Side,
  type TransitionStatus,
} from '../utils';
import {
  createPopupRoot,
  PopupArrow,
  PopupPortal,
  PopupPositioner,
  popupOpenMapping,
  renderEl,
  triggerOpenMapping,
  usePositionerContext,
  type PopupPortalProps,
  type PopupRootApi,
  type PositionerProps,
} from '../menu/shared';

type InstantType = 'delay' | 'focus' | 'dismiss' | undefined;

/* ------------------------------------------------------------------------------------------------
 * Provider: shared delays + instant re-open while moving between tooltips
 * ----------------------------------------------------------------------------------------------*/

interface ProviderContextValue {
  delay: Accessor<number | undefined>;
  closeDelay: Accessor<number | undefined>;
  /** Window (ms) after a tooltip closes during which the next one opens instantly. */
  timeout: Accessor<number>;
  lastClosedAt: number;
  current: { close: (event?: Event) => void } | undefined;
}
// Optional: tooltips work without a Provider (`null` default; default-less contexts throw).
const ProviderContext = createContext<ProviderContextValue | null>(null);

export interface TooltipProviderProps {
  children?: JSX.Element;
  /** Open delay in ms for tooltips inside. */
  delay?: number;
  /** Close delay in ms for tooltips inside. */
  closeDelay?: number;
  /** How long after one tooltip closes the next opens instantly. Default `400`. */
  timeout?: number;
}

/** Shares delays between tooltips so moving between triggers opens the next one instantly. */
function TooltipProvider(props: TooltipProviderProps) {
  const value: ProviderContextValue = {
    delay: () => props.delay,
    closeDelay: () => props.closeDelay,
    timeout: () => props.timeout ?? 400,
    lastClosedAt: -Infinity,
    current: undefined,
  };
  return <ProviderContext value={value}>{props.children}</ProviderContext>;
}

/* ------------------------------------------------------------------------------------------------
 * Root
 * ----------------------------------------------------------------------------------------------*/

interface TooltipContextValue {
  root: PopupRootApi;
  popupId: string;
  instant: Accessor<InstantType>;
  disabled: Accessor<boolean>;
  hoverable: Accessor<boolean>;
  open(event: Event | undefined, reason: string, instant: InstantType): void;
  close(event: Event | undefined, reason: string, instant?: InstantType): void;
  scheduleOpen(event: Event, delay: number | undefined): void;
  scheduleClose(event: Event, closeDelay: number | undefined): void;
  cancelClose(): void;
}
const TooltipContext = createContext<TooltipContextValue | null>(null);
const useTooltip = (part: string) => {
  const ctx = useContext(TooltipContext);
  if (!ctx) throw new Error(`Base UI Solid: <Tooltip.${part}> must be used within <Tooltip.Root>.`);
  return ctx;
};

export interface TooltipRootProps {
  children?: JSX.Element;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  /** Close the tooltip when the pointer leaves the trigger even if it moves onto the popup. */
  disableHoverablePopup?: boolean;
  disabled?: boolean;
}

const DEFAULT_DELAY = 600;

function TooltipRoot(props: TooltipRootProps) {
  const provider = useContext(ProviderContext) ?? undefined;
  const root = createPopupRoot({
    open: () => props.open,
    defaultOpen: () => props.defaultOpen,
    onOpenChange: (o, d) => props.onOpenChange?.(o, d),
    onOpenChangeComplete: (o) => props.onOpenChangeComplete?.(o),
    disabled: () => !!props.disabled,
  });
  const [instant, setInstant] = signal<InstantType>();
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  const clearTimers = () => {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
  };
  onCleanup(clearTimers);

  const self = { close: (event?: Event) => ctx.close(event, REASONS.none, 'delay') };

  const ctx: TooltipContextValue = {
    root,
    popupId: createBaseUIId('tooltip'),
    instant,
    disabled: () => !!props.disabled,
    hoverable: () => !props.disableHoverablePopup,
    open(event, reason, instantType) {
      clearTimers();
      if (props.disabled) return;
      if (provider?.current && provider.current !== self) provider.current.close(event);
      setInstant(instantType);
      if (root.setOpen(true, reason, event) && provider) provider.current = self;
    },
    close(event, reason, instantType) {
      clearTimers();
      if (!untrack(root.open)) return;
      setInstant(instantType);
      if (root.setOpen(false, reason, event) && provider) {
        provider.lastClosedAt = Date.now();
        if (provider.current === self) provider.current = undefined;
      }
    },
    scheduleOpen(event, delay) {
      clearTimeout(closeTimer);
      if (untrack(root.open) || props.disabled) return;
      const instantGroup =
        !!provider && (!!provider.current || Date.now() - provider.lastClosedAt < provider.timeout());
      const ms = delay ?? provider?.delay() ?? DEFAULT_DELAY;
      if (instantGroup || ms <= 0) {
        ctx.open(event, REASONS.triggerHover, instantGroup ? 'delay' : undefined);
        return;
      }
      clearTimeout(openTimer);
      openTimer = setTimeout(() => ctx.open(event, REASONS.triggerHover, undefined), ms);
    },
    scheduleClose(event, closeDelay) {
      clearTimeout(openTimer);
      if (!untrack(root.open)) return;
      const ms = closeDelay ?? provider?.closeDelay() ?? 0;
      // A short grace period lets the pointer travel from the trigger onto a hoverable popup.
      const grace = ctx.hoverable() ? Math.max(ms, 60) : ms;
      clearTimeout(closeTimer);
      if (grace <= 0) ctx.close(event, REASONS.triggerHover);
      else closeTimer = setTimeout(() => ctx.close(event, REASONS.triggerHover), grace);
    },
    cancelClose() {
      clearTimeout(closeTimer);
    },
  };

  createDismissableLayer({
    enabled: root.open,
    elements: () => [root.triggerEl(), root.positionerEl()],
    onDismiss: (reason, event) => ctx.close(event, reason, 'dismiss'),
  });

  return <TooltipContext value={ctx}>{props.children}</TooltipContext>;
}

/* ------------------------------------------------------------------------------------------------
 * Trigger
 * ----------------------------------------------------------------------------------------------*/

export interface TooltipTriggerState {
  open: boolean;
  disabled: boolean;
}
export interface TooltipTriggerProps extends BaseUIComponentProps<'button', TooltipTriggerState> {
  /** Open delay in ms. Default `600` (or the Provider's). */
  delay?: number;
  /** Close delay in ms. Default `0`. */
  closeDelay?: number;
  /** Close the tooltip when the trigger is pressed. Default `true`. */
  closeOnClick?: boolean;
  disabled?: boolean;
  nativeButton?: boolean;
}

// Focus-visible heuristic: focus that closely follows a pointer press isn't keyboard focus.
let lastPointerDownAt = -Infinity;
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => (lastPointerDownAt = Date.now()), true);
  document.addEventListener('mousedown', () => (lastPointerDownAt = Date.now()), true);
}
function isFocusVisible() {
  return Date.now() - lastPointerDownAt > 300;
}

function TooltipTrigger(props: TooltipTriggerProps) {
  const ctx = useTooltip('Trigger');
  const disabled = () => !!props.disabled || ctx.disabled();
  const state: TooltipTriggerState = {
    get open() {
      return ctx.root.open();
    },
    get disabled() {
      return disabled();
    },
  };
  return renderEl({
    tag: 'button',
    props,
    state,
    stateAttributesMapping: {
      ...triggerOpenMapping,
      disabled: (v: boolean) => (v ? { 'data-trigger-disabled': '' } : null),
    },
    omit: ['delay', 'closeDelay', 'closeOnClick', 'disabled', 'nativeButton'],
    ref: (el) => ctx.root.setTriggerEl(el),
    internal: [
      buttonProps({ disabled: () => !!props.disabled, native: () => props.nativeButton !== false }),
      {
        get 'aria-describedby'() {
          return ctx.root.open() ? ctx.popupId : undefined;
        },
        onPointerEnter(event: PointerEvent) {
          if (disabled() || event.pointerType === 'touch') return;
          ctx.scheduleOpen(event, props.delay);
        },
        onPointerLeave(event: PointerEvent) {
          ctx.scheduleClose(event, props.closeDelay);
        },
        onPointerDown(event: PointerEvent) {
          if (props.closeOnClick ?? true) ctx.close(event, REASONS.triggerPress, 'dismiss');
        },
        onFocus(event: FocusEvent) {
          if (disabled()) return;
          if (isFocusVisible()) ctx.open(event, REASONS.triggerFocus, 'focus');
        },
        onBlur(event: FocusEvent) {
          ctx.close(event, REASONS.triggerFocus, 'focus');
        },
      },
    ],
  });
}

/* ------------------------------------------------------------------------------------------------
 * Portal / Positioner / Popup / Arrow
 * ----------------------------------------------------------------------------------------------*/

function TooltipPortal(props: PopupPortalProps) {
  const ctx = useTooltip('Portal');
  return <PopupPortal {...props} root={ctx.root} />;
}

function TooltipPositioner(props: PositionerProps) {
  const ctx = useTooltip('Positioner');
  return (
    <PopupPositioner
      {...props}
      root={ctx.root}
      defaults={{ side: 'top', align: 'center', sideOffset: 0 }}
      internal={{
        onPointerEnter: () => ctx.hoverable() && ctx.cancelClose(),
        onPointerLeave: (event: PointerEvent) => ctx.hoverable() && ctx.scheduleClose(event, undefined),
      }}
    />
  );
}

export interface TooltipPopupState {
  open: boolean;
  side: Side;
  align: Align;
  instant: InstantType;
  transitionStatus: TransitionStatus;
}

function TooltipPopup(props: BaseUIComponentProps<'div', TooltipPopupState>) {
  const ctx = useTooltip('Popup');
  const pos = usePositionerContext();
  const state: TooltipPopupState = {
    get open() {
      return ctx.root.open();
    },
    get side() {
      return pos?.side() ?? 'top';
    },
    get align() {
      return pos?.align() ?? 'center';
    },
    get instant() {
      return ctx.instant();
    },
    get transitionStatus() {
      return ctx.root.transitionStatus();
    },
  };
  return renderEl({
    tag: 'div',
    props,
    state,
    stateAttributesMapping: popupOpenMapping,
    ref: (el) => ctx.root.setPopupEl(el),
    internal: { id: ctx.popupId, role: 'tooltip' },
  });
}

function TooltipArrow(props: BaseUIComponentProps<'div', any>) {
  const ctx = useTooltip('Arrow');
  return <PopupArrow {...props} root={ctx.root} />;
}

export const Tooltip = {
  Provider: TooltipProvider,
  Root: TooltipRoot,
  Trigger: TooltipTrigger,
  Portal: TooltipPortal,
  Positioner: TooltipPositioner,
  Popup: TooltipPopup,
  Arrow: TooltipArrow,
};
