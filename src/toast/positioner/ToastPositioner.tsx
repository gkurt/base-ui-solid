// Port of packages/react/src/toast/positioner/ToastPositioner.tsx
// Solid: runs once.
// - Upstream's destructuring defaults (`anchor = positionerProps.anchor`, ...) are getters that
//   fall back to `toast.positionerProps` while the prop is `undefined`.
// - `positionerElement` is published with `createElementRef` (after mount), not from the ref.
// - The context value forwards to the positioning result through getters, and the element is
//   rendered inside the provider so its children resolve the context.
// - The component's `ref` stays in its element props.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { isElement } from '@floating-ui/utils/dom';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { createElementRef } from '../../base-utils/signal';
import { useAnchorPositioning } from '../../internals/useAnchorPositioning';
import type {
  Side,
  Align,
  UseAnchorPositioningParameters,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import { POPUP_COLLISION_AVOIDANCE } from '../../internals/constants';
import { ToastPositionerContext } from './ToastPositionerContext';
import { useFloatingRootStore } from '../../utils/popups/floating-root/useFloatingRootStore';
import { NOOP } from '../../internals/noop';
import type { ToastObject } from '../useToastManager';
import { useToastProviderContext } from '../provider/ToastProviderContext';
import { usePositioner } from '../../utils/popups/positioning/usePositioner';
import * as ToastRootCssVars from '../root/ToastRootCssVars';
import { useSelection } from '../../base-utils/store/useStore';

const POSITIONING_KEYS = [
  'anchor',
  'positionMethod',
  'side',
  'align',
  'sideOffset',
  'alignOffset',
  'collisionBoundary',
  'collisionPadding',
  'arrowPadding',
  'sticky',
  'disableAnchorTracking',
  'collisionAvoidance',
] as const;

/**
 * Positions the toast against the anchor.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Toast](https://base-ui.com/react/components/toast)
 */
export function ToastPositioner(componentProps: ToastPositioner.Props): JSX.Element {
  const elementProps = omit(componentProps, 'toast', 'render', 'class', 'style', ...POSITIONING_KEYS);

  const store = useToastProviderContext();

  const toast = () => componentProps.toast;

  const positionerProps = () =>
    (toast().positionerProps ?? EMPTY_OBJECT) as NonNullable<ToastObject<any>['positionerProps']>;

  function prop<Key extends (typeof POSITIONING_KEYS)[number]>(key: Key) {
    const value = componentProps[key];
    return (value === undefined ? positionerProps()[key] : value) as ToastPositioner.Props[Key];
  }

  const positionerElementRef = createElementRef<HTMLDivElement>();
  const positionerElement = positionerElementRef.el;

  const domIndex = useSelection(() => store.select('toastIndex', toast().id));
  const visibleIndex = useSelection(() => store.select('toastVisibleIndex', toast().id));

  const anchor = () => {
    const anchorProp = prop('anchor');
    return isElement(anchorProp) ? anchorProp : null;
  };

  const floatingRootStore = useFloatingRootStore({
    open: true,
    onOpenChange: NOOP,
    elements: {
      get positionerElement() {
        return positionerElement() ?? null;
      },
      get anchor() {
        return anchor();
      },
    },
  });

  const positioning = useAnchorPositioning({
    get anchor() {
      return anchor();
    },
    get positionMethod() {
      return prop('positionMethod');
    },
    interactionStore: floatingRootStore,
    mounted: true,
    get side() {
      return prop('side') ?? 'top';
    },
    get sideOffset() {
      return prop('sideOffset');
    },
    get align() {
      return prop('align') ?? 'center';
    },
    get alignOffset() {
      return prop('alignOffset');
    },
    get collisionBoundary() {
      return prop('collisionBoundary');
    },
    get collisionPadding() {
      return prop('collisionPadding');
    },
    get sticky() {
      return prop('sticky');
    },
    get arrowPadding() {
      return prop('arrowPadding');
    },
    get disableAnchorTracking() {
      return prop('disableAnchorTracking');
    },
    keepMounted: true,
    get collisionAvoidance() {
      return prop('collisionAvoidance') ?? POPUP_COLLISION_AVOIDANCE;
    },
  } as UseAnchorPositioningParameters);

  const state: ToastPositionerState = {
    get side() {
      return positioning.side;
    },
    get align() {
      return positioning.align;
    },
    get anchorHidden() {
      return positioning.anchorHidden;
    },
  };

  const contextValue: ToastPositionerContext = {
    get side() {
      return positioning.side;
    },
    get align() {
      return positioning.align;
    },
    arrowRef: positioning.arrowRef,
    get arrowUncentered() {
      return positioning.arrowUncentered;
    },
    get arrowStyles() {
      return positioning.arrowStyles;
    },
  };

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    usePositioner(componentProps, state, {
      get styles() {
        return {
          ...positioning.positionerStyles,
          [ToastRootCssVars.index as string]: String(
            toast().transitionStatus === 'ending' ? domIndex() : visibleIndex(),
          ),
        } as JSX.CSSProperties;
      },
      get transitionStatus() {
        return toast().transitionStatus;
      },
      props: elementProps,
      refs: [positionerElementRef.ref],
    });

  return <ToastPositionerContext value={contextValue}>{renderElement()}</ToastPositionerContext>;
}

export interface ToastPositionerState {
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
}

export interface ToastPositionerProps
  extends
    BaseUIComponentProps<'div', ToastPositionerState>,
    Omit<UseAnchorPositioningSharedParameters, 'side' | 'anchor'> {
  /**
   * An element to position the toast against.
   */
  anchor?: Element | null | undefined;
  /**
   * Which side of the anchor element to align the toast against.
   * May automatically change to avoid collisions.
   * @default 'top'
   */
  side?: Side | undefined;
  /**
   * The toast object associated with the positioner.
   */
  toast: ToastObject<any>;
}

export namespace ToastPositioner {
  export type State = ToastPositionerState;
  export type Props = ToastPositionerProps;
}
