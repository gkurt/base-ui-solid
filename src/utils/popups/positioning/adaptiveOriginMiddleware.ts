// Port of packages/react/src/utils/popups/positioning/adaptiveOriginMiddleware.ts (verbatim; `@floating-ui/react-dom` imports read `@floating-ui/dom`, which it re-exports)
import { ownerWindow } from '../../../base-utils/owner';
import { getSide } from '@floating-ui/utils';
import type { Middleware } from '@floating-ui/dom';

export const adaptiveOrigin: Middleware = {
  name: 'adaptiveOrigin',
  fn({ x, y, placement, rects, elements: { floating } }) {
    const win = ownerWindow(floating);
    // These coordinates bypass `floatingStyles`, so round them to device pixels the same way.
    const dpr = win.devicePixelRatio || 1;
    const left = Math.round(x * dpr) / dpr;
    const top = Math.round(y * dpr) / dpr;

    const side = getSide(placement);
    const duration =
      (side === 'left' || side === 'top') && win.getComputedStyle(floating).transitionDuration;

    let data;
    if (!duration || duration === '0s') {
      data = { left, top };
    } else {
      // Keep the anchor-facing edge stable while the popup resizes. Percentages resolve
      // against the actual containing block, even when pinch zoom shrinks the visual viewport.
      data =
        side === 'left'
          ? { right: `calc(100% - ${left + rects.floating.width}px)`, top }
          : { left, bottom: `calc(100% - ${top + rects.floating.height}px)` };
    }

    return { x: left, y: top, data };
  },
};
