// Port of packages/react/src/tabs/root/TabsRootContext.ts
// Solid: the context value is a static object with getters; the getters below re-run when the
// tab map or the mounted panels change (upstream: new callback identities).
import { createContext, useContext } from 'solid-js';
import type { CompositeMetadata } from '../../internals/composite/list/CompositeList';
import type { TabsTab } from '../tab/TabsTab';
import type { TabsRoot } from './TabsRoot';

export interface TabsRootContext {
  /**
   * The currently active tab's value.
   */
  value: TabsTab.Value;
  /**
   * Callback for setting new value.
   */
  onValueChange: (value: TabsTab.Value, eventDetails: TabsRoot.ChangeEventDetails) => void;
  /**
   * The component orientation (layout flow direction).
   */
  orientation: 'horizontal' | 'vertical';
  /**
   * Gets the element of the Tab with the given value.
   */
  getTabElementBySelectedValue: (selectedValue: TabsTab.Value) => HTMLElement | null;
  /**
   * Gets the `id` attribute of the Tab that corresponds to the given TabPanel value.
   */
  getTabIdByPanelValue: (panelValue: TabsTab.Value) => string | undefined;
  /**
   * Gets the `id` attribute of the TabPanel that corresponds to the given Tab value.
   */
  getTabPanelIdByValue: (tabValue: TabsTab.Value) => string | undefined;
  /**
   * Solid: takes a source instead of upstream's `(panelValue, panelId)`; see TabsRoot.
   * Returns the unregister function.
   */
  registerMountedTabPanel: (source: MountedTabPanelSource) => () => void;
  setTabMap: (map: Map<Node, CompositeMetadata<TabsTab.Metadata>>) => void;
  /**
   * The position of the active tab relative to the previously active tab.
   */
  tabActivationDirection: TabsTab.ActivationDirection;
}

/**
 * @internal
 */
export const TabsRootContext = createContext<TabsRootContext | null>(null);

export function useTabsRootContext() {
  const context = useContext(TabsRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error('TabsRootContext is missing. Tabs parts must be placed within <Tabs.Root>.');
  }

  return context;
}

/**
 * Solid: a panel's registration as an accessor; `null` while it is not mounted.
 */
export type MountedTabPanelSource = () => { value: TabsTab.Value; id: string } | null;
