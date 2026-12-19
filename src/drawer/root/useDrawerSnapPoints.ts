// Port of packages/react/src/drawer/root/useDrawerSnapPoints.ts
//
// Solid: runs once. The measured viewport height and root font size are signals updated from an
// effect on the viewport element; the resolved snap points are memos, and the hook returns
// accessors for the fields upstream recomputes each render.
import { createEffect, createMemo, type Accessor } from 'solid-js';
import { getComputedStyle } from '@floating-ui/utils/dom';
import { ownerDocument } from '../../base-utils/owner';
import { clamp } from '../../base-utils/clamp';
import { signal } from '../../base-utils/signal';
import { useDialogRootContext } from '../../dialog/root/DialogRootContext';
import { useDrawerRootContext } from './DrawerRootContext';
import type { DrawerSnapPoint } from './DrawerRootContext';

export interface ResolvedDrawerSnapPoint {
  value: DrawerSnapPoint;
  height: number;
  offset: number;
}

/**
 * Resolves the vertical swipe movement for a snap point, applying square-root damping once the drag
 * overshoots the fully-open edge (`nextOffset < 0`) so the popup resists travelling past it.
 */
export function getSnapPointSwipeMovement(baseOffset: number, movementValue: number): number {
  const nextOffset = baseOffset + movementValue;
  if (nextOffset >= 0) {
    return movementValue;
  }

  return -Math.sqrt(-nextOffset) - baseOffset;
}

/**
 * Resolves a snap point to a height clamped to the popup and viewport, or `null` if it is invalid.
 */
function resolveSnapPointHeight(
  snapPoint: DrawerSnapPoint,
  viewportHeight: number,
  rootFontSize: number,
  popupHeight: number,
) {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return null;
  }

  let value: number;
  let scale = 1;
  if (typeof snapPoint === 'number') {
    value = snapPoint;
    if (snapPoint <= 1) {
      scale = viewportHeight;
    }
  } else {
    const trimmed = snapPoint.trim();
    if (trimmed.endsWith('rem')) {
      scale = rootFontSize;
    } else if (!trimmed.endsWith('px')) {
      return null;
    }
    value = Number.parseFloat(trimmed);
  }

  if (!Number.isFinite(value)) {
    return null;
  }
  return clamp(value * scale, 0, Math.min(popupHeight, viewportHeight));
}

/**
 * Returns the index of the value closest to `target`, or `-1` if `values` is empty.
 */
export function closestSnapPointIndex(values: number[], target: number): number {
  let closestIndex = -1;
  let closestDistance = Infinity;

  for (let index = 0; index < values.length; index += 1) {
    const distance = Math.abs(values[index] - target);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = index;
    }
  }

  return closestIndex;
}

export function useDrawerSnapPoints() {
  const store = useDialogRootContext();
  const drawerRootContext = useDrawerRootContext();
  const snapPoints = () => drawerRootContext.snapPoints;
  const activeSnapPoint = () => drawerRootContext.activeSnapPoint;
  const popupHeight = () => drawerRootContext.popupHeight;
  const viewportElement = store.useState('viewportElement');

  const [viewportHeight, setViewportHeight] = signal(0);
  const [rootFontSize, setRootFontSize] = signal(16);

  const measureViewportHeight = (element: HTMLElement | null) => {
    const doc = ownerDocument(element);
    const html = doc.documentElement;

    setViewportHeight(element ? element.offsetHeight : html.clientHeight);

    const fontSize = parseFloat(getComputedStyle(html).fontSize);
    if (Number.isFinite(fontSize)) {
      setRootFontSize(fontSize);
    }
  };

  createEffect(viewportElement, (element) => {
    measureViewportHeight(element);

    if (!element || typeof ResizeObserver !== 'function') {
      return undefined;
    }

    const resizeObserver = new ResizeObserver(() => measureViewportHeight(element));
    resizeObserver.observe(element);
    return () => {
      resizeObserver.disconnect();
    };
  });

  const resolvedSnapPoints = createMemo<ResolvedDrawerSnapPoint[]>(() => {
    const points = snapPoints();
    const resolvedViewportHeight = viewportHeight();
    const resolvedPopupHeight = popupHeight();
    const resolvedRootFontSize = rootFontSize();
    if (!points || resolvedViewportHeight <= 0 || resolvedPopupHeight <= 0) {
      return [];
    }

    // Work backwards so the last snap point wins when heights are within a pixel.
    return points
      .reduceRight<ResolvedDrawerSnapPoint[]>((acc, value) => {
        const height = resolveSnapPointHeight(
          value,
          resolvedViewportHeight,
          resolvedRootFontSize,
          resolvedPopupHeight,
        );
        if (height !== null && !acc.some((point) => Math.abs(point.height - height) <= 1)) {
          acc.push({ value, height, offset: resolvedPopupHeight - height });
        }
        return acc;
      }, [])
      .reverse();
  });

  const resolvedActiveSnapPoint = createMemo(() => {
    const active = activeSnapPoint();
    if (active === null) {
      return undefined;
    }

    const exactMatch = resolvedSnapPoints().find((point) => Object.is(point.value, active));
    if (exactMatch) {
      return exactMatch;
    }

    const height = resolveSnapPointHeight(active, viewportHeight(), rootFontSize(), popupHeight());
    if (height === null) {
      return undefined;
    }

    return resolvedSnapPoints()[
      closestSnapPointIndex(
        resolvedSnapPoints().map((point) => point.height),
        height,
      )
    ];
  });

  return {
    snapPoints,
    activeSnapPoint,
    setActiveSnapPoint: drawerRootContext.setActiveSnapPoint,
    popupHeight,
    resolvedSnapPoints,
    activeSnapPointOffset: (() => resolvedActiveSnapPoint()?.offset ?? null) as Accessor<
      number | null
    >,
  };
}
