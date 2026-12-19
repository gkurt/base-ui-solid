// Port of packages/react/src/avatar/root/AvatarRoot.tsx
// Solid: the component's `ref` stays in the element props; the context value is a static object
// with getters. The element is rendered as the provider's child so its children resolve the
// context (PORTING.md).
import { omit, untrack } from 'solid-js';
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

  const [imageLoadingStatus, setImageLoadingStatus] = signal<ImageLoadingStatus>('idle');

  const state: AvatarRootState = {
    get imageLoadingStatus() {
      return imageLoadingStatus();
    },
  };

  const contextValue: AvatarRootContext = {
    get imageLoadingStatus() {
      return imageLoadingStatus();
    },
    setImageLoadingStatus,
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
