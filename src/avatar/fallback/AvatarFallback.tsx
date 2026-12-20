// Port of packages/react/src/avatar/fallback/AvatarFallback.tsx
// Solid: props and the context are read lazily (getters); the component's `ref` stays in the
// element props. `enabled` becomes a `<Show>`.
// Solid-only: without a `render` prop, the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { createEffect, isStatic, omit, Show, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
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

  // Solid-only: see the header. The state maps to no attributes.
  const otherKeys = getOtherPropKeys(componentProps, FALLBACK_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  return (
    <Show
      when={context.imageLoadingStatus !== 'loaded' && (delay() === 0 || delayPassed())}
    >
      {(_shown) =>
        untrack(() => {
          if (fastPath) {
            const element = (
              <span
                class={resolveClassName(componentProps.class as any, state)}
                style={resolveStyle(componentProps.style as any, state)}
                ref={useMergedRefs<HTMLSpanElement>(componentProps.ref as any, null)!}
              >
                {componentProps.children}
              </span>
            ) as HTMLSpanElement;
            spreadOtherProps(element, componentProps, otherKeys!, FALLBACK_DIRECT_PROPS);
            return element;
          }
          return useRenderElement('span', componentProps, {
            state,
            props: omit(componentProps, 'class', 'render', 'delay', 'style'),
            stateAttributesMapping: avatarStateAttributesMapping,
          });
        })
      }
    </Show>
  );
}

const FALLBACK_DIRECT_PROPS = createDirectProps(
  ['class', 'render', 'delay', 'style', 'ref', 'children'],
  [],
);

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
