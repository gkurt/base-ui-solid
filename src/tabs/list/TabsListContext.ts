// Port of packages/react/src/tabs/list/TabsListContext.ts
// Solid: the context value is a static object with getters.
import { createContext, useContext } from 'solid-js';

export interface TabsListContext {
  activateOnFocus: boolean;
  registerIndicatorUpdateListener: (listener: () => void) => () => void;
  registerTabResizeObserverElement: (element: HTMLElement) => () => void;
  tabsListElement: HTMLElement | null;
}

export const TabsListContext = createContext<TabsListContext | null>(null);

export function useTabsListContext() {
  const context = useContext(TabsListContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'TabsListContext is missing. TabsList parts must be placed within <Tabs.List>.',
    );
  }

  return context;
}
