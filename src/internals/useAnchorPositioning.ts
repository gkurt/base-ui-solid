// Port of packages/react/src/internals/useAnchorPositioning.ts
//
// Solid: runs once.
// - `params` is read lazily, so pass getters for values that change (a Positioner passes its props).
//   `interactionStore` is read lazily too: Navigation Menu positions against the active trigger's
//   store, which changes while the positioner stays mounted (upstream re-renders with it).
// - The return value's fields that upstream recomputes on every render are getters
//   (`positionerStyles`, `arrowStyles`, `arrowUncentered`, `side`, `align`, `physicalSide`,
//   `anchorHidden`, `isPositioned`); `arrowRef`, `refs`, `context` and `update` are stable.
// - The middleware array is a memo over the values upstream lists as dependencies (it is rebuilt
//   when they change, which is when react-dom's `deepEqual` would see new options). The deps
//   arguments of react-dom's middleware wrappers are dropped: `@floating-ui/dom`'s take none.
// - Styles are `JSX.CSSProperties`: kebab-case names and explicit `px` units.
// - `useValueAsRef` becomes `latest`, whose getter reads the params untracked.
// - `mountPlacement` is a memo over the rendered placement (see where it is defined), where upstream
//   sets state from a layout effect and resets it during render once the popup unmounts.
// - Solid never calls refs with `null`: a component that renders the arrow calls
//   `arrowRef(null)` when the arrow unmounts.
import { createEffect, createMemo, createSignal, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  evaluate,
  getSide,
  getAlignment,
  getAlignmentAxis,
  getPaddingObject,
  getSideAxis,
} from '@floating-ui/utils';
import type { Rect } from '@floating-ui/utils';
import { ownerWindow } from '../base-utils/owner';
import { autoUpdate, flip, limitShift, offset, shift as floatingShift, size } from '@floating-ui/dom';
import type {
  Placement,
  VirtualElement,
  Padding,
  Side as PhysicalSide,
  MiddlewareState,
  AutoUpdateOptions,
  Middleware,
} from '@floating-ui/dom';
import type {
  UseFloatingOptions,
  UseFloatingReturn,
  PositioningInteractionStore,
  PopupPositioningContext,
} from '../utils/popups/types';
import { useBaseUIFloating } from '../utils/popups/positioning/useFloating';
import { useDirection } from './direction-context/DirectionContext';
import { arrow } from '../utils/popups/positioning/arrow';
import { hide } from '../utils/popups/positioning/hideMiddleware';
import * as CommonPositionerCssVars from '../utils/popups/positioning/CommonPositionerCssVars';

export { useFloatingRootStore } from '../utils/popups/floating-root/useFloatingRootStore';
export type { UseFloatingRootStoreOptions } from '../utils/popups/floating-root/useFloatingRootStore';
export type { FloatingRootStore } from '../utils/popups/floating-root/FloatingRootStore';
export type { PositioningInteractionStore } from '../utils/popups/types';

const AVAILABLE_WIDTH_VAR = CommonPositionerCssVars.availableWidth;
const AVAILABLE_HEIGHT_VAR = CommonPositionerCssVars.availableHeight;

function getLogicalSide(sideParam: Side, renderedSide: PhysicalSide, isRtl: boolean): Side {
  if (
    (sideParam === 'inline-start' || sideParam === 'inline-end') &&
    (renderedSide === 'right' || renderedSide === 'left')
  ) {
    return (renderedSide === 'right') === isRtl ? 'inline-start' : 'inline-end';
  }
  return renderedSide;
}

function getPhysicalSide(side: Side, isRtl: boolean): PhysicalSide {
  if (side === 'inline-start') {
    return isRtl ? 'right' : 'left';
  }
  if (side === 'inline-end') {
    return isRtl ? 'left' : 'right';
  }
  return side;
}

function getOffsetData(state: MiddlewareState, sideParam: Side, isRtl: boolean) {
  const { rects, placement } = state;
  const data = {
    side: getLogicalSide(sideParam, getSide(placement), isRtl),
    align: getAlignment(placement) || 'center',
    anchor: { width: rects.reference.width, height: rects.reference.height },
    positioner: { width: rects.floating.width, height: rects.floating.height },
  } as const;
  return data;
}

/**
 * Solid-only: `JSX.CSSProperties` needs explicit units where React adds `px` to numbers.
 */
function toPx(value: number | string | undefined): string | undefined {
  return typeof value === 'number' ? `${value}px` : value;
}

