// Port of packages/react/src/avatar/image/useImageLoadingStatus.ts
// Solid: `src` and `enabled` are accessors and the options are read lazily (pass getters); the
// layout effect is a two-phase `createEffect` whose compute reads upstream's deps. Returns
// `[status accessor, setter]`.
import { createEffect, type Accessor } from 'solid-js';
import { signal } from '../../base-utils/signal';
import { NOOP } from '../../internals/noop';
import type { ImageLoadingStatus } from '../root/AvatarRoot';

// Solid: the DOM's own value types (Solid's JSX attribute types also allow removal markers).
interface UseImageLoadingStatusOptions {
  referrerPolicy?: ReferrerPolicy | undefined;
  crossOrigin?: string | undefined;
  sizes?: string | undefined;
  srcSet?: string | undefined;
}

export function useImageLoadingStatus(
  src: Accessor<string | undefined>,
  options: UseImageLoadingStatusOptions,
  enabled: Accessor<boolean>,
) {
  const state = signal<ImageLoadingStatus>('idle');
  const setLoadingStatus = state[1];

  createEffect(
    () =>
      [
        enabled(),
        src(),
        options.srcSet,
        options.sizes,
        options.crossOrigin,
        options.referrerPolicy,
      ] as const,
    ([isEnabled, source, srcSet, sizes, crossOrigin, referrerPolicy]) => {
      if (!isEnabled) {
        return NOOP;
      }

      if (!source && !srcSet) {
        setLoadingStatus('error');
        return NOOP;
      }

      let isMounted = true;
      const image = new window.Image();

      const updateStatus = (status: ImageLoadingStatus) => () => {
        if (!isMounted) {
          return;
        }

        setLoadingStatus(status);
      };

      setLoadingStatus('loading');
      image.onload = updateStatus('loaded');
      image.onerror = updateStatus('error');
      if (referrerPolicy) {
        image.referrerPolicy = referrerPolicy;
      }
      image.crossOrigin = (crossOrigin ?? null) as HTMLImageElement['crossOrigin'];
      if (sizes) {
        image.sizes = sizes;
      }
      if (srcSet) {
        image.srcset = srcSet;
      }
      if (source) {
        image.src = source;
      }

      // Fast path for cached/decoded images
      if (image.complete) {
        setLoadingStatus(image.naturalWidth > 0 ? 'loaded' : 'error');
      }

      return () => {
        isMounted = false;
      };
    },
  );

  return state;
}
