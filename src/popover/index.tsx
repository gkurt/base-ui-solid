import { createSignal, splitProps, type Accessor, type JSX } from 'solid-js';
import {
  buttonProps,
  contains,
  createDismissableLayer,
  createFocusManager,
  createScrollLock,
  createStrictContext,
  renderElement,
  type Align,
  type BaseUIComponentProps,
  type FocusTarget,
  type Side,
  type TransitionStatus,
} from '../utils';
import {
  createHoverInteraction,
  createOverlayStore,
  OverlayArrow,
  OverlayBackdrop,
  OverlayDescription,
  OverlayPortal,
  OverlayPositioner,
  OverlayTitle,
  popupOpenMapping,
  triggerOpenMapping,
  stableChildren,
  usePortalKeepMounted,
  usePositionerContext,
  type ArrowState,
  type BackdropState,
  type OverlayPortalProps,
  type OverlayPositionerProps,
  type OverlayRootProps,
  type OverlayStore,
} from './shared';

export type PopoverModal = boolean | 'trap-focus';

interface PopoverContextValue {
  store: OverlayStore;
  modal: Accessor<PopoverModal>;
  hover: ReturnType<typeof createHoverInteraction>;
  setHoverOptions(o: { enabled: boolean; delay: number; closeDelay: number }): void;
}
const [PopoverProvider, usePopover] = createStrictContext<PopoverContextValue>('Popover.Root');
export { usePopover as usePopoverContext };

export interface PopoverRootProps extends OverlayRootProps {
  /** `true`: focus trap + scroll lock; `'trap-focus'`: focus trap only; `false` (default): neither. */
  modal?: PopoverModal;
  children?: JSX.Element;
}

function PopoverRoot(props: PopoverRootProps) {
  const store = createOverlayStore(props, 'popover');
  const [hoverOptions, setHoverOptions] = createSignal({ enabled: false, delay: 300, closeDelay: 0 });
  const hover = createHoverInteraction(store, {
    enabled: () => hoverOptions().enabled,
    delay: () => hoverOptions().delay,
    closeDelay: () => hoverOptions().closeDelay,
  });
  return (
    <PopoverProvider value={{ store, modal: () => props.modal ?? false, hover, setHoverOptions }}>
      {props.children}
    </PopoverProvider>
  );
}

export interface PopoverTriggerState {
  open: boolean;
  disabled: boolean;
}
export interface PopoverTriggerProps extends BaseUIComponentProps<'button', PopoverTriggerState> {
  disabled?: boolean;
  nativeButton?: boolean;
  /** Open the popover when the trigger is hovered. */
  openOnHover?: boolean;
  /** Hover open delay in ms (default 300). */
  delay?: number;
  /** Hover close delay in ms (default 0). */
  closeDelay?: number;
}

function PopoverTrigger(props: PopoverTriggerProps) {
  const ctx = usePopover();
  const { store } = ctx;
  // Push hover options up to the root (the popup shares the same hover interaction).
  const sync = () =>
    ctx.setHoverOptions({
      enabled: !!props.openOnHover && !props.disabled,
      delay: props.delay ?? 300,
      closeDelay: props.closeDelay ?? 0,
    });
  sync();
  const state: PopoverTriggerState = {
    get open() {
      return store.open();
    },
    get disabled() {
      return !!props.disabled;
    },
  };
  return renderElement({
    tag: 'button',
    props: stableChildren(props),
    state,
    stateAttributesMapping: { ...triggerOpenMapping, disabled: () => null },
    omit: ['disabled', 'nativeButton', 'openOnHover', 'delay', 'closeDelay'],
    ref: (el) => {
      store.setTriggerEl(el);
      sync();
    },
    internal: [
      buttonProps({ disabled: () => !!props.disabled, native: () => props.nativeButton !== false }),
      ctx.hover.triggerProps,
      {
        'aria-haspopup': 'dialog',
        get 'aria-expanded'() {
          return store.open();
        },
        get 'aria-controls'() {
          return store.open() ? store.popupId : undefined;
        },
        // Base UI marks a click-opened popover's trigger as pressed.
        get 'data-pressed'() {
          return store.open() && store.openReason() === 'trigger-press' ? '' : undefined;
        },
        onClick: (e: MouseEvent) => {
          if (props.disabled) return;
          // A hover-opened popover becomes "sticky" when clicked instead of closing.
          if (store.open() && store.openReason() === 'trigger-hover') {
            store.setOpenReason('trigger-press');
            return;
          }
          store.setOpen(!store.open(), 'trigger-press', e, e.currentTarget as Element);
        },
      },
    ],
  });
}

