// Port of packages/react/src/utils/popups/popupPositioner.ts
//
// Solid: runs once.
// - `componentProps` is the Positioner's props object, read lazily; the element props are the rest
//   of it (`omit`). Its `ref` stays among them, so it reaches the element without `forwardedRef`
//   (upstream: `React.forwardRef`). `forwardedRef` is optional, for a ref held elsewhere.
// - `options` is read lazily: pass getters for `keepMounted` and `inert`. `options.positioning` and
//   `options.state` are read once and should be getter objects; their keys override the props
//   (and the shared state) as upstream's spreads do, `undefined` values included (`merge`).
// - `open` and `mounted` in the result are accessors; `positioning` is `useAnchorPositioning`'s
//   result (getters).
// - The state is a getter object, so upstream's memo over the part's state values is not needed.
// - `positionerElement` is published once the positioner's subtree has settled (see PORTING.md):
//   Solid runs the ref before the children exist, and readers such as `FloatingFocusManager` look
//   for the popup inside it. Upstream's ref runs in the commit, with the popup attached.
import { merge, omit, onSettled, untrack, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { ReactStore } from '../../base-utils/store';
import { useAnchorPositioning } from '../../internals/useAnchorPositioning';
import { POPUP_COLLISION_AVOIDANCE } from '../../internals/constants';
import type {
  Align,
  Side,
  UseAnchorPositioningParameters,
  UseAnchorPositioningReturnValue,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import type { AdaptiveOriginMiddleware } from './positioning/adaptiveOriginConstants';
import { usePositioner } from './positioning/usePositioner';
import type { PositioningInteractionStore } from './types';
import type { PopupStoreContext, PopupStoreSelectors, PopupStoreState } from './store';

/**
 * The state every popup Positioner shares.
 */
export interface PopupPositionerState {
  open: boolean;
  side: Side;
  align: Align;
  anchorHidden: boolean;
  instant: string | undefined;
}

type PopupPositionerStoreState = PopupStoreState<unknown> & {
  instantType: string | undefined;
  adaptiveOrigin: AdaptiveOriginMiddleware | undefined;
};

// Solid: a `Pick` of the members used, so stores with more state are accepted (see PORTING.md).
type PopupPositionerStore = Pick<
  ReactStore<
    PopupPositionerStoreState,
    PopupStoreContext<never>,
    PopupStoreSelectors & {
      instantType: (state: PopupPositionerStoreState) => string | undefined;
      adaptiveOrigin: (state: PopupPositionerStoreState) => AdaptiveOriginMiddleware | undefined;
    }
  >,
  'useState' | 'useStateSetter'
> &
  PositioningInteractionStore;

type Ref<T> = ((instance: T) => void) | { current: T | null } | null | undefined;

export interface UsePopupPositionerOptions<State extends PopupPositionerState> {
  /**
   * Solid: optional. The component's own `ref` is in its props and reaches the element with them.
   */
  forwardedRef?: Ref<HTMLDivElement>;
  /**
   * Whether the popup stays mounted while closed.
   */
  keepMounted: boolean;
  /**
   * Positioning parameters that replace the props, such as values derived from the popup's parent.
   */
  positioning?:
    | Partial<
        Omit<
          UseAnchorPositioningParameters,
          'interactionStore' | 'mounted' | 'keepMounted' | 'adaptiveOrigin'
        >
      >
    | undefined;
  /**
   * State that the part adds to or changes in the shared state.
   */
  state?: (Omit<State, keyof PopupPositionerState> & Partial<PopupPositionerState>) | undefined;
  /**
   * Whether the positioner ignores pointer events.
   * @default !open
   */
  inert?: boolean | undefined;
}

export interface UsePopupPositionerReturnValue {
  element: JSX.Element;
  positioning: UseAnchorPositioningReturnValue;
  open: Accessor<boolean>;
  mounted: Accessor<boolean>;
}

/**
 * Runs what every popup Positioner does: it positions the popup against its anchor, registers the
 * positioner element, and renders it with the shared state.
 * The part adds what is specific to its popup, such as a backdrop or a scroll lock.
 */
export function usePopupPositioner<State extends PopupPositionerState>(
  store: PopupPositionerStore,
  componentProps: BaseUIComponentProps<'div', State> & UseAnchorPositioningSharedParameters,
  options: UsePopupPositionerOptions<State>,
): UsePopupPositionerReturnValue {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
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
  );

  const { forwardedRef, positioning: positioningOverrides } = untrack(() => ({
    forwardedRef: options.forwardedRef,
    positioning: options.positioning,
  }));

  const open = store.useState('open');
  const mounted = store.useState('mounted');
  const transitionStatus = store.useState('transitionStatus');
  const instantType = store.useState('instantType');
  const adaptiveOrigin = store.useState('adaptiveOrigin');

  const positioning = useAnchorPositioning(
    merge(
      {
        get anchor() {
          return componentProps.anchor;
        },
        interactionStore: store,
        get positionMethod() {
          return componentProps.positionMethod;
        },
        get mounted() {
          return mounted();
        },
        get side() {
          return componentProps.side;
        },
        get sideOffset() {
          return componentProps.sideOffset;
        },
        get align() {
          return componentProps.align;
        },
        get alignOffset() {
          return componentProps.alignOffset;
        },
        get arrowPadding() {
          return componentProps.arrowPadding;
        },
        get collisionBoundary() {
          return componentProps.collisionBoundary;
        },
        get collisionPadding() {
          return componentProps.collisionPadding;
        },
        get sticky() {
          return componentProps.sticky;
        },
        get disableAnchorTracking() {
          return componentProps.disableAnchorTracking;
        },
        get keepMounted() {
          return options.keepMounted;
        },
        get collisionAvoidance() {
          return componentProps.collisionAvoidance ?? POPUP_COLLISION_AVOIDANCE;
        },
        get adaptiveOrigin() {
          return adaptiveOrigin() as UseAnchorPositioningParameters['adaptiveOrigin'];
        },
      },
      positioningOverrides,
    ) as UseAnchorPositioningParameters,
  );

  const partState = untrack(() => options.state);
  const state = merge(
    {
      get open() {
        return open();
      },
      get side() {
        return positioning.side;
      },
      get align() {
        return positioning.align;
      },
      get anchorHidden() {
        return positioning.anchorHidden;
      },
      get instant() {
        return instantType();
      },
    },
    partState,
  ) as State;

  const setPositionerElement = store.useStateSetter('positionerElement');
  let pendingPositionerElement: HTMLElement | null = null;
  let positionerSettled = false;
  onSettled(() => {
    positionerSettled = true;
    if (pendingPositionerElement) {
      setPositionerElement(pendingPositionerElement);
    }
  });
  const positionerElementRef = (element: HTMLElement | null) => {
    pendingPositionerElement = element;
    if (positionerSettled) {
      setPositionerElement(element);
    }
  };

  const element = usePositioner(componentProps, state, {
    get styles() {
      return positioning.positionerStyles;
    },
    get transitionStatus() {
      return transitionStatus();
    },
    props: elementProps,
    refs: [forwardedRef, positionerElementRef],
    get hidden() {
      return !mounted();
    },
    get inert() {
      return options.inert ?? !open();
    },
  });

  return { element, positioning, open, mounted };
}
