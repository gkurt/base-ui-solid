// Port of packages/react/src/avatar/fallback/AvatarFallback.tsx
// Solid: props and the context are read lazily (getters); the component's `ref` stays in the
// element props. `enabled` becomes a `<Show>`.
import { createEffect, omit, Show, untrack } from 'solid-js';
import { useTimeout } from '../../base-utils/useTimeout';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useAvatarRootContext } from '../root/AvatarRootContext';
import type { AvatarRootState } from '../root/AvatarRoot';
import { avatarStateAttributesMapping } from '../root/stateAttributesMapping';

/**
 * Rendered when the image fails to load or when no image is provided.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Avatar](https://base-ui.com/react/components/avatar)
 */
export function AvatarFallback(componentProps: AvatarFallback.Props) {
  const elementProps = omit(componentProps, 'class', 'render', 'delay', 'style');
  const delay = () => componentProps.delay ?? 0;

  const context = useAvatarRootContext();
  const [delayPassed, setDelayPassed] = signal(untrack(delay) === 0);
  const timeout = useTimeout();

  createEffect(delay, (currentDelay) => {
    if (currentDelay > 0) {
      timeout.start(currentDelay, () => setDelayPassed(true));
    } else {
      // Once the fallback is shown without a delay, keep it visible. Otherwise a later
      // change from no delay to a number would re-hide an already-visible fallback.
      setDelayPassed(true);
    }
    return timeout.clear;
  });

  const state: AvatarFallbackState = {
    get imageLoadingStatus() {
      return context.imageLoadingStatus;
    },
  };

  return (
    <Show
      when={context.imageLoadingStatus !== 'loaded' && (delay() === 0 || delayPassed())}
    >
      {(_shown) =>
        untrack(() =>
          useRenderElement('span', componentProps, {
            state,
            props: elementProps,
            stateAttributesMapping: avatarStateAttributesMapping,
          }),
        )
      }
    </Show>
  );
}

export interface AvatarFallbackState extends AvatarRootState {}

export interface AvatarFallbackProps extends BaseUIComponentProps<'span', AvatarFallbackState> {
  /**
   * How long to wait before showing the fallback. Specified in milliseconds.
   *
   * @default 0
   */
  delay?: number | undefined;
}

export namespace AvatarFallback {
  export type State = AvatarFallbackState;
  export type Props = AvatarFallbackProps;
}
