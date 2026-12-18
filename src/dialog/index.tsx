import { createContext, createEffect, omit, useContext, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  buttonProps,
  createDismissableLayer,
  createFocusManager,
  createScrollLock,
  renderElement,
  signal,
  type BaseUIComponentProps,
  type FocusTarget,
  type TransitionStatus,
} from '../_prototype';
import {
  createOverlayStore,
  OverlayBackdrop,
  OverlayDescription,
  OverlayPortal,
  OverlayTitle,
  popupOpenMapping,
  triggerOpenMapping,
  usePortalKeepMounted,
  type BackdropState,
  type OverlayPortalProps,
  type OverlayRootProps,
  type OverlayStore,
} from '../popover/shared';

export type DialogModal = boolean | 'trap-focus';

export interface DialogContextValue {
  store: OverlayStore;
  role: 'dialog' | 'alertdialog';
  modal: Accessor<DialogModal>;
  dismissible: Accessor<boolean>;
  /** Parent dialog (for nesting). */
  parent: DialogContextValue | undefined;
  /** Number of open dialogs nested inside this one. */
  nestedOpenCount: Accessor<number>;
  setNestedOpenCount(update: (n: number) => number): void;
}

const DialogContext = createContext<DialogContextValue | null>(null);
export const useDialogContext = (): DialogContextValue => {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('Base UI Solid: <Dialog.Root> context is missing. Wrap this part in its Root.');
  return ctx;
};

export interface DialogRootProps extends OverlayRootProps {
  /**
   * `true`: focus trapped, page scroll locked, outside interaction blocked.
   * `'trap-focus'`: focus trapped only. `false`: none.
   */
  modal?: DialogModal;
  /** Disable closing on outside press. */
  disablePointerDismissal?: boolean;
  children?: JSX.Element;
}

export function createDialogRoot(props: DialogRootProps, role: 'dialog' | 'alertdialog', dismissible: () => boolean) {
  const parent = useContext(DialogContext) ?? undefined;
  const store = createOverlayStore(props, role === 'alertdialog' ? 'alert-dialog' : 'dialog');
  const [nestedOpenCount, setNestedOpenCount] = signal(0);

  // Report our open state to the parent dialog (drives data-nested-dialog-open / --nested-dialogs).
  createEffect(store.open, (isOpen) => {
    if (!parent || !isOpen) return;
    parent.setNestedOpenCount((n) => n + 1);
    return () => parent.setNestedOpenCount((n) => n - 1);
  });

  const ctx: DialogContextValue = {
    store,
    role,
    modal: () => props.modal ?? true,
    dismissible,
    parent,
    nestedOpenCount,
    setNestedOpenCount: (u) => setNestedOpenCount(u),
  };
  return ctx;
}

function DialogRoot(props: DialogRootProps) {
  const ctx = createDialogRoot(props, 'dialog', () => !props.disablePointerDismissal);
  return <DialogContext value={ctx}>{props.children}</DialogContext>;
}

/** Provider used by AlertDialog.Root. */
export const DialogContextProvider = DialogContext;

/* ---------------------------------------------------------------------------------------- */

export interface DialogTriggerState {
  open: boolean;
  disabled: boolean;
}
export interface DialogTriggerProps extends BaseUIComponentProps<'button', DialogTriggerState> {
  disabled?: boolean;
  nativeButton?: boolean;
}

function DialogTrigger(props: DialogTriggerProps) {
  const { store } = useDialogContext();
  const state: DialogTriggerState = {
    get open() {
      return store.open();
    },
    get disabled() {
      return !!props.disabled;
    },
  };
  return renderElement({
    tag: 'button',
    props: props,
    state,
    stateAttributesMapping: triggerOpenMapping,
    omit: ['disabled', 'nativeButton'],
    ref: store.setTriggerEl,
    internal: [
      buttonProps({ disabled: () => !!props.disabled, native: () => props.nativeButton !== false }),
      {
        'aria-haspopup': 'dialog',
        get 'aria-expanded'() {
          return store.open();
        },
        get 'aria-controls'() {
          return store.open() ? store.popupId : undefined;
        },
        onClick: (e: MouseEvent) => {
          if (props.disabled) return;
          store.setTriggerEl(e.currentTarget as HTMLElement);
          store.setOpen(!store.open(), 'trigger-press', e, e.currentTarget as Element);
        },
      },
    ],
  });
}

