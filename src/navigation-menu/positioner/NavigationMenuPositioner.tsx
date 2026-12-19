// Port of packages/react/src/navigation-menu/positioner/NavigationMenuPositioner.tsx
//
// Solid: runs once.
// - Props are read lazily (getters into `useAnchorPositioning`). The interaction store is the
//   active trigger's once one is active, so it is passed as a getter (`useAnchorPositioning`
//   reads it lazily).
// - The context value reads through to the positioning result's getters. The element is created
//   inside the provider so the popup and arrow read it (see PORTING.md).
// - `positionerElement` is cleared when the positioner unmounts (Solid never calls refs with
//   `null`); so are the popup-size hook's positioner element.
// - `ReactDOM.flushSync(fn)` becomes `fn(); flush()`.
// - The component's `ref` stays in its element props.
import { createEffect, flush, merge, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import { mergeCleanups } from '../../base-utils/mergeCleanups';
import { ownerWindow } from '../../base-utils/owner';
import { useTimeout } from '../../base-utils/useTimeout';
import { signal } from '../../base-utils/signal';
import {
  disableFocusInside,
  enableFocusInside,
  isOutsideEvent,
} from '../../utils/popups/focus/tabbable';
import type { BaseUIComponentProps } from '../../internals/types';
import {
  useNavigationMenuRootContext,
  useNavigationMenuTreeContext,
} from '../root/NavigationMenuRootContext';
import { useNavigationMenuPortalContext } from '../portal/NavigationMenuPortalContext';
import type {
  Align,
  Side,
  UseAnchorPositioningParameters,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import { useAnchorPositioning } from '../../internals/useAnchorPositioning';
import { useFloatingRootStore } from '../../utils/popups/floating-root/useFloatingRootStore';
import type { FloatingRootStore } from '../../utils/popups/floating-root/FloatingRootStore';
import { NavigationMenuPositionerContext } from './NavigationMenuPositionerContext';
import { DROPDOWN_COLLISION_AVOIDANCE, POPUP_COLLISION_AVOIDANCE } from '../../internals/constants';
import { adaptiveOrigin } from '../../utils/popups/positioning/adaptiveOriginMiddleware';
import { usePositioner } from '../../utils/popups/positioning/usePositioner';
import { useNavigationMenuPopupSize } from '../popup/useNavigationMenuPopupSize';

/**
 * Positions the navigation menu against the currently active trigger.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuPositioner(
  componentProps: NavigationMenuPositioner.Props,
): JSX.Element {
  const rootContext = useNavigationMenuRootContext();

  const elementProps = omit(
    componentProps,
    'class',
    'render',
    'anchor',
    'positionMethod',
    'side',
    'align',
    'sideOffset',
    'alignOffset',
    'collisionBoundary',
    'collisionPadding',
    'collisionAvoidance',
    'arrowPadding',
    'sticky',
    'disableAnchorTracking',
    'style',
  );

  const keepMounted = useNavigationMenuPortalContext();
  const nodeId = useNavigationMenuTreeContext();

  const initialInstantTimeout = useTimeout();
  const resizeTimeout = useTimeout();

  // When the menu is initially open, disable the positioner's transition for one frame
  // so a default value does not animate in from the unpositioned portal state.
  const initiallyOpen = untrack(() => rootContext.open);
  const [instant, setInstant] = signal(initiallyOpen);
  const needsInitialInstantResetRef = { current: initiallyOpen };

  // https://codesandbox.io/s/tabbable-portal-f4tng?file=/src/TabbablePortal.tsx
  createEffect(
    () => rootContext.positionerElement,
    (positionerElement) => {
      if (!positionerElement) {
        return undefined;
      }

      // Make sure elements inside the portal element are tabbable only when the
      // portal has already been focused, either by tabbing into a focus trap
      // element outside or using the mouse.
      function onFocus(event: FocusEvent) {
        if (positionerElement && isOutsideEvent(event)) {
          const manageFocus = event.type === 'focusin' ? enableFocusInside : disableFocusInside;
          manageFocus(positionerElement);
        }
      }

      // Listen to the event on the capture phase so they run before the focus
      // trap elements onFocus prop is called.
      return mergeCleanups(
        addEventListener(positionerElement, 'focusin', onFocus, true),
        addEventListener(positionerElement, 'focusout', onFocus, true),
      );
    },
  );

  // The active trigger supplies the root store after the positioner has already rendered.
  const fallbackRootStore = useFloatingRootStore({
    get open() {
      return keepMounted() ? rootContext.mounted : undefined;
    },
    nodeId,
  });
  const interactionStore = (): FloatingRootStore =>
    rootContext.floatingRootStore || fallbackRootStore;

  const domReference = () => interactionStore().select('anchorElement');

  const positioning = useAnchorPositioning({
    get anchor() {
      return componentProps.anchor ?? domReference();
    },
    get positionMethod() {
      return componentProps.positionMethod;
    },
    get mounted() {
      return rootContext.mounted;
    },
    get side() {
      return componentProps.side ?? 'bottom';
    },
    get sideOffset() {
      return componentProps.sideOffset;
    },
    get align() {
      return componentProps.align ?? 'center';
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
      return keepMounted();
    },
    get interactionStore() {
      return interactionStore();
    },
    get collisionAvoidance() {
      return (
        componentProps.collisionAvoidance ??
        (rootContext.nested ? POPUP_COLLISION_AVOIDANCE : DROPDOWN_COLLISION_AVOIDANCE)
      );
    },
    shift: { rootBoundary: 'layoutViewport' },
    // Allows the menu to remain anchored without wobbling while its size
    // and position transition simultaneously when side=top or side=left.
    adaptiveOrigin,
  } as UseAnchorPositioningParameters);

  // Owns the size variables of the positioner and the popup inside it.
  const popupSize = useNavigationMenuPopupSize({
    get open() {
      return rootContext.open;
    },
    get value() {
      return rootContext.value;
    },
    get mounted() {
      return rootContext.mounted;
    },
    get transitionStatus() {
      return rootContext.transitionStatus;
    },
    contentRef: rootContext.currentContentRef,
  });

  const positionerContextValue: NavigationMenuPositionerContext = merge(positioning, {
    popupSizeRef: popupSize.popupRef,
  }) as NavigationMenuPositionerContext;

  const state: NavigationMenuPositionerState = {
    get open() {
      return rootContext.open;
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
      return instant();
    },
  };

  createEffect(
    () => [rootContext.open, rootContext.positionerElement] as const,
    ([open, positionerElement]) => {
      if (!open) {
        return undefined;
      }

      if (needsInitialInstantResetRef.current) {
        initialInstantTimeout.start(0, () => {
          needsInitialInstantResetRef.current = false;

          if (!resizeTimeout.isStarted()) {
            setInstant(false);
          }
        });
      }

      function handleResize() {
        setInstant(true);
        flush();

        resizeTimeout.start(100, () => {
          setInstant(false);
        });
      }

      const win = ownerWindow(positionerElement);
      return addEventListener(win, 'resize', handleResize);
    },
  );

  // Solid: see the file header.
  onCleanup(() => {
    rootContext.setPositionerElement(null);
    popupSize.positionerRef(null);
  });

  return (
    <NavigationMenuPositionerContext value={positionerContextValue}>
      {untrack(() =>
        usePositioner(componentProps, state, {
          get styles() {
            return positioning.positionerStyles;
          },
          get transitionStatus() {
            return rootContext.transitionStatus;
          },
          props: elementProps,
          refs: [
            (element: HTMLDivElement) => {
              rootContext.setPositionerElement(element);
            },
            popupSize.positionerRef as (element: HTMLDivElement) => void,
          ],
          get hidden() {
            return !rootContext.mounted;
          },
          get inert() {
            return !rootContext.open;
          },
        }),
      )}
    </NavigationMenuPositionerContext>
  );
}

export interface NavigationMenuPositionerState {
  /**
   * Whether the navigation menu is currently open.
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
  instant: boolean;
}

export interface NavigationMenuPositionerProps
  extends
    UseAnchorPositioningSharedParameters,
    BaseUIComponentProps<'div', NavigationMenuPositionerState> {}

export namespace NavigationMenuPositioner {
  export type State = NavigationMenuPositionerState;
  export type Props = NavigationMenuPositionerProps;
}
