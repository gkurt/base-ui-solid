import { createContext, createEffect, For, onCleanup, onSettled, Show, untrack, useContext, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  buttonProps,
  createBaseUIId,
  createChangeEventDetails,
  createControllableSignal,
  createDismissableLayer,
  createScrollLock,
  REASONS,
  type Align,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type Side,
  type TransitionStatus,
  createElementRef,
} from '../utils';
import { mergeProps, signal } from '../utils';
import { Menu } from '../menu';
import { Separator } from '../separator';
import {
  createListNavigation,
  createPopupRoot,
  PopupArrow,
  PopupBackdrop,
  PopupPortal,
  PopupPositioner,
  popupOpenMapping,
  renderEl,
  textOf,
  triggerOpenMapping,
  usePositionerContext,
  type PopupPortalProps,
  type PopupRootApi,
  type PositionerProps,
} from '../menu/shared';

type ItemsProp = Record<string, JSX.Element> | ReadonlyArray<{ label: JSX.Element; value: any }>;

interface SelectContextValue {
  root: PopupRootApi;
  nav: ReturnType<typeof createListNavigation>;
  listId: string;
  multiple: Accessor<boolean>;
  disabled: Accessor<boolean>;
  readOnly: Accessor<boolean>;
  required: Accessor<boolean>;
  value: Accessor<any>;
  hasValue: Accessor<boolean>;
  isSelected(value: any): boolean;
  select(value: any, event: Event): void;
  labelOf(value: any): JSX.Element;
  registerLabel(value: any, label: Accessor<string>): void;
  hasList: Accessor<boolean>;
  setHasList(v: boolean): void;
  setOpen(next: boolean, reason: string, event?: Event): boolean;
}

const SelectContext = createContext<SelectContextValue | null>(null);
const useSelect = (part: string) => {
  const ctx = useContext(SelectContext);
  if (!ctx) throw new Error(`Base UI Solid: <Select.${part}> must be used within <Select.Root>.`);
  return ctx;
};

const isEqual = (a: any, b: any) => Object.is(a, b);

function serialize(v: any): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'object' && 'value' in v) return String(v.value);
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

export interface SelectRootProps {
  children?: JSX.Element;
  value?: any;
  defaultValue?: any;
  onValueChange?: (value: any, details: BaseUIChangeEventDetails) => void;
  multiple?: boolean;
  /** Labels for values, used by Select.Value before the popup has ever rendered. */
  items?: ItemsProp;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  name?: string;
  form?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  /** Lock page scroll while open. Default `true`. */
  modal?: boolean;
  loopFocus?: boolean;
}

