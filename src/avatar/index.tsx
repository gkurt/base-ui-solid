import { createEffect, createSignal, onCleanup, Show, type Accessor } from 'solid-js';
import { createStrictContext, renderElement, type BaseUIComponentProps } from '../utils';

export type ImageLoadingStatus = 'idle' | 'loading' | 'loaded' | 'error';
export interface AvatarRootState {
  imageLoadingStatus: ImageLoadingStatus;
}

interface AvatarContextValue {
  status: Accessor<ImageLoadingStatus>;
  setStatus(s: ImageLoadingStatus): void;
  state: AvatarRootState;
}
const [AvatarProvider, useAvatar] = createStrictContext<AvatarContextValue>('Avatar.Root');

// Base UI does not emit a data attribute for the loading status on Root.
const statusMapping = { imageLoadingStatus: () => null };

/** Displays a user's profile picture, initials, or fallback icon. Renders a `<span>`. */
function AvatarRoot(props: BaseUIComponentProps<'span', AvatarRootState>) {
  const [status, setStatus] = createSignal<ImageLoadingStatus>('idle');
  const state: AvatarRootState = {
    get imageLoadingStatus() {
      return status();
    },
  };
  return (
    <AvatarProvider value={{ status, setStatus, state }}>
      {renderElement({ tag: 'span', props, state, stateAttributesMapping: statusMapping })}
    </AvatarProvider>
  );
}

/** Preloads `src` with an off-DOM Image and reports the loading status. */
export function createImageLoadingStatus(
  src: Accessor<string | undefined>,
  opts: { referrerPolicy?: Accessor<string | undefined>; crossOrigin?: Accessor<string | undefined> } = {},
) {
  const [status, setStatus] = createSignal<ImageLoadingStatus>('idle');
  createEffect(() => {
    const url = src();
    if (!url) {
      setStatus('error');
      return;
    }
    let active = true;
    const img = new window.Image();
    const update = (s: ImageLoadingStatus) => () => active && setStatus(s);
    setStatus('loading');
    img.onload = update('loaded');
    img.onerror = update('error');
    if (opts.referrerPolicy?.()) img.referrerPolicy = opts.referrerPolicy()!;
    if (opts.crossOrigin?.()) img.crossOrigin = opts.crossOrigin()! as any;
    img.src = url;
    onCleanup(() => {
      active = false;
    });
  });
  return status;
}

export interface AvatarImageProps extends BaseUIComponentProps<'img', AvatarRootState> {
  onLoadingStatusChange?: (status: ImageLoadingStatus) => void;
}

/** The image to be displayed in the avatar. Renders an `<img>` once loaded. */
function AvatarImage(props: AvatarImageProps) {
  const ctx = useAvatar();
  const status = createImageLoadingStatus(() => props.src, {
    referrerPolicy: () => props.referrerPolicy as string | undefined,
    crossOrigin: () => props.crossOrigin as string | undefined,
  });
  createEffect(() => {
    const s = status();
    if (s === 'idle') return;
    props.onLoadingStatusChange?.(s);
    ctx.setStatus(s);
  });
  return (
    <Show when={status() === 'loaded'}>
      {renderElement({
        tag: 'img',
        props,
        state: ctx.state,
        stateAttributesMapping: statusMapping,
        omit: ['onLoadingStatusChange'],
        internal: { alt: '' },
      })}
    </Show>
  );
}

export interface AvatarFallbackProps extends BaseUIComponentProps<'span', AvatarRootState> {
  /** Wait this many ms before showing the fallback (avoids a flash while the image loads). */
  delay?: number;
}

/** Rendered when the image fails to load or when no image is provided. Renders a `<span>`. */
function AvatarFallback(props: AvatarFallbackProps) {
  const ctx = useAvatar();
  const [delayPassed, setDelayPassed] = createSignal(props.delay === undefined);
  createEffect(() => {
    if (props.delay === undefined) return;
    const t = setTimeout(() => setDelayPassed(true), props.delay);
    onCleanup(() => clearTimeout(t));
  });
  return (
    <Show when={ctx.status() !== 'loaded' && delayPassed()}>
      {renderElement({ tag: 'span', props, state: ctx.state, stateAttributesMapping: statusMapping, omit: ['delay'] })}
    </Show>
  );
}

export const Avatar = { Root: AvatarRoot, Image: AvatarImage, Fallback: AvatarFallback };
