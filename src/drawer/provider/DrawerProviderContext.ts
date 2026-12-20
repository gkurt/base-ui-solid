// Port of packages/react/src/drawer/provider/DrawerProviderContext.ts
// Solid: the context defaults to `null` (see PORTING.md); `active` is a getter on a static value.
import { createContext, useContext } from 'solid-js';

export interface DrawerProviderContext {
  setDrawerOpen: (drawer: object, open: boolean) => void;
  removeDrawer: (drawer: object) => void;
  /**
   * Solid-only: registers a drawer's open state, which `active` reads. Returns the unregister
   * function.
   */
  registerDrawer: (drawer: object, open: () => boolean) => () => void;
  active: boolean;
  visualStateStore: DrawerVisualStateStore;
}

export const DrawerProviderContext = createContext<DrawerProviderContext | null>(null);

export interface DrawerVisualState {
  swipeProgress: number;
  frontmostHeight: number;
}

export interface DrawerVisualStateStore {
  getSnapshot: () => DrawerVisualState;
  subscribe: (listener: () => void) => () => void;
  set: (state: Partial<DrawerVisualState>) => void;
}

export function useDrawerProviderContext() {
  return useContext(DrawerProviderContext) ?? undefined;
}
