// Port of packages/react/src/tabs/root/TabsRoot.tsx
// Solid:
// - Props are read lazily; the context value and the state are objects with getters.
// - The activation direction, computed during render upstream and synced to state by a layout
//   effect, is a writable derived signal (PORTING.md: React's derived-state pattern).
// - The element renders inside the providers (as `CompositeList`'s child) so the children
//   resolve the contexts.
// - Solid-only: without a `render` prop the element is rendered with its state attributes bound
//   directly and the user's other props spread separately (see `utils/directProps.ts`).
import { createEffect, createMemo, createSignal, isStatic, omit, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../../base-utils/useControlled';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps, Orientation as BaseOrientation } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import type { CompositeMetadata } from '../../internals/composite/list/CompositeList';
import { TabsRootContext, type MountedTabPanelSource } from './TabsRootContext';
import { tabsStateAttributesMapping } from './stateAttributesMapping';
import type { TabsTab } from '../tab/TabsTab';
import type { TabsPanel } from '../panel/TabsPanel';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';

interface ActivationDirectionState {
  previousValue: TabsTab.Value;
  tabActivationDirection: TabsTab.ActivationDirection;
}

/**
 * Groups the tabs and the corresponding panels.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Tabs](https://base-ui.com/react/components/tabs)
 */
export function TabsRoot(componentProps: TabsRoot.Props): JSX.Element {
  const orientation = () => componentProps.orientation ?? 'horizontal';

  // Track whether the user explicitly provided a defined `defaultValue` prop.
  // Used to determine if we should honor a disabled tab selection.
  const hasExplicitDefaultValueProp = untrack(() => componentProps.defaultValue !== undefined);
  // Solid: read once, as `useControlled` reads its default once.
  const defaultValueProp = untrack(() =>
    componentProps.defaultValue === undefined ? 0 : componentProps.defaultValue,
  );

  const tabPanelRefs = { current: [] as (HTMLElement | null)[] };
  // Solid: upstream's panels register their id from a layout effect once mounted. Relaying it
  // through an effect leaves `aria-controls` a flush behind the selection (EFFECT_RELAY_TEAR), so
  // each panel registers a source once and the map is derived from the registered sources. A later
  // registration for the same value takes ownership, as upstream's map update does.
  const [mountedTabPanelSources, setMountedTabPanelSources] = signal<MountedTabPanelSource[]>([]);
  const mountedTabPanels = createMemo(() => {
    const map = new Map<TabsTab.Value, string>();
    for (const source of mountedTabPanelSources()) {
      const registration = source();
      if (registration) {
        map.set(registration.value, registration.id);
      }
    }
    return map;
  });

  const [value, setValue] = useControlled<TabsTab.Value>({
    controlled: () => componentProps.value,
    default: defaultValueProp,
    name: 'Tabs',
    state: 'value',
  });

  const isControlled = () => componentProps.value !== undefined;

  const [tabMap, setTabMap] = signal<TabMap>(new Map());
  const lastKnownTabElementRef = { current: undefined as Node | undefined };

  // Used by the indicator to measure the active tab.
  const getTabElementBySelectedValue = (selectedValue: TabsTab.Value) =>
    findTab(tabMap(), selectedValue)?.[0] ?? null;

  // Compute activation direction during render when value changes so children see
  // the correct direction on their very first render after the selection update.
  // The previous value snapshot is stored in state and synced after commit.
  // https://github.com/mui/base-ui/issues/3873
  // Solid: one writable derived signal holds the snapshot and the direction; its compute is
  // upstream's render-phase adjustment, and the layout-effect sync is the value it returns.
  const [activationDirectionState, setActivationDirectionState] =
    createSignal<ActivationDirectionState>(
      (prev) => {
        const currentValue = value();
        const currentTabMap = tabMap();
        if (prev === undefined) {
          return { previousValue: currentValue, tabActivationDirection: 'none' };
        }

        const { previousValue } = prev;
        if (previousValue === currentValue) {
          return prev;
        }

        const tabActivationDirection = computeActivationDirection(
          previousValue,
          currentValue,
          untrack(orientation),
          currentTabMap,
        );
        let nextPreviousValue = currentValue;

        // When a new tab is added and selected in the same controlled update,
        // the tab element may not yet be registered in tabMap, so direction was
        // computed from a value-based fallback. Keep the previous value snapshot
        // stale so we re-compute from DOM positions once tabMap is up to date.
        if (
          previousValue != null &&
          currentValue != null &&
          findTab(currentTabMap, currentValue) == null
        ) {
          nextPreviousValue = previousValue;
        }

        if (
          prev.previousValue === nextPreviousValue &&
          prev.tabActivationDirection === tabActivationDirection
        ) {
          return prev;
        }

        return { previousValue: nextPreviousValue, tabActivationDirection };
      },
      { ownedWrite: true },
    );
  const tabActivationDirection = () => activationDirectionState().tabActivationDirection;

  const onValueChange = (newValue: TabsTab.Value, eventDetails: TabsRoot.ChangeEventDetails) => {
    const activationDirection = computeActivationDirection(
      untrack(value),
      newValue,
      untrack(orientation),
      untrack(tabMap),
    );

    eventDetails.activationDirection = activationDirection;

    componentProps.onValueChange?.(newValue, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    // Tab values can be functions, which React would otherwise call as state updaters.
    setValue(() => newValue);
  };

  const notifyAutomaticValueChange = (
    nextValue: TabsTab.Value,
    reason: TabsRoot.ChangeEventReason,
  ) => {
    componentProps.onValueChange?.(
      nextValue,
      createChangeEventDetails(reason, undefined, undefined, {
        activationDirection: 'none',
      }),
    );
  };

  const registerMountedTabPanel = (source: MountedTabPanelSource) => {
    setMountedTabPanelSources((prev) => [...prev, source]);
    return () => {
      setMountedTabPanelSources((prev) => prev.filter((entry) => entry !== source));
    };
  };

  // get the `id` attribute of <Tabs.Panel> to set as the value of `aria-controls` on <Tabs.Tab>
  const getTabPanelIdByValue = (tabValue: TabsTab.Value) => mountedTabPanels().get(tabValue);

  // get the `id` attribute of <Tabs.Tab> to set as the value of `aria-labelledby` on <Tabs.Panel>
  const getTabIdByPanelValue = (tabPanelValue: TabsTab.Value) =>
    findTab(tabMap(), tabPanelValue)?.[1].id;

  const tabsContextValue: TabsRootContext = {
    getTabElementBySelectedValue,
    getTabIdByPanelValue,
    getTabPanelIdByValue,
    onValueChange,
    get orientation() {
      return orientation();
    },
    registerMountedTabPanel,
    setTabMap: (map) => setTabMap(() => map),
    get tabActivationDirection() {
      return tabActivationDirection();
    },
    get value() {
      return value();
    },
  };

  // Implicit uncontrolled selections are still automatic changes, so notify
  // once when the tabs first register. Explicit defaults are treated as user-owned.
  const shouldNotifyInitialValueChangeRef = { current: !hasExplicitDefaultValueProp };
  // useControlled warns if defaultValue changes after mount, but the
  // disabled-default honor policy below still needs a stable initial value.
  const initialDefaultValueRef = { current: defaultValueProp };
  // An explicit defaultValue can intentionally point at a disabled tab on mount.
  // Once that selection becomes valid, later disabled states should fall back.
  const shouldHonorDisabledDefaultValueRef = { current: hasExplicitDefaultValueProp };

  // Uncontrolled roots own automatic fallback. Controlled roots keep the exact
  // value supplied by the parent, even when that tab is disabled or missing.
  createEffect(
    () => [isControlled(), tabMap(), value()] as const,
    ([controlled, currentTabMap, currentValue]) => {
      if (controlled) {
        return;
      }

      function commitAutomaticValueChange(
        fallbackValue: TabsTab.Value,
        fallbackReason: TabsRoot.ChangeEventReason,
      ) {
        setValue(() => fallbackValue);
        // Automatic fallbacks are not directional transitions; reset the direction
        // alongside the value so the batched commit keeps both in sync.
        setActivationDirectionState({
          previousValue: fallbackValue,
          tabActivationDirection: 'none',
        });
        notifyAutomaticValueChange(fallbackValue, fallbackReason);
        // Mark the initial notification as delivered only after the consumer
        // callback returns. The fallback value is queued first so automatic
        // consistency updates are not cancelable through a throwing handler.
        shouldNotifyInitialValueChangeRef.current = false;
      }

      if (currentTabMap.size === 0) {
        // A Suspense boundary outside the root can clean up layout effects while
        // keeping the previous tabs connected. Don't treat that as removal.
        // The ref is only set once tabs have registered.
        if (currentValue !== null && lastKnownTabElementRef.current?.isConnected === false) {
          commitAutomaticValueChange(null, REASONS.missing);
        }
        return;
      }

      lastKnownTabElementRef.current = currentTabMap.keys().next().value;

      const selectedTabMetadata = findTab(currentTabMap, currentValue)?.[1];
      const selectionIsDisabled = selectedTabMetadata?.disabled;
      const selectionIsMissing = selectedTabMetadata == null && currentValue !== null;

      if (!selectionIsDisabled && currentValue === initialDefaultValueRef.current) {
        shouldHonorDisabledDefaultValueRef.current = false;
      }

      if (
        shouldHonorDisabledDefaultValueRef.current &&
        selectionIsDisabled &&
        currentValue === initialDefaultValueRef.current
      ) {
        return;
      }

      const shouldNotifyInitialValueChange = shouldNotifyInitialValueChangeRef.current;

      if (selectionIsDisabled || selectionIsMissing) {
        // Fall back to the first non-disabled tab.
        let fallbackValue: TabsTab.Value = null;
        for (const tabMetadata of currentTabMap.values()) {
          if (!tabMetadata.disabled) {
            fallbackValue = tabMetadata.value ?? null;
            break;
          }
        }

        if (currentValue === fallbackValue) {
          // Already at the fallback value; no commit or notification needed,
          // but record that the implicit-initial transition has resolved.
          shouldNotifyInitialValueChangeRef.current = false;
          return;
        }

        let fallbackReason: TabsRoot.ChangeEventReason = REASONS.missing;

        if (shouldNotifyInitialValueChange) {
          fallbackReason = REASONS.initial;
        } else if (selectionIsDisabled) {
          fallbackReason = REASONS.disabled;
        }

        commitAutomaticValueChange(fallbackValue, fallbackReason);
        return;
      }

      if (shouldNotifyInitialValueChange && selectedTabMetadata != null) {
        notifyAutomaticValueChange(currentValue, REASONS.initial);
        shouldNotifyInitialValueChangeRef.current = false;
      }
    },
  );

  const state: TabsRootState = {
    get orientation() {
      return orientation();
    },
    get tabActivationDirection() {
      return tabActivationDirection();
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  const directPath =
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  // Solid: called from the list's children, so the element resolves the contexts.
  const renderElement = () =>
    untrack(() => {
      if (directPath) {
        const element = (
          <div
            data-orientation={orientation()}
            data-activation-direction={tabActivationDirection()}
            class={resolveClassName(componentProps.class as any, state)}
            style={resolveStyle(componentProps.style as any, state)}
            ref={useMergedRefs<HTMLElement>(componentProps.ref as any, undefined) ?? undefined}
          >
            {componentProps.children}
          </div>
        ) as HTMLElement;
        spreadOtherProps(element, componentProps, otherKeys!, DIRECT_PROPS);
        return element;
      }
      return useRenderElement('div', componentProps, {
        state,
        props: omit(
          componentProps,
          'class',
          'defaultValue',
          'onValueChange',
          'orientation',
          'render',
          'value',
          'style',
        ),
        stateAttributesMapping: tabsStateAttributesMapping,
      });
    });

  return (
    <TabsRootContext value={tabsContextValue}>
      <CompositeList<TabsPanel.Metadata> elementsRef={tabPanelRefs}>
        {renderElement()}
      </CompositeList>
    </TabsRootContext>
  );
}

const DIRECT_PROPS = createDirectProps(
  [
    'class',
    'defaultValue',
    'onValueChange',
    'orientation',
    'render',
    'value',
    'style',
    'ref',
    'children',
  ],
  ['data-orientation', 'data-activation-direction'],
);

type TabMap = Map<Node, CompositeMetadata<TabsTab.Metadata>>;

// Returns the `[element, metadata]` entry of the Tab with the given value.
function findTab(tabMap: TabMap, value: TabsTab.Value) {
  for (const entry of tabMap) {
    if (value === entry[1].value) {
      return entry as [HTMLElement, CompositeMetadata<TabsTab.Metadata>];
    }
  }

  return undefined;
}

function computeActivationDirection(
  oldValue: TabsTab.Value | null,
  newValue: TabsTab.Value | null,
  orientation: 'horizontal' | 'vertical',
  tabMap: TabMap,
): TabsTab.ActivationDirection {
  if (oldValue == null || newValue == null) {
    return 'none';
  }

  const [positionProp, backward, forward] =
    orientation === 'horizontal'
      ? (['left', 'left', 'right'] as const)
      : (['top', 'up', 'down'] as const);

  const oldTab = findTab(tabMap, oldValue)?.[0];
  const newTab = findTab(tabMap, newValue)?.[0];

  if (oldTab == null || newTab == null) {
    // Fallback for dynamic tabs: when a tab element isn't registered yet
    // (e.g. added and selected in the same update), infer direction from
    // the values themselves. Works for comparable types (numbers, strings).
    if (
      oldTab !== newTab &&
      (typeof oldValue === 'number' || typeof oldValue === 'string') &&
      typeof oldValue === typeof newValue
    ) {
      return newValue > oldValue ? forward : backward;
    }
    return 'none';
  }

  const oldPosition = oldTab.getBoundingClientRect()[positionProp];
  const newPosition = newTab.getBoundingClientRect()[positionProp];

  if (newPosition < oldPosition) {
    return backward;
  }
  if (newPosition > oldPosition) {
    return forward;
  }

  return 'none';
}

export type TabsRootOrientation = BaseOrientation;

export interface TabsRootState {
  /**
   * The component orientation.
   */
  orientation: TabsRoot.Orientation;
  /**
   * The direction used for tab activation.
   */
  tabActivationDirection: TabsTab.ActivationDirection;
}

export interface TabsRootProps extends BaseUIComponentProps<'div', TabsRootState> {
  /**
   * The value of the currently active `Tab`. Use when the component is controlled.
   * When the value is `null`, no Tab will be active.
   */
  value?: TabsTab.Value | undefined;
  /**
   * The default value. Use when the component is not controlled.
   * When the value is `null`, no Tab will be active.
   * @default 0
   */
  defaultValue?: TabsTab.Value | undefined;
  /**
   * The component orientation (layout flow direction).
   * @default 'horizontal'
   */
  orientation?: TabsRoot.Orientation | undefined;
  /**
   * Callback invoked when new value is being set.
   *
   * The event `reason` is `'none'` for user-initiated changes, such as a click
   * or keyboard navigation; `'initial'` for the first automatic selection or
   * fallback in uncontrolled roots when `defaultValue` is omitted or
   * `undefined`, including when the implicit initial value is disabled or
   * missing; `'disabled'` for automatic fallback when the selected tab becomes
   * disabled in uncontrolled roots; or `'missing'` for automatic fallback when
   * the selected tab is removed, or when an explicit `defaultValue` never
   * matches a mounted tab in uncontrolled roots.
   *
   * For automatic changes, the selected value can be `null` when no enabled Tab
   * is available as a fallback.
   *
   * Automatic changes cannot be canceled; calling `eventDetails.cancel()` for
   * `'initial'`, `'disabled'`, or `'missing'` has no effect.
   */
  onValueChange?:
    ((value: TabsTab.Value, eventDetails: TabsRoot.ChangeEventDetails) => void) | undefined;
}

export type TabsRootChangeEventReason =
  typeof REASONS.none | typeof REASONS.disabled | typeof REASONS.missing | typeof REASONS.initial;
export type TabsRootChangeEventDetails = BaseUIChangeEventDetails<
  TabsRoot.ChangeEventReason,
  { activationDirection: TabsTab.ActivationDirection }
>;

export namespace TabsRoot {
  export type State = TabsRootState;
  export type Props = TabsRootProps;
  export type Orientation = TabsRootOrientation;
  export type ChangeEventReason = TabsRootChangeEventReason;
  export type ChangeEventDetails = TabsRootChangeEventDetails;
}