function DialogPortal(props: OverlayPortalProps) {
  const { store } = useDialogContext();
  return <OverlayPortal {...props} store={store} />;
}

export interface DialogBackdropProps extends BaseUIComponentProps<'div', BackdropState> {
  /** Render the backdrop even for nested dialogs. */
  forceRender?: boolean;
}

function DialogBackdrop(props: DialogBackdropProps) {
  const ctx = useDialogContext();
  return <OverlayBackdrop {...props} store={ctx.store} hide={!!ctx.parent} />;
}

export interface DialogPopupState {
  open: boolean;
  transitionStatus: TransitionStatus;
  modal: boolean;
  nested: boolean;
  nestedDialogOpen: boolean;
}

export interface DialogPopupProps extends BaseUIComponentProps<'div', DialogPopupState> {
  /** Element to focus on open; `false` to not move focus. Defaults to first tabbable. */
  initialFocus?: FocusTarget;
  /** Element to focus on close; defaults to the trigger. */
  finalFocus?: FocusTarget;
}

const dialogPopupMapping = {
  ...popupOpenMapping,
  modal: () => null,
};

function DialogPopup(props: DialogPopupProps) {
  const ctx = useDialogContext();
  const { store } = ctx;
  const keepMounted = usePortalKeepMounted();
  const rest = omit(props, 'initialFocus', 'finalFocus');

  createDismissableLayer({
    enabled: store.open,
    elements: () => [store.popupEl(), ctx.modal() === true ? undefined : store.triggerEl()],
    outsidePress: ctx.dismissible,
    onDismiss: (reason, event) => store.setOpen(false, reason, event),
  });
  createFocusManager({
    open: store.open,
    popup: store.popupEl,
    trap: () => ctx.modal() !== false,
    initialFocus: () => props.initialFocus,
    finalFocus: () => props.finalFocus,
    returnTo: store.triggerEl,
  });
  // Only the outermost modal dialog locks scroll (the lock is ref-counted anyway).
  createScrollLock(() => store.open() && ctx.modal() === true);

  const state: DialogPopupState = {
    get open() {
      return store.open();
    },
    get transitionStatus() {
      return store.transitionStatus();
    },
    get modal() {
      return ctx.modal() === true;
    },
    get nested() {
      return !!ctx.parent;
    },
    get nestedDialogOpen() {
      return ctx.nestedOpenCount() > 0;
    },
  };

  return renderElement({
    tag: 'div',
    props: rest,
    state,
    stateAttributesMapping: dialogPopupMapping,
    ref: store.setPopupEl,
    internal: {
      get id() {
        return store.popupId;
      },
      role: ctx.role,
      tabindex: -1,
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
      get style() {
        return { '--nested-dialogs': String(ctx.nestedOpenCount()) };
      },
    },
  });
}

function DialogTitle(props: BaseUIComponentProps<'h2', {}>) {
  const store = useDialogContext().store;
  return <OverlayTitle {...props} store={store} />;
}
function DialogDescription(props: BaseUIComponentProps<'p', {}>) {
  const store = useDialogContext().store;
  return <OverlayDescription {...props} store={store} />;
}

export interface DialogCloseProps extends BaseUIComponentProps<'button', { disabled: boolean }> {
  disabled?: boolean;
  nativeButton?: boolean;
}

function DialogClose(props: DialogCloseProps) {
  const { store } = useDialogContext();
  return renderElement({
    tag: 'button',
    props: props,
    state: {
      get disabled() {
        return !!props.disabled;
      },
    },
    omit: ['disabled', 'nativeButton'],
    internal: [
      buttonProps({ disabled: () => !!props.disabled, native: () => props.nativeButton !== false }),
      { onClick: (e: MouseEvent) => !props.disabled && store.setOpen(false, 'close-press', e) },
    ],
  });
}

export const Dialog = {
  Root: DialogRoot,
  Trigger: DialogTrigger,
  Portal: DialogPortal,
  Backdrop: DialogBackdrop,
  Popup: DialogPopup,
  Title: DialogTitle,
  Description: DialogDescription,
  Close: DialogClose,
};