/** Groups all parts of the select. Renders a hidden input for form submission. */
function SelectRoot(props: SelectRootProps) {
  const root = createPopupRoot({
    open: () => props.open,
    defaultOpen: () => props.defaultOpen,
    onOpenChange: (o, d) => props.onOpenChange?.(o, d),
    onOpenChangeComplete: (o) => props.onOpenChangeComplete?.(o),
    disabled: () => !!props.disabled,
  });
  const [value, setValue] = createControllableSignal<any>({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? (props.multiple ? [] : null),
  });
  const [labels, setLabels] = signal<{ value: any; label: Accessor<string> }[]>([]);
  const [hasList, setHasList] = signal(false);
  const nav = createListNavigation({ loop: () => props.loopFocus ?? false });

  const isSelected = (v: any) => {
    const current = value();
    return props.multiple ? Array.isArray(current) && current.some((c) => isEqual(c, v)) : isEqual(current, v);
  };

  const ctx: SelectContextValue = {
    root,
    nav,
    listId: createBaseUIId('select-list'),
    multiple: () => !!props.multiple,
    disabled: () => !!props.disabled,
    readOnly: () => !!props.readOnly,
    required: () => !!props.required,
    value,
    hasValue: () => {
      const v = value();
      return props.multiple ? Array.isArray(v) && v.length > 0 : v != null;
    },
    isSelected,
    hasList,
    setHasList,
    setOpen: (next, reason, event) => (props.readOnly && next ? false : root.setOpen(next, reason, event)),
    select(v, event) {
      if (props.readOnly) return;
      let next: any;
      if (props.multiple) {
        const current: any[] = Array.isArray(value()) ? value() : [];
        next = isSelected(v) ? current.filter((c) => !isEqual(c, v)) : [...current, v];
      } else {
        next = v;
      }
      const details = createChangeEventDetails(REASONS.itemPress, event);
      if (props.multiple || !isSelected(v)) {
        props.onValueChange?.(next, details);
        if (!details.isCanceled) setValue(next);
      }
      if (!props.multiple) ctx.setOpen(false, REASONS.itemPress, event);
    },
    labelOf(v) {
      const items = props.items;
      if (Array.isArray(items)) {
        const found = items.find((i) => isEqual(i.value, v));
        if (found) return found.label;
      } else if (items && (typeof v === 'string' || typeof v === 'number') && String(v) in items) {
        return (items as Record<string, JSX.Element>)[String(v)];
      }
      const registered = labels().find((l) => isEqual(l.value, v));
      if (registered) return registered.label();
      if (v && typeof v === 'object' && 'label' in v) return v.label;
      return serialize(v);
    },
    registerLabel(v, label) {
      const entry = { value: v, label };
      setLabels((prev) => [...prev.filter((p) => !isEqual(p.value, v)), entry]);
    },
  };

  // Highlight the selected item (or the first) when opening.
  createEffect(
    () => ({ open: root.open(), popup: root.popupEl() }),
    ({ open, popup }) => {
    if (!open || !popup) return;
    queueMicrotask(() =>
      queueMicrotask(() => {
        if (!untrack(root.open)) return;
        const entries = nav.entries();
        const selectedIndex = entries.findIndex((e) => e.el.getAttribute('aria-selected') === 'true');
        const index = selectedIndex !== -1 ? selectedIndex : nav.first();
        if (index >= 0) nav.highlight(index);
        else popup.focus({ preventScroll: true });
      }),
    );
  });
  createEffect(
    root.open,
    (o) => {
      if (!o) nav.setHighlightedIndex(-1);
    },
    { defer: true },
  );

  // Return focus to the trigger on close.
  createEffect(
      root.open,
      (o) => {
        if (o) return;
        const popup = untrack(root.popupEl);
        const trigger = untrack(root.triggerEl);
        queueMicrotask(() => {
          const active = document.activeElement;
          if (!active || active === document.body || !active.isConnected || popup?.contains(active)) {
            trigger?.focus({ preventScroll: true });
          }
        });
      },
      { defer: true },
  );

  createDismissableLayer({
    enabled: root.open,
    elements: () => [root.triggerEl(), root.positionerEl()],
    onDismiss: (reason, event) => ctx.setOpen(false, reason, event),
  });
  createScrollLock(() => root.open() && (props.modal ?? true));

  const values = () => {
    const v = value();
    if (props.multiple) return Array.isArray(v) ? v : [];
    return v == null ? [] : [v];
  };

  return (
    <SelectContext value={ctx}>
      {props.children}
      <Show
        when={values().length > 0}
        fallback={
          <input type="hidden" name={props.name} form={props.form} value="" disabled={props.disabled} />
        }
      >
        <For each={values()}>
          {(v) => <input type="hidden" name={props.name} form={props.form} value={serialize(v)} disabled={props.disabled} />}
        </For>
      </Show>
    </SelectContext>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Trigger / Value / Icon
 * ----------------------------------------------------------------------------------------------*/

export interface SelectTriggerState {
  open: boolean;
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
  placeholder: boolean;
}
export interface SelectTriggerProps extends BaseUIComponentProps<'button', SelectTriggerState> {
  disabled?: boolean;
  nativeButton?: boolean;
}

function SelectTrigger(props: SelectTriggerProps) {
  const ctx = useSelect('Trigger');
  const disabled = () => !!props.disabled || ctx.disabled();
  const state: SelectTriggerState = {
    get open() {
      return ctx.root.open();
    },
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return ctx.readOnly();
    },
    get required() {
      return ctx.required();
    },
    get placeholder() {
      return !ctx.hasValue();
    },
  };
  return renderEl({
    tag: 'button',
    props,
    state,
    stateAttributesMapping: triggerOpenMapping,
    omit: ['disabled', 'nativeButton'],
    ref: (el) => ctx.root.setTriggerEl(el),
    internal: [
      buttonProps({ disabled, native: () => props.nativeButton !== false }),
      {
        role: 'combobox',
        'aria-haspopup': 'listbox',
        get 'aria-expanded'() {
          return ctx.root.open();
        },
        get 'aria-controls'() {
          return ctx.root.open() ? ctx.listId : undefined;
        },
        get 'aria-readonly'() {
          return ctx.readOnly() || undefined;
        },
        get 'aria-required'() {
          return ctx.required() || undefined;
        },
        onClick(event: MouseEvent) {
          if (disabled()) return;
          ctx.setOpen(!ctx.root.open(), REASONS.triggerPress, event);
        },
        onKeyDown(event: KeyboardEvent) {
          if (disabled() || ctx.root.open()) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            ctx.setOpen(true, REASONS.listNavigation, event);
          }
        },
      },
    ],
  });
}

