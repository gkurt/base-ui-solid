import { createEffect, createSignal, onCleanup, Show, type Accessor, type JSX } from 'solid-js';
import {
  buttonProps,
  createBaseUIId,
  createChangeEventDetails,
  createComposite,
  createControllableSignal,
  createStrictContext,
  renderElement,
  REASONS,
  useDirection,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type Orientation,
} from '../utils';

export type TabValue = any;
export type ActivationDirection = 'left' | 'right' | 'up' | 'down' | 'none';

export interface TabsRootState {
  orientation: Orientation;
  activationDirection: ActivationDirection;
}

interface TabsContextValue {
  value: Accessor<TabValue>;
  orientation: Accessor<Orientation>;
  activationDirection: Accessor<ActivationDirection>;
  select(value: TabValue, event: Event | undefined, tab?: HTMLElement): void;
  tabs: Map<TabValue, { id: string; el: HTMLElement }>;
  tabsVersion: Accessor<number>;
  registerTab(value: TabValue, id: string, el: HTMLElement): () => void;
  panelIds: Accessor<Map<TabValue, string>>;
  registerPanel(value: TabValue, id: string): () => void;
  panelElements: ReturnType<typeof createSignal<HTMLElement[]>>;
  state: TabsRootState;
}
const [TabsProvider, useTabs] = createStrictContext<TabsContextValue>('Tabs.Root');

interface TabsListContextValue {
  composite: ReturnType<typeof createComposite>;
  activateOnFocus: Accessor<boolean>;
  listEl: Accessor<HTMLElement | undefined>;
}
const [TabsListProvider, useTabsList] = createStrictContext<TabsListContextValue>('Tabs.List');

export interface TabsRootProps extends BaseUIComponentProps<'div', TabsRootState> {
  value?: TabValue;
  defaultValue?: TabValue;
  onValueChange?: (value: TabValue, details: BaseUIChangeEventDetails & { activationDirection: ActivationDirection }) => void;
  orientation?: Orientation;
}

const tabsMapping = {
  activationDirection: (v: ActivationDirection) => ({ 'data-activation-direction': v }),
};

/** Groups the tabs and the corresponding panels. Renders a `<div>`. */
function TabsRoot(props: TabsRootProps) {
  const [value, setValue] = createControllableSignal<TabValue>({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? 0,
  });
  const [direction, setDirection] = createSignal<ActivationDirection>('none');
  const orientation = () => props.orientation ?? 'horizontal';
  const tabs = new Map<TabValue, { id: string; el: HTMLElement }>();
  const [tabsVersion, setTabsVersion] = createSignal(0);
  const [panelIds, setPanelIds] = createSignal(new Map<TabValue, string>());
  const panelElements = createSignal<HTMLElement[]>([]);

  const computeDirection = (from: TabValue, to: TabValue): ActivationDirection => {
    const a = tabs.get(from)?.el;
    const b = tabs.get(to)?.el;
    if (!a || !b || a === b) return 'none';
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    if (orientation() === 'horizontal') {
      if (rb.left !== ra.left) return rb.left > ra.left ? 'right' : 'left';
      // jsdom / no layout: fall back to DOM order
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 'right' : 'left';
    }
    if (rb.top !== ra.top) return rb.top > ra.top ? 'down' : 'up';
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 'down' : 'up';
  };

  const state: TabsRootState = {
    get orientation() {
      return orientation();
    },
    get activationDirection() {
      return direction();
    },
  };

  const ctx: TabsContextValue = {
    value,
    orientation,
    activationDirection: direction,
    tabs,
    tabsVersion,
    panelIds,
    panelElements,
    state,
    select(next, event, tab) {
      if (Object.is(next, value())) return;
      const dir = computeDirection(value(), next);
      const details = Object.assign(createChangeEventDetails(REASONS.none, event, tab), { activationDirection: dir });
      props.onValueChange?.(next, details);
      if (details.isCanceled) return;
      setDirection(dir);
      setValue(next);
    },
    registerTab(v, id, el) {
      tabs.set(v, { id, el });
      setTabsVersion((n) => n + 1);
      return () => {
        if (tabs.get(v)?.el === el) tabs.delete(v);
        setTabsVersion((n) => n + 1);
      };
    },
    registerPanel(v, id) {
      setPanelIds((m) => new Map(m).set(v, id));
      return () =>
        setPanelIds((m) => {
          const copy = new Map(m);
          copy.delete(v);
          return copy;
        });
    },
  };

  return (
    <TabsProvider value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: tabsMapping,
        omit: ['value', 'defaultValue', 'onValueChange', 'orientation'],
      })}
    </TabsProvider>
  );
}

