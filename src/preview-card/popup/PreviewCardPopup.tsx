// Port of packages/react/src/preview-card/popup/PreviewCardPopup.tsx
// Solid: runs once; store and context values are read lazily (accessors and getters).
// `popupRef` and `popupElement` are cleared when the popup unmounts (Solid never calls refs with
// `null`). The component's `ref` stays in its element props.
import { omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { usePreviewCardRootContext } from '../root/PreviewCardContext';
import { usePreviewCardPositionerContext } from '../positioner/PreviewCardPositionerContext';
import type { BaseUIComponentProps } from '../../internals/types';
import type { Align, Side } from '../../internals/useAnchorPositioning';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useRenderElement } from '../../internals/useRenderElement';
import { getDisabledMountTransitionStyles } from '../../internals/getDisabledMountTransitionStyles';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useHoverPopupInteraction } from '../../utils/popups/interactions/useHoverPopupInteraction';
import { FOCUSABLE_POPUP_PROPS } from '../../utils/popups/popupStoreUtils';

/**
 * A container for the preview card contents.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Preview Card](https://base-ui.com/react/components/preview-card)
 */
export function PreviewCardPopup(componentProps: PreviewCardPopup.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const store = usePreviewCardRootContext();
  const positioner = usePreviewCardPositionerContext();

  const open = store.useState('open');
  const instantType = store.useState('instantType');
  const transitionStatus = store.useState('transitionStatus');
  const popupProps = store.useState('popupProps');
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
    get closeDelay() {
      return closeDelay();
    },
  });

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

  const state: PreviewCardPopupState = {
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

  const element = useRenderElement('div', componentProps, {
    state,
    ref: [
      (element: HTMLDivElement) => {
        popupElement = element;
        store.context.popupRef.current = element;
      },
      setPopupElement,
    ],
    props: [
      FOCUSABLE_POPUP_PROPS,
      createLiveProps(() => popupProps() as Record<string, any>),
      createLiveProps(() => getDisabledMountTransitionStyles(transitionStatus())),
      elementProps,
    ],
    stateAttributesMapping: popupTransitionStateMapping,
  });

  return element;
}

export interface PreviewCardPopupState {
  /**
   * Whether the preview card is currently open.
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
   * Whether transitions should be skipped.
   */
  instant: 'dismiss' | 'focus' | undefined;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface PreviewCardPopupProps extends BaseUIComponentProps<'div', PreviewCardPopupState> {}

export namespace PreviewCardPopup {
  export type State = PreviewCardPopupState;
  export type Props = PreviewCardPopupProps;
}
