import { createEffect, Show, untrack, type Accessor } from 'solid-js';
import {
  buttonProps,
  createBaseUIId,
  createChangeEventDetails,
  createControllableSignal,
  createStrictContext,
  createTransitionStatus,
  signal,
  renderElement,
  REASONS,
  transitionAttributes,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type TransitionStatus,
} from '../utils';

export const openMapping = {
  open: (v: boolean) => (v ? { 'data-open': '' } : { 'data-closed': '' }),
};
export const panelOpenMapping = {
  open: (v: boolean) => (v ? { 'data-open': '' } : { 'data-closed': '' }),
  transitionStatus: (s: TransitionStatus) => transitionAttributes(s),
};
export const triggerOpenMapping = {
  open: (v: boolean) => (v ? { 'data-panel-open': '' } : null),
};

/**
 * Shared panel behaviour for Collapsible and Accordion: mount/unmount around the exit
 * animation and expose `--{prefix}-panel-height/width` for CSS height transitions.
 */
export function createCollapsiblePanel(options: {
  open: Accessor<boolean>;
  keepMounted: Accessor<boolean>;
  hiddenUntilFound: Accessor<boolean>;
  cssVarPrefix: string;
}) {
  const [el, setEl] = signal<HTMLElement>();
  const { mounted, status } = createTransitionStatus(options.open, el);
  const [size, setSize] = signal<{ height: number; width: number }>();

  // Measure the natural size whenever the panel opens or starts closing.
  createEffect(
    () => ({ node: el(), s: status() }),
    ({ node, s }) => {
      if (!node || !s) return;
      const prevHeight = node.style.height;
      node.style.height = 'auto';
      setSize({ height: node.scrollHeight, width: node.scrollWidth });
      node.style.height = prevHeight;
    },
  );

  const shouldRender = () => mounted() || options.open() || options.keepMounted() || options.hiddenUntilFound();
  const hidden = () => (options.open() || mounted() ? undefined : options.hiddenUntilFound() ? 'until-found' : true);

  const style = () => {
    const s = size();
    const p = options.cssVarPrefix;
    // While starting, report 0 so CSS can transition from 0 to the measured value.
    const h = status() === 'starting' || status() === 'ending' ? 0 : s?.height;
    const w = status() === 'starting' || status() === 'ending' ? 0 : s?.width;
    return {
      [`--${p}-panel-height`]: h == null ? 'auto' : `${h}px`,
      [`--${p}-panel-width`]: w == null ? 'auto' : `${w}px`,
    };
  };

  return { setEl, status, shouldRender, hidden, style };
}

export interface CollapsibleRootState {
  open: boolean;
  disabled: boolean;
}

interface CollapsibleContextValue {
  open: Accessor<boolean>;
  disabled: Accessor<boolean>;
  panelId: Accessor<string>;
  setPanelId(id: string): void;
  toggle(event: Event, trigger: Element): void;
  state: CollapsibleRootState;
}
const [CollapsibleProvider, useCollapsible] = createStrictContext<CollapsibleContextValue>('Collapsible.Root');

export interface CollapsibleRootProps extends BaseUIComponentProps<'div', CollapsibleRootState> {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails) => void;
  disabled?: boolean;
}

function CollapsibleRoot(props: CollapsibleRootProps) {
  const [open, setOpen] = createControllableSignal({
    value: () => props.open,
    defaultValue: () => props.defaultOpen ?? false,
  });
  const [panelId, setPanelId] = signal(createBaseUIId('collapsible-panel'));
  const state: CollapsibleRootState = {
    get open() {
      return open();
    },
    get disabled() {
      return !!props.disabled;
    },
  };
  const ctx: CollapsibleContextValue = {
    open,
    disabled: () => !!props.disabled,
    panelId,
    setPanelId,
    state,
    toggle(event, trigger) {
      const next = !open();
      const details = createChangeEventDetails(REASONS.triggerPress, event, trigger);
      props.onOpenChange?.(next, details);
      if (!details.isCanceled) setOpen(next);
    },
  };
  return (
    <CollapsibleProvider value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: openMapping,
        omit: ['open', 'defaultOpen', 'onOpenChange', 'disabled'],
      })}
    </CollapsibleProvider>
  );
}

export interface CollapsibleTriggerProps extends BaseUIComponentProps<'button', CollapsibleRootState> {
  nativeButton?: boolean;
}

function CollapsibleTrigger(props: CollapsibleTriggerProps) {
  const ctx = useCollapsible();
  return renderElement({
    tag: 'button',
    props,
    state: ctx.state,
    stateAttributesMapping: triggerOpenMapping,
    omit: ['nativeButton'],
    internal: [
      buttonProps({ disabled: ctx.disabled, native: () => props.nativeButton !== false }),
      {
        get 'aria-expanded'() {
          return ctx.open();
        },
        get 'aria-controls'() {
          return ctx.open() ? ctx.panelId() : undefined;
        },
        onClick: (e: MouseEvent) => !ctx.disabled() && ctx.toggle(e, e.currentTarget as Element),
      },
    ],
  });
}

export interface CollapsiblePanelState extends CollapsibleRootState {
  transitionStatus: TransitionStatus;
}
export interface CollapsiblePanelProps extends BaseUIComponentProps<'div', CollapsiblePanelState> {
  keepMounted?: boolean;
  hiddenUntilFound?: boolean;
}

function CollapsiblePanel(props: CollapsiblePanelProps) {
  const ctx = useCollapsible();
  // An explicit id on the panel wins (read once, like Base UI's id resolution).
  const explicitId = untrack(() => props.id);
  if (explicitId) ctx.setPanelId(explicitId);
  const panel = createCollapsiblePanel({
    open: ctx.open,
    keepMounted: () => !!props.keepMounted,
    hiddenUntilFound: () => !!props.hiddenUntilFound,
    cssVarPrefix: 'collapsible',
  });
  const state: CollapsiblePanelState = {
    get open() {
      return ctx.open();
    },
    get disabled() {
      return ctx.disabled();
    },
    get transitionStatus() {
      return panel.status();
    },
  };
  return (
    <Show when={panel.shouldRender()}>
      {renderElement({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: panelOpenMapping,
        omit: ['keepMounted', 'hiddenUntilFound'],
        ref: panel.setEl,
        internal: {
          get id() {
            return ctx.panelId();
          },
          // Solid 2.0 sets attributes by default, so 'until-found' survives (1.x needed attr:).
          get hidden() {
            return panel.hidden();
          },
          get style() {
            return panel.style();
          },
          onBeforeMatch: (e: Event) => ctx.toggle(e, e.currentTarget as Element),
        },
      })}
    </Show>
  );
}

export const Collapsible = { Root: CollapsibleRoot, Trigger: CollapsibleTrigger, Panel: CollapsiblePanel };