export type Side = 'top' | 'bottom' | 'left' | 'right' | 'inline-end' | 'inline-start';
export type Align = 'start' | 'center' | 'end';
export type Boundary = 'clipping-ancestors' | Element | Element[] | Rect;
export type OffsetFunction = (data: {
  side: Side;
  align: Align;
  anchor: { width: number; height: number };
  positioner: { width: number; height: number };
}) => number;

interface SideFlipMode {
  /**
   * How to avoid collisions on the side axis.
   * - `'flip'`: If there is not enough space, place the popup on the opposite side.
   * - `'none'`: Keep the preferred side even if it overflows.
   */
  side?: 'flip' | 'none' | undefined;
  /**
   * How to avoid collisions on the align axis.
   * - `'flip'`: If there is not enough space, swap `'start'` and `'end'` alignment.
   * - `'shift'`: Keep the alignment and shift the popup to fit within the boundary.
   * - `'none'`: Keep the preferred alignment even if it overflows.
   */
  align?: 'flip' | 'shift' | 'none' | undefined;
  /**
   * If both sides on the preferred axis do not fit, determines whether to fallback
   * to a side on the perpendicular axis and which logical side to prefer.
   * - `'start'`: Prefer the logical start side on the perpendicular axis.
   * - `'end'`: Prefer the logical end side on the perpendicular axis.
   * - `'none'`: Do not fallback to the perpendicular axis.
   */
  fallbackAxisSide?: 'start' | 'end' | 'none' | undefined;
}

interface SideShiftMode {
  /**
   * How to avoid collisions on the side axis.
   * - `'shift'`: Keep the preferred side and shift the popup to fit within the boundary.
   * - `'none'`: Keep the preferred side even if it overflows.
   */
  side?: 'shift' | 'none' | undefined;
  /**
   * How to avoid collisions on the align axis.
   * - `'shift'`: Keep the alignment and shift the popup to fit within the boundary.
   * - `'none'`: Keep the preferred alignment even if it overflows.
   */
  align?: 'shift' | 'none' | undefined;
  /**
   * If both sides on the preferred axis do not fit, determines whether to fallback
   * to a side on the perpendicular axis and which logical side to prefer.
   * - `'start'`: Prefer the logical start side on the perpendicular axis.
   * - `'end'`: Prefer the logical end side on the perpendicular axis.
   * - `'none'`: Do not fallback to the perpendicular axis.
   */
  fallbackAxisSide?: 'start' | 'end' | 'none' | undefined;
}

export type CollisionAvoidance = SideFlipMode | SideShiftMode;

/**
 * Provides standardized anchor positioning behavior for floating elements. Wraps Floating UI's
 * `useFloating` hook.
 */
