// Port of packages/react/src/dialog/popup/DialogPopup.tsx
//
// Solid: a plain function component; the component's `ref` stays in the element props. Store reads
// are accessors and the state is a getter object. Solid never calls refs with `null`, so the popup
// clears `popupRef` and `popupElement` in `onCleanup` when it unmounts.
import { omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { FloatingFocusManager } from '../../utils/popups/focus/FloatingFocusManager';
import { useDialogRootContext } from '../root/DialogRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useDialogPortalContext } from '../portal/DialogPortalContext';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useDialogPopupKeyDown } from './useDialogPopupKeyDown';
import {
  FOCUSABLE_POPUP_PROPS,
  createDefaultInitialFocus,
} from '../../utils/popups/popupStoreUtils';
import * as DialogPopupCssVars from './DialogPopupCssVars';
import { dialogStateAttributesMapping } from '../utils/stateAttributesMapping';

/**
 * A container for the dialog contents.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Dialog](https://base-ui.com/react/components/dialog)
 */
export function DialogPopup(componentProps: DialogPopup.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'finalFocus',
    'initialFocus',
    'id',
  );

  const store = useDialogRootContext();
  const onKeyDown = useDialogPopupKeyDown();

  const descriptionElementId = store.useState('descriptionElementId');
  const disablePointerDismissal = store.useState('disablePointerDismissal');
  const rootPopupProps = store.useState('popupProps');
  const modal = store.useState('modal');
  const mounted = store.useState('mounted');
  const nested = store.useState('nested');
  const nestedOpenDialogCount = store.useState('nestedOpenDialogCount');
  const open = store.useState('open');
  const openMethod = store.useState('openMethod');
  const titleElementId = store.useState('titleElementId');
  const transitionStatus = store.useState('transitionStatus');
  const role = store.useState('role');
  const defaultPopupId = store.useState('defaultPopupId');

  useDialogPortalContext();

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

  const defaultInitialFocus = createDefaultInitialFocus(store.context.popupRef);
  const resolvedInitialFocus = () =>
    componentProps.initialFocus === undefined ? defaultInitialFocus : componentProps.initialFocus;

  const nestedDialogOpen = () => nestedOpenDialogCount() > 0;

  const setPopupElement = store.useStateSetter('popupElement');

  // Solid: refs are never called with `null` (see the file header).
  let popupElement: HTMLElement | null = null;
  onCleanup(() => {
    if (store.context.popupRef.current === popupElement) {
      store.context.popupRef.current = null;
    }
    if (store.state.popupElement === popupElement) {
      setPopupElement(null);
    }
  });

  const state: DialogPopupState = {
    get open() {
      return open();
    },
    get nested() {
      return nested();
    },
    get transitionStatus() {
      return transitionStatus();
    },
    get nestedDialogOpen() {
      return nestedDialogOpen();
    },
  };

  const element = useRenderElement('div', componentProps, {
    state,
    props: [
      createLiveProps(() => rootPopupProps() as Record<string, any>),
      {
        get id() {
          return componentProps.id ?? defaultPopupId();
        },
        get 'aria-labelledby'() {
          return titleElementId();
        },
        get 'aria-describedby'() {
          return descriptionElementId();
        },
        get role() {
          return role();
        },
        ...FOCUSABLE_POPUP_PROPS,
        get hidden() {
          return !mounted();
        },
        onKeyDown,
        get style() {
          return {
            [DialogPopupCssVars.nestedDialogs]: nestedOpenDialogCount(),
          } as JSX.CSSProperties;
        },
      },
      elementProps,
    ],
    ref: [
      store.context.popupRef,
      (node: HTMLElement) => {
        popupElement = node;
      },
      setPopupElement,
    ],
    stateAttributesMapping: dialogStateAttributesMapping,
  });

  return (
    <FloatingFocusManager
      store={store}
      openInteractionType={openMethod()}
      disabled={!mounted()}
      closeOnFocusOut={!disablePointerDismissal()}
      initialFocus={resolvedInitialFocus()}
      returnFocus={componentProps.finalFocus}
      modal={modal() !== false}
      restoreFocus="popup"
    >
      {element}
    </FloatingFocusManager>
  );
}

export interface DialogPopupProps extends BaseUIComponentProps<'div', DialogPopupState> {
  /**
   * Determines the element to focus when the dialog is opened.
   * By default, focus moves to the first tabbable element inside the popup, except when the dialog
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
    | ((openType: InteractionType) => boolean | HTMLElement | null | void)
    | undefined;
  /**
   * Determines the element to focus when the dialog is closed.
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
    | ((closeType: InteractionType) => boolean | HTMLElement | null | void)
    | undefined;
}

export interface DialogPopupState {
  /**
   * Whether the dialog is currently open.
   */
  open: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * Whether the dialog is nested within a parent dialog.
   */
  nested: boolean;
  /**
   * Whether the dialog has nested dialogs open.
   */
  nestedDialogOpen: boolean;
}

export namespace DialogPopup {
  export type Props = DialogPopupProps;
  export type State = DialogPopupState;
}
