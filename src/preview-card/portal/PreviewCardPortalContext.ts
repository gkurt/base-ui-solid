// Port of packages/react/src/preview-card/portal/PreviewCardPortalContext.ts
// Solid: the context defaults to `null` (see PORTING.md), and the value is an accessor, so
// `keepMounted` can change without remounting the portal's content.
import { createContext, useContext, type Accessor } from 'solid-js';

export const PreviewCardPortalContext = createContext<Accessor<boolean> | null>(null);

export function usePreviewCardPortalContext() {
  const value = useContext(PreviewCardPortalContext) ?? undefined;
  if (value === undefined) {
    throw new Error('<PreviewCard.Portal> is missing.');
  }
  return value;
}
