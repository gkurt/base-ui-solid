// Port of packages/react/src/avatar/root/AvatarRootContext.ts
// Solid: the context value is a static object; `imageLoadingStatus` is a getter, and the Image
// registers its status instead of setting the Root's.
import { createContext, useContext, type Accessor } from 'solid-js';
import type { ImageLoadingStatus } from './AvatarRoot';

export interface AvatarRootContext {
  imageLoadingStatus: ImageLoadingStatus;
  /**
   * Solid: replaces upstream's `setImageLoadingStatus`. The Image registers its status accessor;
   * the Root derives its status from it (see AvatarRoot). Returns the unregister function.
   */
  registerImageLoadingStatus: (status: Accessor<ImageLoadingStatus>) => () => void;
}

export const AvatarRootContext = createContext<AvatarRootContext | null>(null);

export function useAvatarRootContext() {
  const context = useContext(AvatarRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'AvatarRootContext is missing. Avatar parts must be placed within <Avatar.Root>.',
    );
  }
  return context;
}