export function useAnchorPositioning(
  params: UseAnchorPositioningParameters,
): UseAnchorPositioningReturnValue {
  // Public parameters
  const anchor = () => params.anchor;
  const positionMethod = () => params.positionMethod ?? 'absolute';
  const sideParam = () => params.side ?? 'bottom';
  const sideOffset = () => params.sideOffset ?? 0;
  const align = () => params.align ?? 'center';
  const alignOffset = () => params.alignOffset ?? 0;
  const collisionBoundary = () => params.collisionBoundary ?? 'clipping-ancestors';
  const collisionPaddingParam = () => params.collisionPadding ?? 5;
  const sticky = () => params.sticky ?? false;
  const arrowPadding = () => params.arrowPadding ?? 5;
  const disableAnchorTracking = () => params.disableAnchorTracking ?? false;
  const inlineMiddleware = () => params.inline;
  // Private parameters
  const keepMounted = () => params.keepMounted;
  const interactionStore = () => params.interactionStore;
  const mounted = () => params.mounted;
  const collisionAvoidance = () => params.collisionAvoidance;
  const shift = () => params.shift;
  const adaptiveOrigin = () => params.adaptiveOrigin;
  const lazyFlip = () => params.lazyFlip;

  const collisionAvoidanceSide = () => collisionAvoidance().side || 'flip';
  const collisionAvoidanceAlign = () => collisionAvoidance().align || 'flip';
  const collisionAvoidanceFallbackAxisSide = () => collisionAvoidance().fallbackAxisSide || 'end';
  const shiftCrossAxis = () => shift()?.crossAxis;
  const shiftRootBoundary = () => shift()?.rootBoundary;

  // A new function identity alone does not change the anchor. Track switches
  // between a getter, an element or ref, and the default anchor.
  const anchorDep = createMemo(() => {
    const value = anchor();
    return typeof value === 'function' ? true : value;
  });
  const latest = {
    get current() {
      return untrack(() => ({
        anchor: anchor(),
        mounted: mounted(),
        sideOffset: sideOffset(),
        alignOffset: alignOffset(),
      }));
    },
  };

  const direction = useDirection();
  const isRtl = () => direction() === 'rtl';

  // Solid: `mountPlacement` is derived from the rendered placement once Floating UI exists (see
  // `lockedPlacement` below). Upstream sets it from a layout effect whose inputs include `side`,
  // which reads it back: here that is a memo, so the lock lands in the same flush.
  const [lockedPlacementSource, setLockedPlacementSource] = createSignal<
    (() => Placement | null) | undefined
  >(undefined, { ownedWrite: true });
  const mountPlacement = () => lockedPlacementSource()?.() ?? null;

  const lockAlign = () => lazyFlip() === 'placement';
  const mountSide = () => {
    const value = mountPlacement();
    return value ? getSide(value) : null;
  };
  const mountAlign = () => {
    const value = mountPlacement();
    return value && lockAlign() ? getAlignment(value) || 'center' : null;
  };
  const side = createMemo(() => mountSide() || getPhysicalSide(sideParam(), isRtl()));

  const placementAlign = createMemo(() => mountAlign() || align());
  const placement = createMemo(() =>
    placementAlign() === 'center' ? side() : (`${side()}-${placementAlign()}` as Placement),
  );

  const paddings = createMemo(() => {
    const collisionPadding = getPaddingObject(0);
    const flipPadding = getPaddingObject(0);
    const paddingParam = collisionPaddingParam();
    const requestedSide = sideParam();

    // Keep the requested padding for shift and size. Give flip one extra pixel on every
    // edge to let capped popups flip, and another on the opposite edge to favor the
    // requested side when the iOS keyboard centers the input in the viewport.
    function setPadding(edge: PhysicalSide, opposite: PhysicalSide) {
      const padding = typeof paddingParam === 'number' ? paddingParam : paddingParam[edge] || 0;
      collisionPadding[edge] = padding;
      flipPadding[edge] = padding + 1 + (requestedSide === opposite ? 1 : 0);
    }

    setPadding('top', 'bottom');
    setPadding('right', 'left');
    setPadding('bottom', 'top');
    setPadding('left', 'right');

    return { collisionPadding, flipPadding };
  });

  const arrowElementRef: { current: Element | null } = { current: null };

  const shiftDisabled = () =>
    collisionAvoidanceAlign() === 'none' && collisionAvoidanceSide() !== 'shift';
  const crossAxisShiftEnabled = () =>
    !shiftDisabled() && (sticky() || shiftCrossAxis() || collisionAvoidanceSide() === 'shift');

  const middleware = createMemo(() => {
    const { collisionPadding, flipPadding } = paddings();
    const boundary = collisionBoundary();
    const commonCollisionProps = {
      boundary: boundary === 'clipping-ancestors' ? 'clippingAncestors' : boundary,
      padding: collisionPadding,
    } as const;

    const currentSideParam = sideParam();
    const currentIsRtl = isRtl();
    const currentSticky = sticky();
    const currentShiftCrossAxis = shiftCrossAxis();
    const currentSideOffset = sideOffset();
    const currentCrossAxisShiftEnabled = crossAxisShiftEnabled();

    const result: NonNullable<UseFloatingOptions['middleware']> = [];

    const inline = inlineMiddleware();
    if (inline) {
      result.push(inline);
    }

    result.push(
      offset((state) => {
        let { sideOffset: mainAxis, alignOffset: crossAxis } = latest.current;
        if (typeof mainAxis === 'function' || typeof crossAxis === 'function') {
          const data = getOffsetData(state, currentSideParam, currentIsRtl);
          mainAxis = evaluate(mainAxis, data);
          crossAxis = evaluate(crossAxis, data);
        }

        return { mainAxis, crossAxis, alignmentAxis: crossAxis };
      }),
    );

    const flipOptions = {
      ...commonCollisionProps,
      padding: flipPadding,
      mainAxis: !currentShiftCrossAxis && collisionAvoidanceSide() === 'flip',
      crossAxis: collisionAvoidanceAlign() === 'flip' ? ('alignment' as const) : false,
      fallbackAxisSideDirection: collisionAvoidanceFallbackAxisSide(),
    };
    const flipMiddleware =
      collisionAvoidanceSide() === 'none'
        ? null
        : flip(
            // Once size() has run in this pass (it may have raised the cap), accept its new cap.
            ({ middlewareData }) =>
              middlewareData.size ? { ...flipOptions, padding: collisionPadding } : flipOptions,
          );
    const shiftMiddleware = shiftDisabled()
      ? null
      : floatingShift({
          ...commonCollisionProps,
          // Use the Layout Viewport to avoid shifting around when pinch-zooming.
          rootBoundary: shiftRootBoundary(),
          mainAxis: collisionAvoidanceAlign() !== 'none',
          crossAxis: currentCrossAxisShiftEnabled,
          limiter:
            currentSticky || currentShiftCrossAxis
              ? undefined
              : limitShift((limitData) => {
                  if (!arrowElementRef.current) {
                    return {};
                  }
                  const { width, height } = arrowElementRef.current.getBoundingClientRect();
                  const sideAxis = getSideAxis(limitData.placement);
                  const arrowSize = sideAxis === 'y' ? width : height;
                  const offsetAmount =
                    sideAxis === 'y'
                      ? collisionPadding.left + collisionPadding.right
                      : collisionPadding.top + collisionPadding.bottom;
                  return {
                    offset: arrowSize / 2 + offsetAmount / 2,
                  };
                }),
        } as Parameters<typeof floatingShift>[0]);

    // https://floating-ui.com/docs/flip#combining-with-shift
    // Keyed on the alignment actually being requested, not the raw prop: a locked alignment can
    // differ from `align`, and the ordering has to match the placement that is asked for.
    if (
      collisionAvoidanceSide() === 'shift' ||
      collisionAvoidanceAlign() === 'shift' ||
      placementAlign() === 'center'
    ) {
      result.push(shiftMiddleware, flipMiddleware);
    } else {
      result.push(flipMiddleware, shiftMiddleware);
    }

    result.push(
      size({
        ...commonCollisionProps,
        apply({ elements: { floating }, availableWidth, availableHeight, rects }) {
          if (!latest.current.mounted) {
            return;
          }

          const floatingStyle = floating.style;
          floatingStyle.setProperty(AVAILABLE_WIDTH_VAR, `${availableWidth}px`);
          floatingStyle.setProperty(AVAILABLE_HEIGHT_VAR, `${availableHeight}px`);

          // Snap anchor dimensions to device pixels to ensure the popup's visual width matches the anchor's one.
          const dpr = ownerWindow(floating).devicePixelRatio || 1;
          const { x, y, width, height } = rects.reference;
          const anchorWidth = (Math.round((x + width) * dpr) - Math.round(x * dpr)) / dpr;
          const anchorHeight = (Math.round((y + height) * dpr) - Math.round(y * dpr)) / dpr;

          floatingStyle.setProperty(CommonPositionerCssVars.anchorWidth, `${anchorWidth}px`);
          floatingStyle.setProperty(CommonPositionerCssVars.anchorHeight, `${anchorHeight}px`);
        },
      } as Parameters<typeof size>[0]),
      arrow(arrowElementRef, arrowPadding()),
      {
        name: 'transformOrigin',
        fn(state) {
          const {
            elements: { floating },
            middlewareData,
            placement: renderedPlacement,
            platform,
            rects,
            y,
          } = state;

          const renderedSide = getSide(renderedPlacement);
          const renderedAlign = getAlignment(renderedPlacement);
          const crossAxis = getAlignmentAxis(renderedPlacement);
          const isVertical = crossAxis === 'x';
          const arrowEl = arrowElementRef.current;

          const sideOffsetValue =
            typeof currentSideOffset === 'function'
              ? currentSideOffset(getOffsetData(state, currentSideParam, currentIsRtl))
              : currentSideOffset;

          // An aligned arrowless popup grows from its aligned edge, until a shift (beyond subpixel)
          // breaks its alignment with the anchor. Otherwise it grows from the arrow position.
          let crossOrigin: string;
          if (!arrowEl && renderedAlign && Math.abs(middlewareData.shift?.[crossAxis] || 0) <= 1) {
            // The platform direction, not `isRtl`: it must match what Floating UI placed with.
            crossOrigin =
              (renderedAlign === 'start') === (isVertical && platform.isRTL?.(floating) === true)
                ? '100%'
                : '0%';
          } else {
            const arrowOffset = middlewareData.arrow?.[crossAxis] || 0;
            const arrowSize = arrowEl?.[isVertical ? 'clientWidth' : 'clientHeight'] || 0;
            crossOrigin = `${arrowOffset + arrowSize / 2}px`;
          }

          // Side axis: the anchor-facing edge, or the anchor's center when the popup overlaps it.
          let sideOrigin =
            renderedSide === 'top' || renderedSide === 'left'
              ? `calc(100% + ${sideOffsetValue}px)`
              : `${-sideOffsetValue}px`;
          if (
            currentCrossAxisShiftEnabled &&
            isVertical &&
            Math.abs(middlewareData.shift?.y || 0) > sideOffsetValue
          ) {
            sideOrigin = `${rects.reference.y + rects.reference.height / 2 - y}px`;
          }

          floating.style.setProperty(
            CommonPositionerCssVars.transformOrigin,
            isVertical ? `${crossOrigin} ${sideOrigin}` : `${sideOrigin} ${crossOrigin}`,
          );

          return {};
        },
      },
      hide,
      adaptiveOrigin(),
    );

    return result;
  });

  // Solid: a popup store that unmounts the popup itself clears the positioning in the same flush
  // for a positioner that stays mounted (see `BasePopupStore.resetOnUnmount`).
  createEffect(
    () => [keepMounted(), interactionStore()] as const,
    ([isKeptMounted, currentInteractionStore]) =>
      isKeptMounted ? currentInteractionStore.keepPositionerMounted?.() : undefined,
  );

  createEffect(
    () => [mounted(), interactionStore()] as const,
    ([isMounted, currentInteractionStore]) => {
      // Ensure positioning doesn't run initially for `keepMounted` elements that
      // aren't initially open.
      if (!isMounted) {
        currentInteractionStore.clearPositioning();
      }
    },
  );

  const autoUpdateOptions = createMemo<AutoUpdateOptions>(() => ({
    ancestorScroll: !disableAnchorTracking(),
    elementResize: !disableAnchorTracking() && typeof ResizeObserver !== 'undefined',
    layoutShift: !disableAnchorTracking() && typeof IntersectionObserver !== 'undefined',
  }));

  // Solid: upstream registers the anchor as the position reference from a layout effect (below).
  // Registered a flush after the anchor changed, it made positioning run twice per anchor change
  // (a NavigationMenu trigger switch, EFFECT_RELAY_TEAR). An anchor that is an element, a virtual
  // element or none is derived instead; refs and getters, which resolve after mount, still go
  // through the effects. While unmounted the last registration stays, as the effects skip.
  let derivedAnchor: { value: Element | VirtualElement | null } | undefined;
  const positionReference = createMemo<Element | VirtualElement | null | undefined>(() => {
    const value = anchor();
    if (typeof value === 'function' || isRef(value)) {
      derivedAnchor = undefined;
      return undefined;
    }
    if (mounted()) {
      derivedAnchor = { value: value || null };
    }
    return derivedAnchor?.value;
  });

  const floating = useBaseUIFloating({
    get rootStore() {
      return interactionStore();
    },
    positionReference,
    get open() {
      return keepMounted() ? mounted() : undefined;
    },
    get placement() {
      return placement();
    },
    get middleware() {
      return middleware();
    },
    get strategy() {
      return positionMethod();
    },
    get whileElementsMounted() {
      return keepMounted()
        ? undefined
        : (...args: [reference: any, floating: HTMLElement, update: () => void]) =>
            autoUpdate(...args, untrack(autoUpdateOptions));
    },
  });
  const { refs, elements, update, context } = floating;

  // An arrow that mounts or unmounts after the popup is positioned doesn't resize the positioner, so
  // reposition explicitly. Deferred so an anchor that changed in the same commit is registered first.
  // `update` closes over the middleware, so queue the latest one: a stale one resolving last would
  // apply outdated options such as `arrowPadding`.
  // Solid: `update` is stable and reads the latest middleware when it runs.
  const refresh = update;
  const arrowRef = (element: Element | null) => {
    arrowElementRef.current = element;
    if (untrack(() => floating.isPositioned)) {
      queueMicrotask(refresh);
    }
  };

  // Default to `fixed` when not positioned to prevent `autoFocus` scroll jumps.
  // This ensures the popup is inside the viewport initially before it gets positioned.
  const resolvedPosition = (): 'absolute' | 'fixed' =>
    floating.isPositioned ? positionMethod() : 'fixed';

  const floatingStyles = createMemo<JSX.CSSProperties>(() => {
    const isPositioned = floating.isPositioned;
    let base: JSX.CSSProperties & Record<string, unknown>;
    if (!isPositioned) {
      // Until a position for the current open is computed, ignore any coordinates retained from a
      // previous open (or from a pass that measured the hidden popup as 0x0). Rendering the
      // full-size popup at such stale coordinates can overflow the layout viewport, which makes
      // mobile Chrome zoom the page out and reflow everything the popup is anchored to.
      base = { position: resolvedPosition(), top: '0', left: '0' };
    } else if (adaptiveOrigin()) {
      const adaptiveStyles: Record<string, number | string> | undefined =
        floating.middlewareData.adaptiveOrigin;
      base = { position: resolvedPosition() };
      for (const [key, value] of Object.entries(
        adaptiveStyles ?? { left: floating.x, top: floating.y },
      )) {
        base[key] = toPx(value);
      }
    } else {
      base = { ...floating.floatingStyles, position: resolvedPosition() };
    }

    // Seed the available size vars so consumer `max-height: min(x, var(--available-height))` rules
    // resolve to a valid length on the first positioning pass, before `size()` writes the real
    // values. Without a fallback the unresolved `var()` invalidates the whole declaration, so the
    // popup is measured unconstrained while `flip()` picks its side, against the full content
    // height rather than the capped one. Seeded unconditionally (not only while `!isPositioned`):
    // the keys must stay present with a constant value so React's per-property style diff never
    // rewrites them after mount, preserving the px values `size()` sets imperatively. Moving them
    // into the `!isPositioned` branch makes React remove them once positioned, wiping `size()`'s
    // values and leaving the popup unconstrained.
    // Solid: the `style` binding diffs per property too, so the same holds.
    base[AVAILABLE_WIDTH_VAR] = '100vw';
    base[AVAILABLE_HEIGHT_VAR] = '100vh';

    if (!isPositioned) {
      base.opacity = '0';
    }
    return base;
  });

  const registeredPositionReferenceRef: { current: Element | VirtualElement | null } = {
    current: null,
  };

  createEffect(
    () => ({ mounted: mounted(), anchorDep: anchorDep() }),
    ({ mounted: isMounted }) => {
      if (!isMounted) {
        return;
      }

      // Solid: the anchor getter is user code running in the effect's apply phase.
      untrack(() => {
        const anchorValue = latest.current.anchor;
        // Solid: see `positionReference`. Forget the registration, so a later ref or getter
        // registers its element again.
        if (typeof anchorValue !== 'function' && !isRef(anchorValue)) {
          registeredPositionReferenceRef.current = null;
          return;
        }
        const resolvedAnchor = typeof anchorValue === 'function' ? anchorValue() : anchorValue;
        const finalAnchor =
          (isRef(resolvedAnchor) ? resolvedAnchor.current : resolvedAnchor) || null;

        if (finalAnchor !== registeredPositionReferenceRef.current) {
          refs.setPositionReference(finalAnchor);
          registeredPositionReferenceRef.current = finalAnchor;
        }
      });
    },
  );

  createEffect(
    () => ({ mounted: mounted(), anchorDep: anchorDep() }),
    ({ mounted: isMounted }) => {
      if (!isMounted) {
        return;
      }

      const anchorValue = latest.current.anchor;

      // Refs from parent components are set after useLayoutEffect runs and are available in useEffect.
      // Therefore, if the anchor is a ref, we need to update the position reference in useEffect.
      if (typeof anchorValue === 'function') {
        return;
      }

      if (isRef(anchorValue) && anchorValue.current !== registeredPositionReferenceRef.current) {
        refs.setPositionReference(anchorValue.current);
        registeredPositionReferenceRef.current = anchorValue.current;
      }
    },
  );

  createEffect(
    () => ({
      keepMounted: keepMounted(),
      mounted: mounted(),
      reference: elements.reference,
      floating: elements.floating,
      autoUpdateOptions: autoUpdateOptions(),
    }),
    (deps) => {
      if (deps.keepMounted && deps.mounted && deps.reference && deps.floating) {
        return autoUpdate(deps.reference, deps.floating, update, deps.autoUpdateOptions);
      }
      return undefined;
    },
  );

  const renderedSide = () => getSide(floating.placement);
  const logicalRenderedSide = () => getLogicalSide(sideParam(), renderedSide(), isRtl());
  const renderedAlign = () => getAlignment(floating.placement) || 'center';
  const anchorHidden = () => Boolean(floating.middlewareData.hide?.referenceHidden);

  // Locks the flipped side, and the alignment too when the consumer opts in, while filtering
  // resizes the popup.
  // Solid: computed from the previous lock instead of reading `side`/`placementAlign`, which read
  // the lock back. Reset once the popup unmounts.
  const lockedPlacement = createMemo<Placement | null>((prev) => {
    if (!mounted()) {
      return null;
    }
    const current = prev ?? null;
    if (!lazyFlip() || !floating.isPositioned) {
      return current;
    }
    const currentSide = current ? getSide(current) : getPhysicalSide(sideParam(), isRtl());
    const currentAlign =
      (current && lockAlign() ? getAlignment(current) || 'center' : null) || align();
    if (renderedSide() !== currentSide || (lockAlign() && renderedAlign() !== currentAlign)) {
      return floating.placement;
    }
    return current;
  });
  setLockedPlacementSource(() => lockedPlacement);

  const arrowStyles = createMemo<JSX.CSSProperties>(() => {
    const arrowData = floating.middlewareData.arrow;
    return {
      position: 'absolute' as const,
      top: toPx(arrowData?.y),
      left: toPx(arrowData?.x),
    };
  });

  const arrowUncentered = () => floating.middlewareData.arrow?.centerOffset !== 0;

  return {
    get positionerStyles() {
      return floatingStyles();
    },
    get arrowStyles() {
      return arrowStyles();
    },
    arrowRef,
    get arrowUncentered() {
      return arrowUncentered();
    },
    get side() {
      return logicalRenderedSide();
    },
    get align() {
      return renderedAlign();
    },
    get physicalSide() {
      return renderedSide();
    },
    get anchorHidden() {
      return anchorHidden();
    },
    refs,
    context,
    get isPositioned() {
      return floating.isPositioned;
    },
    update,
  };
}

