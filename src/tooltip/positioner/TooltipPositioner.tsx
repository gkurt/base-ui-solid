// Port of packages/react/src/tooltip/positioner/TooltipPositioner.tsx
//
// Solid: runs once.
// - Contexts are read where children are created, so the positioner context wraps the positioner's
//   `children` instead of the element `usePopupPositioner` returns, which creates its children as
//   it renders. The context value forwards to the positioning result through a signal, so parts
//   created before the result exists read placeholders until the next flush, and an arrow that
//   attached by then is handed to it.
// - `positionerElement` is cleared when the positioner unmounts (Solid never calls refs with
//   `null`).
// - The component's `ref` stays in its element props.
import { merge, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { useTooltipRootContext } from '../root/TooltipRootContext';
import { TooltipPositionerContext } from './TooltipPositionerContext';
import type {
  Side,
  Align,
  UseAnchorPositioningReturnValue,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import { useTooltipPortalContext } from '../portal/TooltipPortalContext';
import { usePopupPositioner } from '../../utils/popups/popupPositioner';

/**
 * Positions the tooltip against the trigger.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Tooltip](https://base-ui.com/react/components/tooltip)
 */
export function TooltipPositioner(componentProps: TooltipPositioner.Props): JSX.Element {
  const store = useTooltipRootContext();
  const keepMounted = useTooltipPortalContext();

  const open = store.useState('open');
  const trackCursorAxis = store.useState('trackCursorAxis');
  const disableHoverablePopup = store.useState('disableHoverablePopup');
  const instantType = store.useState('instantType');

  // Solid: see the file header.
  const [positioningResult, setPositioningResult] = signal<
    UseAnchorPositioningReturnValue | undefined
  >(undefined);
  let pendingArrowElement: Element | null = null;
  const positionerContext: TooltipPositionerContext = {
    get side() {
      return positioningResult()?.side ?? componentProps.side ?? 'top';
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

  const { element, positioning } = usePopupPositioner(
    store,
    merge(componentProps, {
      get children() {
        return (
          <TooltipPositionerContext value={positionerContext}>
            {componentProps.children}
          </TooltipPositionerContext>
        );
      },
    }) as TooltipPositioner.Props,
    {
      get keepMounted() {
        return keepMounted();
      },
      positioning: {
        get side() {
          return componentProps.side ?? 'top';
        },
      },
      state: {
        get instant() {
          return trackCursorAxis() !== 'none' ? 'tracking-cursor' : instantType();
        },
      },
      get inert() {
        return !open() || trackCursorAxis() === 'both' || disableHoverablePopup();
      },
    },
  );
  setPositioningResult(() => positioning);
  if (pendingArrowElement) {
    positioning.arrowRef(pendingArrowElement);
    pendingArrowElement = null;
  }

  // Solid: see the file header.
  onCleanup(() => {
    store.set('positionerElement', null);
  });

  return element;
}

export interface TooltipPositionerState {
  /**
   * Whether the tooltip is currently open.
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
   * Whether CSS transitions should be disabled.
   */
  instant: string | undefined;
}

export interface TooltipPositionerProps
  extends
    BaseUIComponentProps<'div', TooltipPositionerState>,
    Omit<UseAnchorPositioningSharedParameters, 'side'> {
  /**
   * Which side of the anchor element to align the popup against.
   * May automatically change to avoid collisions.
   * @default 'top'
   */
  side?: Side | undefined;
}

export namespace TooltipPositioner {
  export type State = TooltipPositionerState;
  export type Props = TooltipPositionerProps;
}