export interface SelectValueState {
  value: any;
  placeholder: boolean;
}
export interface SelectValueProps extends Omit<BaseUIComponentProps<'span', SelectValueState>, 'children'> {
  children?: JSX.Element | ((value: any) => JSX.Element);
  placeholder?: JSX.Element;
}

/** The selected value's label (or a placeholder). Renders a `<span>`. */
function SelectValue(props: SelectValueProps) {
  const ctx = useSelect('Value');
  const state: SelectValueState = {
    get value() {
      return ctx.value();
    },
    get placeholder() {
      return !ctx.hasValue();
    },
  };
  const content = () => {
    const c = props.children;
    if (typeof c === 'function') return (c as (v: any) => JSX.Element)(ctx.value());
    if (c != null) return c;
    if (!ctx.hasValue()) return props.placeholder;
    const v = ctx.value();
    if (ctx.multiple()) {
      return (v as any[]).map((x) => {
        const l = ctx.labelOf(x);
        return typeof l === 'string' ? l : serialize(x);
      }).join(', ');
    }
    return ctx.labelOf(v);
  };
  return renderEl({
    tag: 'span',
    props: mergeProps(props, {
      get children() {
        return content();
      },
    }),
    state,
    omit: ['placeholder'],
  });
}

function SelectIcon(props: BaseUIComponentProps<'span', { open: boolean }>) {
  const ctx = useSelect('Icon');
  const state = {
    get open() {
      return ctx.root.open();
    },
  };
  return renderEl({
    tag: 'span',
    props,
    state,
    stateAttributesMapping: triggerOpenMapping,
    internal: { 'aria-hidden': 'true' },
  });
}

/* ------------------------------------------------------------------------------------------------
 * Popup parts
 * ----------------------------------------------------------------------------------------------*/

function SelectPortal(props: PopupPortalProps) {
  const ctx = useSelect('Portal');
  return <PopupPortal {...props} root={ctx.root} />;
}

function SelectPositioner(props: PositionerProps) {
  const ctx = useSelect('Positioner');
  return <PopupPositioner {...props} root={ctx.root} defaults={{ side: 'bottom', align: 'start', sideOffset: 0 }} />;
}

export interface SelectPopupState {
  open: boolean;
  side: Side;
  align: Align;
  transitionStatus: TransitionStatus;
}

function SelectPopup(props: BaseUIComponentProps<'div', SelectPopupState>) {
  const ctx = useSelect('Popup');
  const pos = usePositionerContext();
  const state: SelectPopupState = {
    get open() {
      return ctx.root.open();
    },
    get side() {
      return pos?.side() ?? 'bottom';
    },
    get align() {
      return pos?.align() ?? 'start';
    },
    get transitionStatus() {
      return ctx.root.transitionStatus();
    },
  };
  return renderEl({
    tag: 'div',
    props,
    state,
    stateAttributesMapping: popupOpenMapping,
    ref: (el) => ctx.root.setPopupEl(el),
    internal: {
      tabindex: -1,
      get role() {
        return ctx.hasList() ? undefined : 'listbox';
      },
      get id() {
        return ctx.hasList() ? undefined : ctx.listId;
      },
      get 'aria-multiselectable'() {
        return !ctx.hasList() && ctx.multiple() ? 'true' : undefined;
      },
      onKeyDown(event: KeyboardEvent) {
        if (event.key === 'Tab') {
          ctx.setOpen(false, REASONS.focusOut, event);
          return;
        }
        ctx.nav.onKeyDown(event);
      },
    },
  });
}

function SelectList(props: BaseUIComponentProps<'div', {}>) {
  const ctx = useSelect('List');
  ctx.setHasList(true);
  onCleanup(() => ctx.setHasList(false));
  return renderEl({
    tag: 'div',
    props,
    internal: {
      role: 'listbox',
      id: ctx.listId,
      get 'aria-multiselectable'() {
        return ctx.multiple() ? 'true' : undefined;
      },
    },
  });
}

function SelectArrow(props: BaseUIComponentProps<'div', any>) {
  const ctx = useSelect('Arrow');
  return <PopupArrow {...props} root={ctx.root} />;
}

