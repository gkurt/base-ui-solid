import { createContext, createEffect, createSignal, onMount, Show, useContext, type Accessor } from 'solid-js';
import { createCollapsiblePanel, panelOpenMapping, triggerOpenMapping } from '../collapsible';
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
  type TransitionStatus,
} from '../utils';

export type AccordionValue = readonly any[];

export interface AccordionRootState {
  value: AccordionValue;
  disabled: boolean;
  orientation: Orientation;
}

interface AccordionContextValue {
  value: Accessor<AccordionValue>;
  disabled: Accessor<boolean>;
  orientation: Accessor<Orientation>;
  hiddenUntilFound: Accessor<boolean>;
  keepMounted: Accessor<boolean>;
  toggle(itemValue: any, nextOpen: boolean, event: Event | undefined, trigger?: Element): void;
  composite: ReturnType<typeof createComposite>;
  state: AccordionRootState;
}
const [AccordionProvider, useAccordion] = createStrictContext<AccordionContextValue>('Accordion.Root');

const rootMapping = { value: () => null };

export interface AccordionRootProps extends Omit<BaseUIComponentProps<'div', AccordionRootState>, 'onChange'> {
  value?: AccordionValue;
  defaultValue?: AccordionValue;
  onValueChange?: (value: AccordionValue, details: BaseUIChangeEventDetails) => void;
  /** Allow multiple items to be open at once. */
  multiple?: boolean;
  disabled?: boolean;
  orientation?: Orientation;
  loopFocus?: boolean;
  hiddenUntilFound?: boolean;
  keepMounted?: boolean;
}

/** Groups all parts of the accordion. Renders a `<div>`. */
function AccordionRoot(props: AccordionRootProps) {
  const [value, setValue] = createControllableSignal<AccordionValue>({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? [],
  });
  const orientation = () => props.orientation ?? 'vertical';
  const disabled = () => !!props.disabled;
  const composite = createComposite({
    orientation,
    loop: () => props.loopFocus ?? true,
    direction: useDirection(),
  });
  const state: AccordionRootState = {
    get value() {
      return value();
    },
    get disabled() {
      return disabled();
    },
    get orientation() {
      return orientation();
    },
  };
  const ctx: AccordionContextValue = {
    value,
    disabled,
    orientation,
    hiddenUntilFound: () => !!props.hiddenUntilFound,
    keepMounted: () => !!props.keepMounted,
    composite,
    state,
    toggle(itemValue, nextOpen, event, trigger) {
      const current = value();
      let next: AccordionValue;
      if (nextOpen) next = props.multiple ? [...current, itemValue] : [itemValue];
      else next = current.filter((v) => !Object.is(v, itemValue));
      const details = createChangeEventDetails(REASONS.triggerPress, event, trigger);
      props.onValueChange?.(next, details);
      if (!details.isCanceled) setValue(next);
    },
  };
  return (
    <AccordionProvider value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: rootMapping,
        omit: [
          'value', 'defaultValue', 'onValueChange', 'multiple', 'disabled', 'orientation',
          'loopFocus', 'hiddenUntilFound', 'keepMounted',
        ],
        internal: { onKeyDown: composite.onKeyDown },
      })}
    </AccordionProvider>
  );
}

export interface AccordionItemState extends AccordionRootState {
  open: boolean;
  index: number;
}

interface AccordionItemContextValue {
  open: Accessor<boolean>;
  disabled: Accessor<boolean>;
  triggerId: Accessor<string>;
  setTriggerId(id: string): void;
  panelId: Accessor<string>;
  setPanelId(id: string): void;
  toggle(event: Event, trigger: Element): void;
  state: AccordionItemState;
}
const AccordionItemContext = createContext<AccordionItemContextValue>();
const useAccordionItem = () => {
  const ctx = useContext(AccordionItemContext);
  if (!ctx) throw new Error('Base UI Solid: <Accordion.Item> context is missing.');
  return ctx;
};

const itemMapping = {
  value: () => null,
  open: (v: boolean) => (v ? { 'data-open': '' } : null),
};

export interface AccordionItemProps extends Omit<BaseUIComponentProps<'div', AccordionItemState>, 'value'> {
  /** Identifies the item. Defaults to a generated id. */
  value?: any;
  disabled?: boolean;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails) => void;
}

