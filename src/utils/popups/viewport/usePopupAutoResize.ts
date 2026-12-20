// Port of packages/react/src/utils/popups/viewport/usePopupAutoResize.ts
//
// Solid: runs once. `parameters` is read lazily, so pass getters for the values that change. The
// layout effect is a two-phase effect whose compute reads upstream's dependencies; the callbacks
// are read when they run (upstream: `useStableCallback`). `React.CSSProperties` becomes a plain
// record of CSS property names, which is what `applyElementStyles` needs.
import { createEffect, createMemo, untrack } from 'solid-js';
import { useAnimationFrame } from '../../../base-utils/useAnimationFrame';
import { EMPTY_OBJECT } from '../../../base-utils/empty';
import type { Dimensions } from '@floating-ui/dom';
import { useAnimationsFinished } from '../../../internals/useAnimationsFinished';
import { getCssDimensions } from '../../getCssDimensions';
import type { Side } from '../../../internals/useAnchorPositioning';
import * as CommonPopupCssVars from './CommonPopupCssVars';
import * as CommonPositionerCssVars from '../positioning/CommonPositionerCssVars';
import { abortQuietly } from '../../../internals/abortQuietly';

/**
 * Allows the element to automatically resize based on its content while supporting animations.
 */
export function usePopupAutoResize(parameters: UsePopupAutoResizeParameters) {
  const runOnceAnimationsFinish = useAnimationsFinished(() => parameters.popupElement, true);

  const animationFrame = useAnimationFrame();

  const committedDimensionsRef: { current: Dimensions | null } = { current: null };

  const onMeasureLayout = () => untrack(() => parameters.onMeasureLayout)();
  const onMeasureLayoutComplete = (previousDimensions: Dimensions | null) =>
    untrack(() => parameters.onMeasureLayoutComplete)(previousDimensions);

  // Solid: upstream's `useMemo` keeps the styles object while `side` and `direction` are
  // unchanged. `parameters.side` is re-read on every positioning update, so memoize the two
  // strings first; otherwise each update makes a new object and re-runs the measuring effect
  // below, whose `transition: none` override cancels a morph's running CSS transitions.
  const side = createMemo(() => parameters.side);
  const direction = createMemo(() => parameters.direction);
  const anchoringStyles = createMemo(() => getPopupAnchoringStyles(side(), direction()));

  createEffect(
    () => ({
      content: parameters.content,
      popupElement: parameters.popupElement,
      positionerElement: parameters.positionerElement,
      mounted: parameters.mounted,
      anchoringStyles: anchoringStyles(),
    }),
    ({ popupElement, positionerElement, mounted, anchoringStyles: styles }) => {
      // Reset the state when the popup is closed.
      if (!mounted) {
        committedDimensionsRef.current = null;
        return undefined;
      }

      if (!popupElement || !positionerElement) {
        return undefined;
      }

      const restoreAnchoringStyles = applyElementStyles(popupElement, styles);

      // Measure the rendered size to enable transitions:
      setPopupCssSize(popupElement, 'auto');

      const restorePopupPosition = overrideElementStyle(popupElement, 'position', 'static');
      const restorePopupTransform = overrideElementStyle(popupElement, 'transform', 'none');
      const restorePopupScale = overrideElementStyle(popupElement, 'scale', '1');
      const restorePositionerAvailableSize = applyElementStyles(positionerElement, {
        [CommonPositionerCssVars.availableWidth]: 'max-content',
        [CommonPositionerCssVars.availableHeight]: 'max-content',
      });

      function restoreMeasurementOverrides() {
        restorePopupPosition();
        restorePopupTransform();
        restorePositionerAvailableSize();
        restorePopupScale();
      }

      onMeasureLayout();

      // Initial render (for each time the popup opens).
      if (committedDimensionsRef.current === null) {
        setPositionerCssSize(positionerElement, 'max-content');

        const dimensions = getCssDimensions(popupElement);

        committedDimensionsRef.current = dimensions;

        setPositionerCssSize(positionerElement, dimensions);
        restoreMeasurementOverrides();
        onMeasureLayoutComplete(null);

        return restoreAnchoringStyles;
      }

      // Subsequent renders while open (when `content` changes).
      setPositionerCssSize(positionerElement, 'max-content');

      const previousDimensions = committedDimensionsRef.current;
      const newDimensions = getCssDimensions(popupElement);

      // Commit immediately so future content changes have a stable previous size.
      committedDimensionsRef.current = newDimensions;

      setPopupCssSize(popupElement, previousDimensions);
      restoreMeasurementOverrides();
      onMeasureLayoutComplete(previousDimensions);

      setPositionerCssSize(positionerElement, newDimensions);

      const abortController = new AbortController();

      animationFrame.request(() => {
        setPopupCssSize(popupElement, newDimensions);

        runOnceAnimationsFinish(() => {
          setPopupCssSize(popupElement, 'auto');
        }, abortController.signal);
      });

      return () => {
        abortQuietly(abortController);
        animationFrame.cancel();
        restoreAnchoringStyles();
      };
    },
  );
}

