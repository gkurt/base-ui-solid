// Port of packages/react/src/preview-card/positioner/PreviewCardPositioner.tsx
//
// Solid: runs once.
// - Contexts are read where children are created, so the positioner context and the popup tree node
//   wrap the positioner's `children` instead of the element `usePopupPositioner` returns, which creates its children as
//   it renders. The context value forwards to the positioning result through a signal, so parts
//   created before the result exists read placeholders until the next flush, and an arrow that
//   attached by then is handed to it.
// - `positionerElement` is cleared when the positioner unmounts (Solid never calls refs with
//   `null`).
// - The component's `ref` stays in its element props.
import { createEffect, merge, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { usePreviewCardRootContext } from '../root/PreviewCardContext';
import { PreviewCardPositionerContext } from './PreviewCardPositionerContext';
import { PopupTreeNode, useRegisterPopupNode } from '../../utils/popups/tree/PopupTree';
import type {
  Side,
  Align,
  UseAnchorPositioningReturnValue,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import { usePreviewCardPortalContext } from '../portal/PreviewCardPortalContext';
import { usePopupPositioner } from '../../utils/popups/popupPositioner';
import { createInlineMiddleware } from '../../utils/popups/inlineRect';

/**
 * Positions the popup against the trigger.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Preview Card](https://base-ui.com/react/components/preview-card)
 */
export function PreviewCardPositioner(componentProps: PreviewCardPositioner.Props): JSX.Element {
  const store = usePreviewCardRootContext();
  const keepMounted = usePreviewCardPortalContext();
  const nodeId = store.useState('popupNodeId');
  useRegisterPopupNode(nodeId);

  const inlineRectCoordsRef = store.context.inlineRectCoordsRef;

  // Solid: see the file header.
  const [positioningResult, setPositioningResult] = signal<
    UseAnchorPositioningReturnValue | undefined
  >(undefined);
  let pendingArrowElement: Element | null = null;
  const positionerContext: PreviewCardPositionerContext = {
    get side() {
      return positioningResult()?.side ?? componentProps.side ?? 'bottom';
    },
    get align() {
      return positioningResult()?.align ?? componentProps.align ?? 'center';
    },
    arrowRef(element) {
      const result = untrack(positioningResult);
      if (result) {
        result.arrowRef(element);
      } else {
        pendingArrowElement = element;
      }
    },
    get arrowUncentered() {
      return positioningResult()?.arrowUncentered ?? false;
    },
    get arrowStyles() {
      return positioningResult()?.arrowStyles ?? {};
    },
  };

  const { element, positioning, open, mounted } = usePopupPositioner(
    store,
    merge(componentProps, {
      get children() {
        return (
          <PreviewCardPositionerContext value={positionerContext}>
            <PopupTreeNode id={nodeId()}>{componentProps.children}</PopupTreeNode>
          </PreviewCardPositionerContext>
        );
      },
    }) as PreviewCardPositioner.Props,
    {
      get keepMounted() {
        return keepMounted();
      },
      positioning: {
        inline: createInlineMiddleware(inlineRectCoordsRef),
      },
    },
  );
  setPositioningResult(() => positioning);
  if (pendingArrowElement) {
    positioning.arrowRef(pendingArrowElement);
    pendingArrowElement = null;
  }
  const updatePosition = positioning.update;

  createEffect(
    () => [open(), mounted()] as const,
    ([isOpen, isMounted]) => {
      if (isOpen && isMounted) {
        updatePosition();
      }
    },
  );

  // Solid: see the file header.
  onCleanup(() => {
    store.set('positionerElement', null);
  });

  return element;
}

export interface PreviewCardPositionerState {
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
   * Whether the anchor element is hidden.
   */
  anchorHidden: boolean;
  /**
   * Whether transitions should be skipped.
   */
  instant: 'dismiss' | 'focus' | undefined;
}

export interface PreviewCardPositionerProps
  extends
    UseAnchorPositioningSharedParameters,
    BaseUIComponentProps<'div', PreviewCardPositionerState> {}

export namespace PreviewCardPositioner {
  export type State = PreviewCardPositionerState;
  export type Props = PreviewCardPositionerProps;
}
