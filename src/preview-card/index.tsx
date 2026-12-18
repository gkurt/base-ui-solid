import { createSignal, type Accessor, type JSX } from 'solid-js';
import {
  createDismissableLayer,
  createStrictContext,
  renderElement,
  type Align,
  type BaseUIComponentProps,
  type Side,
  type TransitionStatus,
} from '../utils';
import {
  createHoverInteraction,
  createOverlayStore,
  OverlayArrow,
  OverlayBackdrop,
  OverlayPortal,
  OverlayPositioner,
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
} from '../popover/shared';

interface PreviewCardContextValue {
  store: OverlayStore;
  hover: ReturnType<typeof createHoverInteraction>;
  setDelays(d: { delay: number; closeDelay: number }): void;
}
const [Provider, usePreviewCard] = createStrictContext<PreviewCardContextValue>('PreviewCard.Root');

export interface PreviewCardRootProps extends OverlayRootProps {
  children?: JSX.Element;
}

function PreviewCardRoot(props: PreviewCardRootProps) {
  const store = createOverlayStore(props, 'preview-card');
  const [delays, setDelays] = createSignal({ delay: 600, closeDelay: 300 });
  const hover = createHoverInteraction(store, {
    enabled: () => true,
    focus: () => true,
    delay: () => delays().delay,
    closeDelay: () => delays().closeDelay,
  });
  return <Provider value={{ store, hover, setDelays }}>{props.children}</Provider>;
}

export interface PreviewCardTriggerProps extends BaseUIComponentProps<'a', { open: boolean }> {
  /** Open delay in ms (default 600). */
  delay?: number;
  /** Close delay in ms (default 300). */
  closeDelay?: number;
}

function PreviewCardTrigger(props: PreviewCardTriggerProps) {
  const ctx = usePreviewCard();
  ctx.setDelays({ delay: props.delay ?? 600, closeDelay: props.closeDelay ?? 300 });
  return renderElement({
    tag: 'a',
    props: stableChildren(props),
    state: {
      get open() {
        return ctx.store.open();
      },
    },
    stateAttributesMapping: triggerOpenMapping,
    omit: ['delay', 'closeDelay'],
    ref: ctx.store.setTriggerEl,
    internal: [ctx.hover.triggerProps],
  });
}

function PreviewCardPortal(props: OverlayPortalProps) {
  const store = usePreviewCard().store;
  return <OverlayPortal {...props} store={store} />;
}
function PreviewCardBackdrop(props: BaseUIComponentProps<'div', BackdropState>) {
  const store = usePreviewCard().store;
  return <OverlayBackdrop {...props} store={store} />;
}
function PreviewCardPositioner(props: OverlayPositionerProps) {
  const store = usePreviewCard().store;
  return <OverlayPositioner {...props} store={store} />;
}
function PreviewCardArrow(props: BaseUIComponentProps<'div', ArrowState>) {
  const store = usePreviewCard().store;
  return <OverlayArrow {...props} store={store} />;
}

export interface PreviewCardPopupState {
  open: boolean;
  side: Side;
  align: Align;
  transitionStatus: TransitionStatus;
}

function PreviewCardPopup(props: BaseUIComponentProps<'div', PreviewCardPopupState>) {
  const { store, hover } = usePreviewCard();
  const pos = usePositionerContext();
  const keepMounted = usePortalKeepMounted();
  createDismissableLayer({
    enabled: store.open,
    elements: () => [store.popupEl(), store.triggerEl()],
    onDismiss: (reason, event) => store.setOpen(false, reason, event),
  });
  const state: PreviewCardPopupState = {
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
    props: stableChildren(props),
    state,
    stateAttributesMapping: popupOpenMapping,
    ref: store.setPopupEl,
    internal: [
      hover.popupProps,
      {
        get id() {
          return store.popupId;
        },
        get hidden() {
          return !store.mounted() && keepMounted() ? true : undefined;
        },
      },
    ],
  });
}

export const PreviewCard = {
  Root: PreviewCardRoot,
  Trigger: PreviewCardTrigger,
  Portal: PreviewCardPortal,
  Backdrop: PreviewCardBackdrop,
  Positioner: PreviewCardPositioner,
  Popup: PreviewCardPopup,
  Arrow: PreviewCardArrow,
};
