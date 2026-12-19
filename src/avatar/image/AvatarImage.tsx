// Port of packages/react/src/avatar/image/AvatarImage.tsx
// Solid:
// - Props are read lazily (getters); the component's `ref` stays in the element props. Image
//   attributes use their DOM names (`srcset`, `crossorigin`, `referrerpolicy`).
// - `enabled: keepMounted || mounted` becomes a `<Show>`; its owner clears `imageRef` when the
//   element unmounts (Solid never calls refs with `null`).
// - Props objects whose key set changes (`renderedStatusProps`, `sourceProps`) are live props.
import { createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import type { BaseUIComponentProps } from '../../internals/types';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { useRenderElement } from '../../internals/useRenderElement';
import { useAvatarRootContext } from '../root/AvatarRootContext';
import type { AvatarRootState, ImageLoadingStatus } from '../root/AvatarRoot';
import { avatarStateAttributesMapping } from '../root/stateAttributesMapping';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useImageLoadingStatus } from './useImageLoadingStatus';

const stateAttributesMapping: StateAttributesMapping<AvatarImageState> = {
  ...avatarStateAttributesMapping,
  ...transitionStatusMapping,
};

/**
 * The image to be displayed in the avatar.
 * Renders an `<img>` element.
 *
 * Documentation: [Base UI Avatar](https://base-ui.com/react/components/avatar)
 */
export function AvatarImage(componentProps: AvatarImage.Props) {
  const elementProps = omit(
    componentProps,
    'class',
    'render',
    'onLoadingStatusChange',
    'keepMounted',
    'style',
    // Split out so they can be applied after every other prop. React 17 and 18 set attributes in
    // props order, and Safari and Firefox start fetching as soon as `src` lands, ignoring a
    // `loading` or `srcSet` that arrives after it. React 19 orders these itself.
    'sizes',
    'srcset',
    'src',
  );
  const keepMounted = () => componentProps.keepMounted ?? false;

  const { registerImageLoadingStatus } = useAvatarRootContext();
  const [imageLoadingStatus, setImageLoadingStatus] = useImageLoadingStatus(
    () => componentProps.src || undefined,
    {
      get referrerPolicy() {
        return componentProps.referrerpolicy as ReferrerPolicy | undefined;
      },
      get crossOrigin() {
        return componentProps.crossorigin as string | undefined;
      },
      get sizes() {
        return componentProps.sizes as string | undefined;
      },
      get srcSet() {
        return componentProps.srcset as string | undefined;
      },
    },
    () => !keepMounted(),
  );

  const isVisible = () => imageLoadingStatus() === 'loaded';
  const { mounted, transitionStatus, setMounted } = useTransitionStatus(isVisible);

  const imageRef = { current: null as HTMLImageElement | null };
  const initialCommitRef = { current: true };

  // With `keepMounted`, the status comes from the rendered element itself, whose `load` event may
  // have already fired (cached images, or loads completed before hydration).
  createEffect(
    () => [
      keepMounted(),
      componentProps.src,
      componentProps.srcset,
      componentProps.sizes,
      componentProps.crossorigin,
      componentProps.referrerpolicy,
      componentProps.render,
    ],
    ([isKeepMounted]) => {
      if (!isKeepMounted) {
        return;
      }

      const isInitialCommit = initialCommitRef.current;
      initialCommitRef.current = false;

      const image = imageRef.current;
      if (!image) {
        // The `render` element didn't forward the ref. Its own `load`/`error` events remain the
        // only source of truth, so don't overwrite the status they already reported.
        return;
      }

      if (!image.complete) {
        setImageLoadingStatus('loading');
        return;
      }

      const status = image.naturalWidth > 0 ? 'loaded' : 'error';
      setImageLoadingStatus(status);

      // An image that's already complete on the first commit was painted before hydration, so
      // mount it without going through `'starting'` to avoid replaying the enter animation.
      if (status === 'loaded' && isInitialCommit) {
        setMounted(true);
      }
    },
  );

  // Solid: the handlers are created once so the live props keep their identity.
  const onLoad = () => {
    setImageLoadingStatus('loaded');
  };
  const onError = () => {
    setImageLoadingStatus('error');
  };

  const renderedStatusProps = createLiveProps(() =>
    keepMounted()
      ? {
          // Presence no longer implies the image loaded, so the not-loaded states need their own
          // styling hooks. Scoped to `keepMounted` so the default mode, where the element only
          // exists once loaded, doesn't pick them up while it animates out.
          'data-loading': imageLoadingStatus() === 'loading' ? '' : undefined,
          'data-error': imageLoadingStatus() === 'error' ? '' : undefined,
          // Until the image is displayable, the fallback owns the accessible name; without this
          // both would be exposed to assistive technology at once (including in server HTML).
          'aria-hidden': imageLoadingStatus() !== 'loaded' || undefined,
          onLoad,
          onError,
        }
      : {},
  );

  const handleLoadingStatusChange = (status: ImageLoadingStatus) => {
    // Solid: runs in an effect callback, so the prop is read untracked.
    untrack(() => componentProps.onLoadingStatusChange)?.(status);
  };

  // Solid: the Root derives its status from this one (see AvatarRoot); unregistering on cleanup
  // stands in for upstream's reset to 'idle' on unmount.
  onCleanup(registerImageLoadingStatus(imageLoadingStatus));

  createEffect(imageLoadingStatus, (status) => {
    if (status !== 'idle') {
      handleLoadingStatusChange(status);
    }
  });

  useOpenChangeComplete({
    get enabled() {
      return !isVisible();
    },
    get open() {
      return isVisible();
    },
    ref: imageRef,
    onComplete() {
      if (!untrack(isVisible)) {
        setMounted(false);
      }
    },
  });

  const state: AvatarImageState = {
    get imageLoadingStatus() {
      return imageLoadingStatus();
    },
    // The element never unmounts with `keepMounted`, so an exit transition would play and then
    // reverse itself once the status is cleared. `data-loading`/`data-error` cover that state.
    get transitionStatus() {
      const status = transitionStatus();
      return keepMounted() && status === 'ending' ? undefined : status;
    },
  };

  const sourceProps = createLiveProps(() => {
    const props: JSX.ImgHTMLAttributes<HTMLImageElement> = {};

    if (componentProps.sizes !== undefined) {
      props.sizes = componentProps.sizes;
    }
    if (componentProps.srcset !== undefined) {
      props.srcset = componentProps.srcset;
    }
    if (componentProps.src !== undefined) {
      props.src = componentProps.src;
    }

    return props;
  });

  return (
    <Show when={keepMounted() || mounted()}>
      {(_shown) => {
        onCleanup(() => {
          imageRef.current = null;
        });
        return untrack(() =>
          useRenderElement('img', componentProps, {
            state,
            ref: [imageRef],
            props: [renderedStatusProps, elementProps, sourceProps],
            stateAttributesMapping,
          }),
        );
      }}
    </Show>
  );
}

export interface AvatarImageState extends AvatarRootState {
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface AvatarImageProps extends BaseUIComponentProps<
  'img',
  AvatarImageState,
  JSX.ImgHTMLAttributes<HTMLImageElement>
> {
  /**
   * Callback fired when the loading status changes.
   */
  onLoadingStatusChange?: ((status: ImageLoadingStatus) => void) | undefined;
  /**
   * Whether the image element stays mounted and loads in place instead of being preloaded.
   * Supports `loading="lazy"` and optimized image components such as `next/image`.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace AvatarImage {
  export type State = AvatarImageState;
  export type Props = AvatarImageProps;
}