/** Groups an accordion header with the corresponding panel. Renders a `<div>`. */
function AccordionItem(props: AccordionItemProps) {
  const root = useAccordion();
  const fallbackValue = createBaseUIId('accordion-item');
  const itemValue = () => (props.value !== undefined ? props.value : fallbackValue);
  const open = () => root.value().some((v) => Object.is(v, itemValue()));
  const disabled = () => root.disabled() || !!props.disabled;
  const [triggerId, setTriggerId] = createSignal(createBaseUIId('accordion-trigger'));
  const [panelId, setPanelId] = createSignal(createBaseUIId('accordion-panel'));
  const [el, setEl] = createSignal<HTMLElement>();
  const [mounted, setMounted] = createSignal(false);
  onMount(() => setMounted(true));
  const index = () => {
    const node = el();
    if (!mounted() || !node?.parentElement) return -1;
    const rootEl = node.parentElement;
    return [...rootEl.children].filter((c) => c.hasAttribute('data-accordion-item')).indexOf(node);
  };

  const state: AccordionItemState = {
    get value() {
      return root.value();
    },
    get disabled() {
      return disabled();
    },
    get orientation() {
      return root.orientation();
    },
    get open() {
      return open();
    },
    get index() {
      return index();
    },
  };

  const ctx: AccordionItemContextValue = {
    open,
    disabled,
    triggerId,
    setTriggerId,
    panelId,
    setPanelId,
    state,
    toggle(event, trigger) {
      const next = !open();
      const details = createChangeEventDetails(REASONS.triggerPress, event, trigger);
      props.onOpenChange?.(next, details);
      if (details.isCanceled) return;
      root.toggle(itemValue(), next, event, trigger);
    },
  };

  return (
    <AccordionItemContext.Provider value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: itemMapping,
        omit: ['value', 'disabled', 'onOpenChange'],
        ref: setEl,
        internal: { 'data-accordion-item': '' },
      })}
    </AccordionItemContext.Provider>
  );
}

/** A heading that labels the corresponding panel. Renders an `<h3>`. */
function AccordionHeader(props: BaseUIComponentProps<'h3', AccordionItemState>) {
  const item = useAccordionItem();
  return renderElement({ tag: 'h3', props, state: item.state, stateAttributesMapping: itemMapping });
}

export interface AccordionTriggerProps extends BaseUIComponentProps<'button', AccordionItemState> {
  nativeButton?: boolean;
}

/** A button that opens and closes the corresponding panel. Renders a `<button>`. */
function AccordionTrigger(props: AccordionTriggerProps) {
  const root = useAccordion();
  const item = useAccordionItem();
  if (props.id) item.setTriggerId(props.id as string);
  const [el, setEl] = createSignal<HTMLElement>();
  createEffect(() => {
    const e = el();
    if (e) root.composite.register(e);
  });
  return renderElement({
    tag: 'button',
    props,
    state: item.state,
    stateAttributesMapping: { ...itemMapping, ...triggerOpenMapping },
    omit: ['nativeButton'],
    ref: setEl,
    internal: [
      buttonProps({ disabled: item.disabled, native: () => props.nativeButton !== false }),
      {
        get id() {
          return item.triggerId();
        },
        get 'aria-expanded'() {
          return item.open();
        },
        get 'aria-controls'() {
          return item.open() ? item.panelId() : undefined;
        },
        onClick: (e: MouseEvent) => !item.disabled() && item.toggle(e, e.currentTarget as Element),
      },
    ],
  });
}

export interface AccordionPanelState extends AccordionItemState {
  transitionStatus: TransitionStatus;
}
export interface AccordionPanelProps extends BaseUIComponentProps<'div', AccordionPanelState> {
  keepMounted?: boolean;
  hiddenUntilFound?: boolean;
}

/** A collapsible panel with the accordion item contents. Renders a `<div>`. */
function AccordionPanel(props: AccordionPanelProps) {
  const root = useAccordion();
  const item = useAccordionItem();
  if (props.id) item.setPanelId(props.id as string);
  const panel = createCollapsiblePanel({
    open: item.open,
    keepMounted: () => props.keepMounted ?? root.keepMounted(),
    hiddenUntilFound: () => props.hiddenUntilFound ?? root.hiddenUntilFound(),
    cssVarPrefix: 'accordion',
  });
  const state: AccordionPanelState = Object.defineProperties({} as AccordionPanelState, {
    ...Object.getOwnPropertyDescriptors(item.state),
    transitionStatus: { enumerable: true, get: () => panel.status() },
  });
  return (
    <Show when={panel.shouldRender()}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: { ...itemMapping, ...panelOpenMapping },
        omit: ['keepMounted', 'hiddenUntilFound'],
        ref: panel.setEl,
        internal: {
          role: 'region',
          get id() {
            return item.panelId();
          },
          get 'aria-labelledby'() {
            return item.triggerId();
          },
          get 'attr:hidden'() {
            const h = panel.hidden();
            return h === true ? '' : h;
          },
          get style() {
            return panel.style();
          },
          onBeforeMatch: (e: Event) => item.toggle(e, e.currentTarget as Element),
        },
      })}
    </Show>
  );
}

export const Accordion = {
  Root: AccordionRoot,
  Item: AccordionItem,
  Header: AccordionHeader,
  Trigger: AccordionTrigger,
  Panel: AccordionPanel,
};