function isRef(
  param: Element | VirtualElement | { current: any } | null | undefined,
): param is { current: any } {
  return param != null && 'current' in param;
}

export interface UseAnchorPositioningSharedParameters {
  /**
   * An element to position the popup against.
   * By default, the popup will be positioned against the trigger.
   */
  anchor?:
    | Element
    | null
    | VirtualElement
    | { current: Element | null }
    | (() => Element | VirtualElement | null)
    | undefined;
  /**
   * Determines which CSS `position` property to use.
   * @default 'absolute'
   */
  positionMethod?: 'absolute' | 'fixed' | undefined;
  /**
   * Which side of the anchor element to align the popup against.
   * May automatically change to avoid collisions.
   * @default 'bottom'
   */
  side?: Side | undefined;
  /**
   * Distance between the anchor and the popup in pixels.
   * Also accepts a function that returns the distance to read the dimensions of the anchor
   * and positioner elements, along with its side and alignment.
   *
   * The function takes a `data` object parameter with the following properties:
   * - `data.anchor`: the dimensions of the anchor element with properties `width` and `height`.
   * - `data.positioner`: the dimensions of the positioner element with properties `width` and `height`.
   * - `data.side`: which side of the anchor element the positioner is aligned against.
   * - `data.align`: how the positioner is aligned relative to the specified side.
   *
   * @example
   * ```jsx
   * <Positioner
   *   sideOffset={({ side, align, anchor, positioner }) => {
   *     return side === 'top' || side === 'bottom'
   *       ? anchor.height
   *       : anchor.width;
   *   }}
   * />
   * ```
   *
   * @default 0
   */
  sideOffset?: number | OffsetFunction | undefined;
  /**
   * How to align the popup relative to the specified side.
   * @default 'center'
   */
  align?: Align | undefined;
  /**
   * Additional offset along the alignment axis in pixels.
   * Also accepts a function that returns the offset to read the dimensions of the anchor
   * and positioner elements, along with its side and alignment.
   *
   * The function takes a `data` object parameter with the following properties:
   * - `data.anchor`: the dimensions of the anchor element with properties `width` and `height`.
   * - `data.positioner`: the dimensions of the positioner element with properties `width` and `height`.
   * - `data.side`: which side of the anchor element the positioner is aligned against.
   * - `data.align`: how the positioner is aligned relative to the specified side.
   *
   * @example
   * ```jsx
   * <Positioner
   *   alignOffset={({ side, align, anchor, positioner }) => {
   *     return side === 'top' || side === 'bottom'
   *       ? anchor.width
   *       : anchor.height;
   *   }}
   * />
   * ```
   *
   * @default 0
   */
  alignOffset?: number | OffsetFunction | undefined;
  /**
   * An element or a rectangle that delimits the area that the popup is confined to.
   * @default 'clipping-ancestors'
   */
  collisionBoundary?: Boundary | undefined;
  /**
   * Additional space to maintain from the edge of the collision boundary.
   * @default 5
   */
  collisionPadding?: Padding | undefined;
  /**
   * Whether to maintain the popup in the viewport after
   * the anchor element was scrolled out of view.
   * @default false
   */
  sticky?: boolean | undefined;
  /**
   * Minimum distance to maintain between the arrow and the edges of the popup.
   *
   * Use it to prevent the arrow element from hanging out of the rounded corners of a popup.
   * @default 5
   */
  arrowPadding?: number | undefined;
  /**
   * Whether to disable the popup from tracking any layout shift of its positioning anchor.
   * @default false
   */
  disableAnchorTracking?: boolean | undefined;
  /**
   * Determines how to handle collisions when positioning the popup.
   *
   * `side` controls overflow on the preferred placement axis (`top`/`bottom` or `left`/`right`):
   * - `'flip'`: keep the requested side when it fits; otherwise try the opposite side
   *   (`top` and `bottom`, or `left` and `right`).
   * - `'shift'`: never change side; keep the requested side and move the popup within
   *   the clipping boundary so it stays visible.
   * - `'none'`: do not correct side-axis overflow.
   *
   * `align` controls overflow on the alignment axis (`start`/`center`/`end`):
   * - `'flip'`: keep side, but swap `start` and `end` when the requested alignment overflows.
   * - `'shift'`: keep side and requested alignment, then nudge the popup along the
   *   alignment axis to fit.
   * - `'none'`: do not correct alignment-axis overflow.
   *
   * `fallbackAxisSide` controls fallback behavior on the perpendicular axis when the
   * preferred axis cannot fit:
   * - `'start'`: allow perpendicular fallback and try the logical start side first
   *   (`top` before `bottom`, or `left` before `right` in LTR).
   * - `'end'`: allow perpendicular fallback and try the logical end side first
   *   (`bottom` before `top`, or `right` before `left` in LTR).
   * - `'none'`: do not fallback to the perpendicular axis.
   *
   * When `side` is `'shift'`, explicitly setting `align` only supports `'shift'` or `'none'`.
   * If `align` is omitted, it defaults to `'flip'`.
   *
   * @example
   * ```jsx
   * <Positioner
   *   collisionAvoidance={{
   *     side: 'shift',
   *     align: 'shift',
   *     fallbackAxisSide: 'none',
   *   }}
   * />
   * ```
   *
   */
  collisionAvoidance?: CollisionAvoidance | undefined;
}

