// Port of packages/react/src/tabs/panel/TabsPanel.tsx
// Solid:
// - Upstream returns `null` while unmounted; here the element renders inside `<Show>`, and the
//   element-scoped cleanups (list item and panel ref) run when `<Show>` removes it, since Solid
//   never calls refs with `null`.
// - The layout effect becomes a two-phase `createEffect`.
import { createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { inertValue } from '../../base-utils/inertValue';
import { useBaseUiId } from '../../internals/useBaseUiId';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import { tabsStateAttributesMapping } from '../root/stateAttributesMapping';
import { useTabsRootContext } from '../root/TabsRootContext';
import type { TabsRootState } from '../root/TabsRoot';
import type { TabsTab } from '../tab/TabsTab';
import * as TabsPanelDataAttributes from './TabsPanelDataAttributes';

const stateAttributesMapping: StateAttributesMapping<TabsPanelState> = {
  ...tabsStateAttributesMapping,
  ...transitionStatusMapping,
};

/**
 * A panel displayed when the corresponding tab is active.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Tabs](https://base-ui.com/react/components/tabs)
 */
export function TabsPanel(componentProps: TabsPanel.Props): JSX.Element {
  const elementProps = omit(componentProps, 'class', 'value', 'render', 'keepMounted', 'style');
  const keepMounted = () => componentProps.keepMounted ?? false;

  const rootContext = useTabsRootContext();
  const { getTabIdByPanelValue, registerMountedTabPanel } = rootContext;

  const id = useBaseUiId();

  const { ref: listItemRef, index } = useCompositeListItem();

  const open = () => componentProps.value === rootContext.value;
  const { mounted, transitionStatus, setMounted } = useTransitionStatus(open);
  const hidden = () => !mounted();

  const state: TabsPanelState = {
    get hidden() {
      return hidden();
    },
    get orientation() {
      return rootContext.orientation;
    },
    get tabActivationDirection() {
      return rootContext.tabActivationDirection;
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  const panelRef = { current: null as HTMLDivElement | null };

  const renderElement = () => {
    // Solid: element-scoped cleanups (see the header).
    onCleanup(() => {
      listItemRef(null);
      panelRef.current = null;
    });

    return untrack(() =>
      useRenderElement('div', componentProps, {
        state,
        ref: [listItemRef, panelRef],
        props: [
          {
            get 'aria-labelledby'() {
              return getTabIdByPanelValue(componentProps.value);
            },
            get hidden() {
              return hidden();
            },
            get id() {
              return id();
            },
            role: 'tabpanel',
            get tabindex() {
              return open() ? 0 : -1;
            },
            get inert() {
              return inertValue(!open());
            },
            get [TabsPanelDataAttributes.index as string]() {
              return index();
            },
          } as HTMLProps,
          elementProps,
        ],
        stateAttributesMapping,
      }),
    );
  };

  useOpenChangeComplete({
    get open() {
      return open();
    },
    ref: panelRef,
    onComplete() {
      if (!untrack(open)) {
        setMounted(false);
      }
    },
  });

  // Solid: registered once as a source the root derives its map from (see TabsRoot); upstream
  // registers from a layout effect keyed on these values.
  onCleanup(
    registerMountedTabPanel(() => {
      const panelId = id();
      // On React 17 `useId` resolves in a passive effect, so `id` is still
      // undefined during this layout effect on the first commit. Skip the
      // registration until the effect re-runs with the resolved id.
      if (panelId == null || (hidden() && !keepMounted())) {
        return null;
      }
      return { value: componentProps.value, id: panelId };
    }),
  );

  return <Show when={keepMounted() || mounted()}>{renderElement()}</Show>;
}

export interface TabsPanelMetadata {
  id?: string | undefined;
  value: TabsTab.Value;
}

export interface TabsPanelState extends TabsRootState {
  /**
   * Whether the component is hidden.
   */
  hidden: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface TabsPanelProps extends BaseUIComponentProps<'div', TabsPanelState> {
  /**
   * The value of the TabPanel. It will be shown when the Tab with the corresponding value is active.
   */
  value: TabsTab.Value;
  /**
   * Whether to keep the HTML element in the DOM while the panel is hidden.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace TabsPanel {
  export type Metadata = TabsPanelMetadata;
  export type State = TabsPanelState;
  export type Props = TabsPanelProps;
}