interface UsePopupAutoResizeParameters {
  /**
   * Element to resize.
   */
  popupElement: HTMLElement | null;
  /*
   * Positioner element (parent of the popup)
   */
  positionerElement: HTMLElement | null;
  /**
   * Whether the popup is mounted.
   */
  mounted: boolean;
  /*
   * Content that may change and trigger a resize.
   * This doesn't have to be the actual content of the popup, but a value that triggers a resize.
   */
  content: unknown;
  /**
   * Callback fired immediately before measuring the dimensions of the new content.
   */
  onMeasureLayout: () => void;
  /**
   * Callback fired after the new dimensions have been measured.
   *
   * @param previousDimensions Dimensions before the change, or `null` if this is the first measurement.
   */
  onMeasureLayoutComplete: (previousDimensions: Dimensions | null) => void;

  side: Side;
  direction: 'ltr' | 'rtl';
}

function getPopupAnchoringStyles(side: Side, direction: 'ltr' | 'rtl'): Record<string, string> {
  // Ensure popup size transitions correctly when anchored to `bottom` (side=top) or `right` (side=left).
  const isPhysicalTop = side === 'top';
  const isPhysicalLeft =
    side === 'left' || side === (direction === 'rtl' ? 'inline-end' : 'inline-start');

  if (!isPhysicalTop && !isPhysicalLeft) {
    return EMPTY_OBJECT;
  }

  return {
    position: 'absolute',
    [isPhysicalTop ? 'bottom' : 'top']: '0',
    [isPhysicalLeft ? 'right' : 'left']: '0',
  };
}

function overrideElementStyle(element: HTMLElement, property: string, value: string) {
  const originalValue = element.style.getPropertyValue(property);
  element.style.setProperty(property, value);

  return () => {
    element.style.setProperty(property, originalValue);
  };
}

function applyElementStyles(element: HTMLElement, styles: Record<string, string>) {
  const restorers = Object.entries(styles).map(([key, value]) =>
    overrideElementStyle(element, key, value),
  );

  return () => {
    restorers.forEach((restore) => restore());
  };
}

function setPopupCssSize(popupElement: HTMLElement, size: Dimensions | 'auto') {
  setCssSize(popupElement, size, CommonPopupCssVars.popupWidth, CommonPopupCssVars.popupHeight);
}

function setPositionerCssSize(positionerElement: HTMLElement, size: Dimensions | 'max-content') {
  setCssSize(
    positionerElement,
    size,
    CommonPositionerCssVars.positionerWidth,
    CommonPositionerCssVars.positionerHeight,
  );
}

function setCssSize(
  element: HTMLElement,
  size: Dimensions | string,
  widthVar: string,
  heightVar: string,
) {
  const isKeyword = typeof size === 'string';
  element.style.setProperty(widthVar, isKeyword ? size : `${size.width}px`);
  element.style.setProperty(heightVar, isKeyword ? size : `${size.height}px`);
}