export interface UseAnchorPositioningParameters extends UseAnchorPositioningSharedParameters {
  keepMounted?: boolean | undefined;
  /**
   * The interaction store the popup is positioned with. Components without a popup store create
   * one with `useFloatingRootStore`.
   */
  interactionStore: PositioningInteractionStore;
  mounted: boolean;
  adaptiveOrigin?: Middleware | undefined;
  collisionAvoidance: CollisionAvoidance;
  shift?:
    | {
        crossAxis?: boolean | undefined;
        rootBoundary?: 'layoutViewport' | undefined;
      }
    | undefined;
  /**
   * Locks a flipped placement so it doesn't flip back eagerly while filtering resizes the
   * popup. `true` locks the side only; `'placement'` also locks the alignment.
   */
  lazyFlip?: boolean | 'placement' | undefined;
  /**
   * Optional middleware that can replace the measured reference rect before offsets and collision
   * middleware run. Used by Preview Card to position against a specific inline line box.
   */
  inline?: Middleware | undefined;
}

export interface UseAnchorPositioningReturnValue {
  positionerStyles: JSX.CSSProperties;
  arrowStyles: JSX.CSSProperties;
  /**
   * Solid: call it with `null` when the arrow unmounts (Solid never calls refs with `null`).
   */
  arrowRef: (element: Element | null) => void;
  arrowUncentered: boolean;
  side: Side;
  align: Align;
  physicalSide: PhysicalSide;
  anchorHidden: boolean;
  refs: UseFloatingReturn['refs'];
  context: PopupPositioningContext;
  isPositioned: boolean;
  update: () => void;
}