function PopoverPortal(props: OverlayPortalProps) {
  const store = usePopover().store;
  return <OverlayPortal {...props} store={store} />;
}

function PopoverBackdrop(props: BaseUIComponentProps<'div', BackdropState>) {
  const store = usePopover().store;
  return <OverlayBackdrop {...props} store={store} />;
}

function PopoverPositioner(props: OverlayPositionerProps) {
  const store = usePopover().store;
  return <OverlayPositioner {...props} store={store} />;
}

export interface PopoverPopupState {
  open: boolean;
  side: Side;
  align: Align;
  transitionStatus: TransitionStatus;
}
export interface PopoverPopupProps extends BaseUIComponentProps<'div', PopoverPopupState> {
  initialFocus?: FocusTarget;
  finalFocus?: FocusTarget;
}

function PopoverPopup(props: PopoverPopupProps) {
  const ctx = usePopover();
  const { store } = ctx;
  const pos = usePositionerContext();
  const keepMounted = usePortalKeepMounted();
  const [, rest] = splitProps(props, ['initialFocus', 'finalFocus']);
  const hoverOpened = () => store.openReason() === 'trigger-hover';

  createDismissableLayer({
    enabled: store.open,
    elements: () => [store.popupEl(), store.triggerEl()],
    onDismiss: (reason, event) => store.setOpen(false, reason, event),
  });
  createFocusManager({
    open: store.open,
    popup: store.popupEl,
    trap: () => ctx.modal() !== false,
    moveFocus: () => !hoverOpened(),
    initialFocus: () => props.initialFocus,
    finalFocus: () => props.finalFocus,
    returnTo: store.triggerEl,
  });
  createScrollLock(() => store.open() && ctx.modal() === true);

  const state: PopoverPopupState = {
    get open() {
      return store.open();
    },
    get side() {
      return pos?.side() ?? 'bottom';
    },
    get align() {
      return pos?.align() ?? 'center';
    },
    get transitionStatus() {
      return store.transitionStatus();
    },
  };

  return renderElement({
    tag: 'div',
    props: stableChildren(rest),
    state,
    stateAttributesMapping: popupOpenMapping,
    ref: store.setPopupEl,
    internal: [
      ctx.hover.popupProps,
      {
        get id() {
          return store.popupId;
        },
        role: 'dialog',
        tabIndex: -1,
        get 'aria-modal'() {
          return ctx.modal() === true ? 'true' : undefined;
        },
        get 'aria-labelledby'() {
          return store.titleId();
        },
        get 'aria-describedby'() {
          return store.descriptionId();
        },
        get hidden() {
          return !store.mounted() && keepMounted() ? true : undefined;
        },
        onFocusOut: (e: FocusEvent) => {
          // Non-modal popovers close when focus leaves both popup and trigger.
          if (ctx.modal() !== false || !store.open()) return;
          const next = e.relatedTarget;
          if (!next) return;
          if (contains(store.popupEl(), next) || contains(store.triggerEl(), next)) return;
          if ((next as Element).closest?.('[data-base-ui-layer]') && !contains(store.popupEl(), next)) {
            // Focus moved into another layer (e.g. nested popover) – keep open.
            const layer = (next as Element).closest('[data-base-ui-layer]');
            if (layer && !layer.contains(store.popupEl()!)) return;
          }
          store.setOpen(false, 'focus-out', e);
        },
      },
    ],
  });
}

function PopoverArrow(props: BaseUIComponentProps<'div', ArrowState>) {
  const store = usePopover().store;
  return <OverlayArrow {...props} store={store} />;
}
function PopoverTitle(props: BaseUIComponentProps<'h2', {}>) {
  const store = usePopover().store;
  return <OverlayTitle {...props} store={store} />;
}
function PopoverDescription(props: BaseUIComponentProps<'p', {}>) {
  const store = usePopover().store;
  return <OverlayDescription {...props} store={store} />;
}

function PopoverClose(props: BaseUIComponentProps<'button', {}> & { nativeButton?: boolean }) {
  const { store } = usePopover();
  return renderElement({
    tag: 'button',
    props: stableChildren(props),
    omit: ['nativeButton'],
    internal: [
      buttonProps({ disabled: () => false, native: () => props.nativeButton !== false }),
      { onClick: (e: MouseEvent) => store.setOpen(false, 'close-press', e) },
    ],
  });
}

export const Popover = {
  Root: PopoverRoot,
  Trigger: PopoverTrigger,
  Portal: PopoverPortal,
  Backdrop: PopoverBackdrop,
  Positioner: PopoverPositioner,
  Popup: PopoverPopup,
  Arrow: PopoverArrow,
  Title: PopoverTitle,
  Description: PopoverDescription,
  Close: PopoverClose,
};