export interface TabsListProps extends BaseUIComponentProps<'div', TabsRootState> {
  /** Select a tab as soon as it receives focus through arrow keys. */
  activateOnFocus?: boolean;
  loopFocus?: boolean;
}

/** Groups the individual tab buttons. Renders a `<div>`. */
function TabsList(props: TabsListProps) {
  const tabs = useTabs();
  const [listEl, setListEl] = createSignal<HTMLElement>();
  const activateOnFocus = () => !!props.activateOnFocus;
  const composite = createComposite({
    orientation: tabs.orientation,
    loop: () => props.loopFocus ?? true,
    direction: useDirection(),
    onNavigate(_, el, event) {
      if (activateOnFocus()) el.click?.();
    },
  });
  // Keep the roving tabindex on the selected tab.
  createEffect(() => {
    tabs.tabsVersion();
    const entry = tabs.tabs.get(tabs.value());
    const i = composite.indexOf(entry?.el);
    if (i !== -1) composite.setHighlightedIndex(i);
  });
  return (
    <TabsListProvider value={{ composite, activateOnFocus, listEl }}>
      {renderElement({
        tag: 'div',
        props,
        state: tabs.state,
        stateAttributesMapping: tabsMapping,
        omit: ['activateOnFocus', 'loopFocus'],
        ref: setListEl,
        internal: {
          role: 'tablist',
          get 'aria-orientation'() {
            return tabs.orientation() === 'vertical' ? 'vertical' : undefined;
          },
          onKeyDown: composite.onKeyDown,
        },
      })}
    </TabsListProvider>
  );
}

export interface TabsTabState extends TabsRootState {
  active: boolean;
  disabled: boolean;
}

export interface TabsTabProps extends Omit<BaseUIComponentProps<'button', TabsTabState>, 'value'> {
  /** The value of the tab. Defaults to the tab's index. */
  value?: TabValue;
  disabled?: boolean;
  nativeButton?: boolean;
}

/** An individual interactive tab button. Renders a `<button>`. */
function TabsTab(props: TabsTabProps) {
  const tabs = useTabs();
  const list = useTabsList();
  const [el, setEl] = createSignal<HTMLElement>();
  const generatedId = createBaseUIId('tab');
  const id = () => (props.id as string | undefined) ?? generatedId;
  const value = () => (props.value !== undefined ? props.value : list.composite.indexOf(el()));
  const active = () => Object.is(tabs.value(), value());
  const disabled = () => !!props.disabled;

  createEffect(() => {
    const node = el();
    if (node) list.composite.register(node);
  });
  createEffect(() => {
    const node = el();
    const v = value();
    if (!node || v === -1) return;
    onCleanup(tabs.registerTab(v, id(), node));
  });

  const state: TabsTabState = {
    get orientation() {
      return tabs.orientation();
    },
    get activationDirection() {
      return tabs.activationDirection();
    },
    get active() {
      return active();
    },
    get disabled() {
      return disabled();
    },
  };

  return renderElement({
    tag: 'button',
    props,
    state,
    stateAttributesMapping: tabsMapping,
    omit: ['value', 'disabled', 'nativeButton'],
    ref: setEl,
    internal: [
      buttonProps({ disabled, native: () => props.nativeButton !== false, focusableWhenDisabled: () => true }),
      list.composite.itemProps(el),
      {
        role: 'tab',
        get id() {
          return id();
        },
        get 'aria-selected'() {
          return active();
        },
        get 'aria-controls'() {
          return tabs.panelIds().get(value());
        },
        onClick(event: MouseEvent) {
          if (disabled()) return;
          tabs.select(value(), event, event.currentTarget as HTMLElement);
        },
      },
    ],
  });
}

