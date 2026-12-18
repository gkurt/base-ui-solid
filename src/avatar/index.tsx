import { createEffect, Show, untrack, type Accessor } from 'solid-js';
import { createStrictContext, renderElement, signal, type BaseUIComponentProps } from '../utils';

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
  const [status, setStatus] = signal<ImageLoadingStatus>('idle');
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
  opts: {
    referrerPolicy?: Accessor<string | undefined>;
    crossOrigin?: Accessor<string | undefined>;
    /** Called on every status change, in the same tick it happens (no relay effect needed). */
    onChange?: (status: ImageLoadingStatus) => void;
  } = {},
) {
  const [status, setStatusSignal] = signal<ImageLoadingStatus>('idle');
  const setStatus = (s: ImageLoadingStatus) => {
    setStatusSignal(s);
    opts.onChange?.(s);
  };
  createEffect(
    () => ({ url: src(), referrerPolicy: opts.referrerPolicy?.(), crossOrigin: opts.crossOrigin?.() }),
    ({ url, referrerPolicy, crossOrigin }) => {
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
    if (referrerPolicy) img.referrerPolicy = referrerPolicy;
    if (crossOrigin) img.crossOrigin = crossOrigin as any;
    img.src = url;
    return () => {
      active = false;
    };
  });
  return status;
}

export interface AvatarImageProps extends BaseUIComponentProps<'img', AvatarRootState> {
  onLoadingStatusChange?: (status: ImageLoadingStatus) => void;
}

/** The image to be displayed in the avatar. Renders an `<img>` once loaded. */
function AvatarImage(props: AvatarImageProps) {
  const ctx = useAvatar();
  const status = createImageLoadingStatus(() => props.src as string | undefined, {
    referrerPolicy: () => props.referrerpolicy as string | undefined,
    crossOrigin: () => props.crossorigin as string | undefined,
    // Report straight to the root instead of relaying through an effect (Solid 2.0 flags
    // effect relays as EFFECT_RELAY_TEAR: the copy would lag one flush behind).
    onChange: (s) => {
      if (s === 'idle') return;
      props.onLoadingStatusChange?.(s);
      ctx.setStatus(s);
    },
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
  const [delayPassed, setDelayPassed] = signal(untrack(() => props.delay) === undefined);
  createEffect(
    () => props.delay,
    (delay) => {
      if (delay === undefined) return;
      const t = setTimeout(() => setDelayPassed(true), delay);
      return () => clearTimeout(t);
    },
  );
  return (
    <Show when={ctx.status() !== 'loaded' && delayPassed()}>
      {renderElement({ tag: 'span', props, state: ctx.state, stateAttributesMapping: statusMapping, omit: ['delay'] })}
    </Show>
  );
}

export const Avatar = { Root: AvatarRoot, Image: AvatarImage, Fallback: AvatarFallback };
