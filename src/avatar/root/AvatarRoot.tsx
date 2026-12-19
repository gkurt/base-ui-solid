// Port of packages/react/src/avatar/root/AvatarRoot.tsx
// Solid: the component's `ref` stays in the element props; the context value is a static object
// with getters. The element is rendered as the provider's child so its children resolve the
// context (PORTING.md).
import { createMemo, omit, untrack, type Accessor } from 'solid-js';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { AvatarRootContext } from './AvatarRootContext';
import { avatarStateAttributesMapping } from './stateAttributesMapping';

/**
 * Displays a user's profile picture, initials, or fallback icon.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Avatar](https://base-ui.com/react/components/avatar)
 */
export function AvatarRoot(componentProps: AvatarRoot.Props) {
  const elementProps = omit(componentProps, 'class', 'render', 'style');

  // Solid: upstream's Image pushes each non-idle status into the Root's state from a layout effect.
  // Copying a signal through an effect is flagged by Solid (EFFECT_RELAY_TEAR), so the Image
  // registers its status accessor and the Root derives the status from it: the latest non-idle
  // value, and 'idle' when no image is registered (upstream resets to 'idle' on unmount).
  const [imageStatusSource, setImageStatusSource] = signal<Accessor<ImageLoadingStatus> | null>(
    null,
  );
  let lastStatus: ImageLoadingStatus = 'idle';
  const imageLoadingStatus = createMemo<ImageLoadingStatus>(() => {
    const source = imageStatusSource();
    if (!source) {
      lastStatus = 'idle';
      return 'idle';
    }
    const status = source();
    if (status !== 'idle') {
      lastStatus = status;
    }
    return lastStatus;
  });

  const registerImageLoadingStatus = (status: Accessor<ImageLoadingStatus>) => {
    setImageStatusSource(() => status);
    return () => setImageStatusSource((current) => (current === status ? null : current));
  };

  const state: AvatarRootState = {
    get imageLoadingStatus() {
      return imageLoadingStatus();
    },
  };

  const contextValue: AvatarRootContext = {
    get imageLoadingStatus() {
      return imageLoadingStatus();
    },
    registerImageLoadingStatus,
  };

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() =>
      useRenderElement('span', componentProps, {
        state,
        props: elementProps,
        stateAttributesMapping: avatarStateAttributesMapping,
      }),
    );

  return <AvatarRootContext value={contextValue}>{renderElement()}</AvatarRootContext>;
}

export type ImageLoadingStatus = 'idle' | 'loading' | 'loaded' | 'error';

export interface AvatarRootState {
  /**
   * The image loading status.
   */
  imageLoadingStatus: ImageLoadingStatus;
}

export interface AvatarRootProps extends BaseUIComponentProps<'span', AvatarRootState> {}

export namespace AvatarRoot {
  export type State = AvatarRootState;
  export type Props = AvatarRootProps;
}
