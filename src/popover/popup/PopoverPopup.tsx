// Port of packages/react/src/popover/popup/PopoverPopup.tsx
//
// Solid: runs once; props, context and store values are read lazily (getters and accessors).
// - The element is created inside the close-part provider, so `Popover.Close` in its children
//   registers with it.
// - `popupRef` and `popupElement` are cleared when the popup unmounts (Solid never calls refs with
//   `null`).
// - The component's `ref` stays in its element props.
import { omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { isHTMLElement } from '@floating-ui/utils/dom';
import { FloatingFocusManager } from '../../utils/popups/focus/FloatingFocusManager';
import { useHoverPopupInteraction } from '../../utils/popups/interactions/useHoverPopupInteraction';
import { usePopoverRootContext } from '../root/PopoverRootContext';
import { usePopoverPositionerContext } from '../positioner/PopoverPositionerContext';
import type { Side, Align } from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useRenderElement } from '../../internals/useRenderElement';
import { COMPOSITE_KEYS } from '../../internals/composite/composite';
import { useToolbarRootContext } from '../../toolbar/root/ToolbarRootContext';
import { getDisabledMountTransitionStyles } from '../../internals/getDisabledMountTransitionStyles';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { ClosePartContext } from '../utils/closePart';
import {
  FOCUSABLE_POPUP_PROPS,
  createDefaultInitialFocus,
} from '../../utils/popups/popupStoreUtils';

/**
 * A container for the popover contents.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Popover](https://base-ui.com/react/components/popover)
 */
