// Port of packages/react/src/tabs/root/stateAttributesMapping.ts (verbatim)
import type { TabsRootState } from './TabsRoot';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import * as TabsRootDataAttributes from './TabsRootDataAttributes';

export const tabsStateAttributesMapping: StateAttributesMapping<TabsRootState> = {
  tabActivationDirection: (dir) => ({
    [TabsRootDataAttributes.activationDirection]: dir,
  }),
};