function SelectBackdrop(props: BaseUIComponentProps<'div', any>) {
  const ctx = useSelect('Backdrop');
  return <PopupBackdrop {...props} root={ctx.root} />;
}

/* ------------------------------------------------------------------------------------------------
 * Items
 * ----------------------------------------------------------------------------------------------*/

export interface SelectItemState {
  selected: boolean;
  highlighted: boolean;
  disabled: boolean;
}
interface ItemContextValue {
  state: SelectItemState;
  setTextEl(el: HTMLElement): void;
}
const ItemContext = createContext<ItemContextValue | null>(null);

export interface SelectItemProps extends BaseUIComponentProps<'div', SelectItemState> {
  value?: any;
  disabled?: boolean;
  /** Text for typeahead and Select.Value when the content isn't plain text. */
  label?: string;
}

function SelectItem(props: SelectItemProps) {
  const ctx = useSelect('Item');
  const { ref: setEl, el, node: elNode } = createElementRef();
  const [textEl, setTextEl] = signal<HTMLElement>();
  const disabled = () => !!props.disabled;
  const value = () => (props.value === undefined ? null : props.value);
  const label = () => props.label ?? textEl()?.textContent ?? el()?.textContent ?? '';
  const highlighted = () => {
    const i = ctx.nav.indexOf(el());
    return i !== -1 && ctx.nav.highlightedIndex() === i;
  };

  onSettled(() => {
    const node = elNode();
    ctx.registerLabel(untrack(value), label);
    if (node) return ctx.nav.register({ el: node, label: () => textOf(textEl() ?? node, props.label), disabled });
  });

  const state: SelectItemState = {
    get selected() {
      return ctx.isSelected(value());
    },
    get highlighted() {
      return highlighted();
    },
    get disabled() {
      return disabled();
    },
  };

  return (
    <ItemContext value={{ state, setTextEl }}>
      {renderEl({
        tag: 'div',
        props,
        state,
        omit: ['value', 'disabled', 'label'],
        ref: setEl,
        internal: {
          role: 'option',
          tabindex: -1,
          get 'aria-selected'() {
            return state.selected;
          },
          get 'aria-disabled'() {
            return disabled() ? 'true' : undefined;
          },
          onFocus() {
            const i = ctx.nav.indexOf(el());
            if (i !== -1 && ctx.nav.highlightedIndex() !== i) ctx.nav.setHighlightedIndex(i);
          },
          onPointerMove(event: PointerEvent) {
            if (disabled() || event.pointerType === 'touch') return;
            const i = ctx.nav.indexOf(el());
            if (i !== -1 && (ctx.nav.highlightedIndex() !== i || document.activeElement !== el())) ctx.nav.highlight(i);
          },
          onPointerLeave() {
            if (highlighted()) {
              ctx.nav.setHighlightedIndex(-1);
              ctx.root.popupEl()?.focus({ preventScroll: true });
            }
          },
          onKeyDown(event: KeyboardEvent) {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              (event.currentTarget as HTMLElement).click();
            }
          },
          onClick(event: MouseEvent) {
            if (disabled()) return;
            ctx.select(value(), event);
          },
        },
      })}
    </ItemContext>
  );
}

function SelectItemText(props: BaseUIComponentProps<'span', {}>) {
  const item = useContext(ItemContext);
  return renderEl({ tag: 'span', props, ref: (el) => item?.setTextEl(el) });
}

function SelectItemIndicator(props: BaseUIComponentProps<'span', SelectItemState> & { keepMounted?: boolean }) {
  const item = useContext(ItemContext);
  if (!item) throw new Error('Base UI Solid: <Select.ItemIndicator> must be used within <Select.Item>.');
  return (
    <Show when={item.state.selected || props.keepMounted}>
      {renderEl({
        tag: 'span',
        props,
        state: item.state,
        omit: ['keepMounted'],
        internal: { 'aria-hidden': 'true' },
      })}
    </Show>
  );
}

export const Select = {
  Root: SelectRoot,
  Trigger: SelectTrigger,
  Value: SelectValue,
  Icon: SelectIcon,
  Portal: SelectPortal,
  Backdrop: SelectBackdrop,
  Positioner: SelectPositioner,
  Popup: SelectPopup,
  List: SelectList,
  Item: SelectItem,
  ItemText: SelectItemText,
  ItemIndicator: SelectItemIndicator,
  Group: Menu.Group,
  GroupLabel: Menu.GroupLabel,
  Separator,
  Arrow: SelectArrow,
};
