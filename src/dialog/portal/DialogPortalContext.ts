// Port of packages/react/src/dialog/portal/DialogPortalContext.ts
// Solid: the context defaults to `null` (see PORTING.md), and the value is an accessor, so
// `keepMounted` can change without remounting the portal's content.
import { createContext, useContext, type Accessor } from 'solid-js';

export const DialogPortalContext = createContext<Accessor<boolean> | null>(null);

export function useDialogPortalContext() {
  const value = useContext(DialogPortalContext) ?? undefined;
  if (value === undefined) {
    throw new Error('<Dialog.Portal> is missing.');
  }
  return value;
}
