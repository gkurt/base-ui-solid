// Port of packages/react/src/avatar/root/AvatarRootContext.ts
// Solid: the context value is a static object; `imageLoadingStatus` is a getter.
import { createContext, useContext } from 'solid-js';
import type { ImageLoadingStatus } from './AvatarRoot';

export interface AvatarRootContext {
  imageLoadingStatus: ImageLoadingStatus;
  setImageLoadingStatus: (
    value: ImageLoadingStatus | ((prev: ImageLoadingStatus) => ImageLoadingStatus),
  ) => void;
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