export interface TabsPanelState extends TabsRootState {
  hidden: boolean;
}
export interface TabsPanelProps extends Omit<BaseUIComponentProps<'div', TabsPanelState>, 'value'> {
  value?: TabValue;
  /** Keep the panel in the DOM while hidden. */
  keepMounted?: boolean;
}

/** A panel displayed when the corresponding tab is active. Renders a `<div>`. */
function TabsPanel(props: TabsPanelProps) {
  const tabs = useTabs();
  const [panels, setPanels] = tabs.panelElements;
  const [el, setEl] = createSignal<HTMLElement>();
  const generatedId = createBaseUIId('tabpanel');
  const id = () => (props.id as string | undefined) ?? generatedId;
  // A placeholder marker lets index-based panels keep their position while unmounted.
  const [marker, setMarker] = createSignal<HTMLElement>();
  const value = () => (props.value !== undefined ? props.value : panels().indexOf(marker()!));
  const open = () => Object.is(tabs.value(), value());

  createEffect(() => {
    const m = marker();
    if (!m) return;
    setPanels((prev) =>
      [...prev, m].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)),
    );
    onCleanup(() => setPanels((prev) => prev.filter((p) => p !== m)));
  });
  createEffect(() => {
    const v = value();
    if (v === -1) return;
    onCleanup(tabs.registerPanel(v, id()));
  });

  const state: TabsPanelState = {
    get orientation() {
      return tabs.orientation();
    },
    get activationDirection() {
      return tabs.activationDirection();
    },
    get hidden() {
      return !open();
    },
  };

  return (
    <>
      {props.value === undefined && <template ref={setMarker} data-tabs-panel-marker="" />}
      <Show when={open() || props.keepMounted}>
        {renderElement({
          tag: 'div',
          props,
          state,
          stateAttributesMapping: tabsMapping,
          omit: ['value', 'keepMounted'],
          ref: setEl,
          internal: {
            role: 'tabpanel',
            tabIndex: 0,
            get id() {
              return id();
            },
            get hidden() {
              return !open() || undefined;
            },
            get 'aria-labelledby'() {
              tabs.tabsVersion();
              return tabs.tabs.get(value())?.id;
            },
          },
        })}
      </Show>
    </>
  );
}

export interface TabsIndicatorProps extends BaseUIComponentProps<'span', TabsRootState> {}

/**
 * A visual indicator that can be styled to match the position of the active tab.
 * Exposes `--active-tab-{left,right,top,bottom,width,height}`. Renders a `<span>`.
 */
function TabsIndicator(props: TabsIndicatorProps) {
  const tabs = useTabs();
  const list = useTabsList();
  const [rect, setRect] = createSignal<{ left: number; right: number; top: number; bottom: number; width: number; height: number }>();

  createEffect(() => {
    tabs.tabsVersion();
    const tab = tabs.tabs.get(tabs.value())?.el;
    const listEl = list.listEl();
    if (!tab || !listEl) {
      setRect(undefined);
      return;
    }
    const measure = () => {
      const left = tab.offsetLeft - listEl.clientLeft;
      const top = tab.offsetTop - listEl.clientTop;
      const width = tab.offsetWidth;
      const height = tab.offsetHeight;
      setRect({
        left,
        top,
        width,
        height,
        right: listEl.scrollWidth - left - width,
        bottom: listEl.scrollHeight - top - height,
      });
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(listEl);
      ro.observe(tab);
      onCleanup(() => ro.disconnect());
    }
  });

  return (
    <Show when={rect()}>
      {renderElement({
        tag: 'span',
        props,
        state: tabs.state,
        stateAttributesMapping: tabsMapping,
        internal: {
          role: 'presentation',
          get style(): JSX.CSSProperties {
            const r = rect()!;
            return {
              '--active-tab-left': `${r.left}px`,
              '--active-tab-right': `${r.right}px`,
              '--active-tab-top': `${r.top}px`,
              '--active-tab-bottom': `${r.bottom}px`,
              '--active-tab-width': `${r.width}px`,
              '--active-tab-height': `${r.height}px`,
            };
          },
        },
      })}
    </Show>
  );
}

export const Tabs = { Root: TabsRoot, List: TabsList, Tab: TabsTab, Indicator: TabsIndicator, Panel: TabsPanel };