export function PopoverPopup(componentProps: PopoverPopup.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'initialFocus',
    'finalFocus',
    'id',
  );

  const store = usePopoverRootContext();

  const positioner = usePopoverPositionerContext();
  const insideToolbar = useToolbarRootContext(true) != null;

  // Close parts count in the store, where the focus manager below and the trigger's focus guards
  // both derive whether focus is trapped.
  function unregisterClosePart() {
    store.set('closePartCount', store.state.closePartCount - 1);
  }
  function registerClosePart() {
    store.set('closePartCount', store.state.closePartCount + 1);
    return unregisterClosePart;
  }

  const open = store.useState('open');
  const openMethod = store.useState('openMethod');
  const instantType = store.useState('instantType');
  const transitionStatus = store.useState('transitionStatus');
  const popupProps = store.useState('popupProps');
  const titleId = store.useState('titleElementId');
  const descriptionId = store.useState('descriptionElementId');
  const mounted = store.useState('mounted');
  const isFocusManagerModal = store.useState('isFocusManagerModal');
  const isFocusManagerSuspended = store.useState('isFocusManagerSuspended');
  const activeTriggerElement = store.useState('activeTriggerElement');
  const defaultPopupId = store.useState('defaultPopupId');
  const disabled = store.useState('disabled');
  const openOnHover = store.useState('openOnHover');
  const closeDelay = store.useState('closeDelay');

  useOpenChangeComplete({
    get open() {
      return open();
    },
    ref: store.context.popupRef,
    onComplete() {
      if (untrack(open)) {
        store.context.onOpenChangeComplete?.(true);
      }
    },
  });

  useHoverPopupInteraction(store, {
    get enabled() {
      return openOnHover() && !disabled();
    },
    get closeDelay() {
      return closeDelay();
    },
  });

  const defaultInitialFocus = createDefaultInitialFocus(store.context.popupRef);
  const resolvedInitialFocus = () =>
    componentProps.initialFocus === undefined ? defaultInitialFocus : componentProps.initialFocus;

  const setPopupElement = store.useStateSetter('popupElement');

  // Solid: clears what the ref set (upstream: the ref is called with `null`).
  let popupElement: HTMLElement | null = null;
  onCleanup(() => {
    if (store.context.popupRef.current === popupElement) {
      store.context.popupRef.current = null;
    }
    if (store.state.popupElement === popupElement) {
      setPopupElement(null);
    }
  });

  const state: PopoverPopupState = {
    get open() {
      return open();
    },
    get side() {
      return positioner.side;
    },
    get align() {
      return positioner.align;
    },
    get instant() {
      return instantType();
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  return (
    <FloatingFocusManager
      store={store}
      openInteractionType={openMethod()}
      modal={isFocusManagerModal()}
      disabled={!mounted() || isFocusManagerSuspended()}
      initialFocus={resolvedInitialFocus()}
      returnFocus={componentProps.finalFocus}
      restoreFocus="popup"
      getInsideElements={() => [store.context.beforeTriggerFocusGuardRef.current]}
      previousFocusableElement={
        isHTMLElement(activeTriggerElement())
          ? (activeTriggerElement() as HTMLElement)
          : undefined
      }
      nextFocusableElement={store.context.triggerFocusTargetRef}
      beforeContentFocusGuardRef={store.context.beforeContentFocusGuardRef}
    >
      <ClosePartContext value={registerClosePart}>
        {useRenderElement('div', componentProps, {
          state,
          ref: [
            (element: HTMLDivElement) => {
              popupElement = element;
              store.context.popupRef.current = element;
            },
            setPopupElement,
          ],
          props: [
            createLiveProps(() => popupProps() as Record<string, any>),
            {
              get id() {
                return componentProps.id ?? defaultPopupId();
              },
              role: 'dialog',
              ...FOCUSABLE_POPUP_PROPS,
              get 'aria-labelledby'() {
                return titleId();
              },
              get 'aria-describedby'() {
                return descriptionId();
              },
              onKeyDown(event: KeyboardEvent) {
                // A portal `container` inside the toolbar puts the popup in its DOM, where the toolbar
                // can't tell the popup's keys apart from its own.
                if (insideToolbar && COMPOSITE_KEYS.has(event.key)) {
                  event.stopPropagation();
                }
              },
            },
            createLiveProps(() => getDisabledMountTransitionStyles(transitionStatus())),
            elementProps,
          ],
          stateAttributesMapping: popupTransitionStateMapping,
        })}
      </ClosePartContext>
    </FloatingFocusManager>
  );
}

export interface PopoverPopupState {
  /**
   * Whether the popover is currently open.
   */
  open: boolean;
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side;
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * Whether transitions should be skipped.
   */
  instant: 'dismiss' | 'click' | 'focus' | 'trigger-change' | undefined;
}

export interface PopoverPopupProps extends BaseUIComponentProps<'div', PopoverPopupState> {
  /**
   * Determines the element to focus when the popover is opened.
   * By default, focus moves to the first tabbable element inside the popup, except when the popover
   * is opened by touch — then the popup itself is focused to avoid opening the virtual keyboard.
   *
   * - `false`: Do not move focus.
   * - `true`: Move focus based on the default behavior (first tabbable element or popup).
   * - `RefObject`: Move focus to the ref element.
   * - `function`: Called with the interaction type (`mouse`, `touch`, `pen`, or `keyboard`).
   *   Return an element to focus, `true` to use the default behavior, `null` to fall back to the default behavior, or `false`/`undefined` to do nothing.
   */
  initialFocus?:
    | boolean
    | { current: HTMLElement | null }
    | ((openType: InteractionType) => void | boolean | HTMLElement | null)
    | undefined;
  /**
   * Determines the element to focus when the popover is closed.
   *
   * - `false`: Do not move focus.
   * - `true`: Move focus based on the default behavior (trigger or previously focused element).
   * - `RefObject`: Move focus to the ref element.
   * - `function`: Called with the interaction type (`mouse`, `touch`, `pen`, or `keyboard`).
   *   Return an element to focus, `true` to use the default behavior, `null` to fall back to the default behavior, or `false`/`undefined` to do nothing.
   */
  finalFocus?:
    | boolean
    | { current: HTMLElement | null }
    | ((closeType: InteractionType) => void | boolean | HTMLElement | null)
    | undefined;
}

export namespace PopoverPopup {
  export type State = PopoverPopupState;
  export type Props = PopoverPopupProps;
}

