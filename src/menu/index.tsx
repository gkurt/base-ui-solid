import { createContext, createEffect, onCleanup, onSettled, Show, untrack, useContext, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  buttonProps,
  createBaseUIId,
  createChangeEventDetails,
  createControllableSignal,
  createDismissableLayer,
  createScrollLock,
  createStrictContext,
  signal,
  REASONS,
  useDirection,
  type Align,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type Side,
  type TransitionStatus,
  createElementRef,
} from '../utils';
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
  triggerOpenMapping,
  usePositionerContext,
  textOf,
  type PopupPortalProps,
  type PopupRootApi,
  type PositionerProps,
} from './shared';

/* ------------------------------------------------------------------------------------------------
 * Context
 * ----------------------------------------------------------------------------------------------*/

type OpenSource = 'first' | 'last' | 'pointer';

interface MenuContextValue {
  root: PopupRootApi;
  parent: MenuContextValue | undefined;
  nav: ReturnType<typeof createListNavigation>;
  treeId: string;
  popupId: string;
  isSubmenu: boolean;
  disabled: Accessor<boolean>;
  orientation: Accessor<'vertical' | 'horizontal'>;
  openOnHover: Accessor<boolean>;
  delay: Accessor<number>;
  highlightItemOnHover: Accessor<boolean>;
  openSource: Accessor<OpenSource>;
  /** Opens or closes this menu, recording how it was opened (to decide the initial highlight). */
  setOpen(next: boolean, reason: string, event?: Event, source?: OpenSource): boolean;
  /** Closes this menu and every menu above/below it in the tree (deepest first). */
  closeTree(event: Event | undefined, reason: string): void;
  child: Accessor<MenuContextValue | undefined>;
  setChild(child: MenuContextValue | undefined): void;
}

const MenuContext = createContext<MenuContextValue | null>(null);
const useMenu = (part: string) => {
  const ctx = useContext(MenuContext);
  if (!ctx) throw new Error(`Base UI Solid: <Menu.${part}> must be used within <Menu.Root>.`);
  return ctx;
};

export interface MenuRootProps {
  children?: JSX.Element;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  /** Whether keyboard navigation wraps around. Default `true`. */
  loopFocus?: boolean;
  orientation?: 'vertical' | 'horizontal';
  disabled?: boolean;
  /** Lock page scroll while open. Default `true` (root menus only). */
  modal?: boolean;
  /** Open the menu when hovering the trigger. Default `false` (`true` for submenus). */
  openOnHover?: boolean;
  /** Hover open delay in ms. Default `100`. */
  delay?: number;
  highlightItemOnHover?: boolean;
}

function createMenu(props: MenuRootProps, parent: MenuContextValue | undefined): MenuContextValue {
  const isSubmenu = !!parent;
  const root = createPopupRoot({
    open: () => props.open,
    defaultOpen: () => props.defaultOpen,
    onOpenChange: (o, d) => props.onOpenChange?.(o, d),
    onOpenChangeComplete: (o) => props.onOpenChangeComplete?.(o),
    disabled: () => !!props.disabled,
  });
  const [openSource, setOpenSource] = signal<OpenSource>('pointer');
  const [child, setChild] = signal<MenuContextValue>();
  // Plain mirror of the open source: the initial-highlight effect may run before a flush.
  let lastSource: OpenSource = 'pointer';
  const nav = createListNavigation({
    loop: () => props.loopFocus ?? true,
    orientation: () => props.orientation ?? 'vertical',
  });

  const ctx: MenuContextValue = {
    root,
    parent,
    nav,
    treeId: parent?.treeId ?? createBaseUIId('menu-tree'),
    popupId: createBaseUIId('menu-popup'),
    isSubmenu,
    disabled: () => !!props.disabled,
    orientation: () => props.orientation ?? 'vertical',
    openOnHover: () => props.openOnHover ?? isSubmenu,
    delay: () => props.delay ?? 100,
    highlightItemOnHover: () => props.highlightItemOnHover ?? true,
    openSource,
    child,
    setChild,
    setOpen(next, reason, event, source = 'pointer') {
      if (next) {
        lastSource = source;
        setOpenSource(source);
      }
      if (!next) untrack(child)?.setOpen(false, reason, event);
      return root.setOpen(next, reason, event);
    },
    closeTree(event, reason) {
      let top: MenuContextValue = ctx;
      while (top.parent) top = top.parent;
      top.setOpen(false, reason, event);
    },
  };

  // Submenus close with their parent and tell the parent which submenu is open.
  if (parent) {
    createEffect(
      () => parent.root.open(),
      (parentOpen) => {
        if (!parentOpen) ctx.setOpen(false, REASONS.none);
      },
    );
    createEffect(root.open, (isOpen) => {
      if (!isOpen) return;
      parent.setChild(ctx);
      return () => {
        if (untrack(parent.child) === ctx) parent.setChild(undefined);
      };
    });
  }

  // Reset highlight when closed.
  createEffect(
    root.open,
    (o) => {
      if (!o) nav.setHighlightedIndex(-1);
    },
    { defer: true },
  );

  // Initial focus/highlight once the popup is in the DOM.
  createEffect(
    () => ({ open: root.open(), popup: root.popupEl() }),
    ({ open, popup }) => {
    if (!open || !popup) return;
    const source = lastSource;
    queueMicrotask(() =>
      queueMicrotask(() => {
        if (!untrack(root.open)) return;
        if (source === 'first') nav.highlight(nav.first());
        else if (source === 'last') nav.highlight(nav.last());
        else popup.focus({ preventScroll: true });
      }),
    );
  });

  // Return focus to the trigger when closing with focus inside this menu's tree.
  createEffect(
      root.open,
      (o) => {
        if (o) return;
        const popup = untrack(root.popupEl);
        const trigger = untrack(root.triggerEl);
        queueMicrotask(() => {
          const active = document.activeElement as HTMLElement | null;
          const inTree =
            !active ||
            active === document.body ||
            !active.isConnected ||
            !!popup?.contains(active) ||
            !!active.closest?.(`[data-menu-tree="${ctx.treeId}"]:not([data-open])`);
          if (inTree) trigger?.focus({ preventScroll: true });
        });
      },
      { defer: true },
  );

  createDismissableLayer({
    enabled: root.open,
    elements: () => [root.triggerEl(), root.positionerEl(), root.popupEl()],
    onDismiss: (reason, event) => ctx.setOpen(false, reason, event),
  });

  if (!isSubmenu) createScrollLock(() => root.open() && (props.modal ?? true) && !props.openOnHover);

  return ctx;
}

/** Groups all parts of the menu. Doesn't render its own element. */
function MenuRoot(props: MenuRootProps) {
  const ctx = createMenu(props, undefined);
  return <MenuContext value={ctx}>{props.children}</MenuContext>;
}

/** Groups all parts of a submenu. Place it inside a parent Menu.Popup. */
function MenuSubmenuRoot(props: MenuRootProps) {
  const parent = useMenu('SubmenuRoot');
  const ctx = createMenu(props, parent);
  return <MenuContext value={ctx}>{props.children}</MenuContext>;
}

/* ------------------------------------------------------------------------------------------------
 * Trigger
 * ----------------------------------------------------------------------------------------------*/

export interface MenuTriggerState {
  open: boolean;
  disabled: boolean;
}

export interface MenuTriggerProps extends BaseUIComponentProps<'button', MenuTriggerState> {
  disabled?: boolean;
  nativeButton?: boolean;
}

function MenuTrigger(props: MenuTriggerProps) {
  const ctx = useMenu('Trigger');
  const disabled = () => !!props.disabled || ctx.disabled();
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(hoverTimer));
  const state: MenuTriggerState = {
    get open() {
      return ctx.root.open();
    },
    get disabled() {
      return disabled();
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
        'aria-haspopup': 'menu',
        get 'aria-expanded'() {
          return ctx.root.open();
        },
        get 'aria-controls'() {
          return ctx.root.open() ? ctx.popupId : undefined;
        },
        onClick(event: MouseEvent) {
          if (disabled()) return;
          const next = !ctx.root.open();
          ctx.setOpen(next, REASONS.triggerPress, event, event.detail === 0 ? 'first' : 'pointer');
        },
        onKeyDown(event: KeyboardEvent) {
          if (disabled()) return;
          const vertical = ctx.orientation() === 'vertical';
          if (event.key === (vertical ? 'ArrowDown' : 'ArrowRight')) {
            event.preventDefault();
            if (ctx.root.open()) ctx.nav.highlight(ctx.nav.first());
            else ctx.setOpen(true, REASONS.listNavigation, event, 'first');
          } else if (event.key === (vertical ? 'ArrowUp' : 'ArrowLeft')) {
            event.preventDefault();
            if (ctx.root.open()) ctx.nav.highlight(ctx.nav.last());
            else ctx.setOpen(true, REASONS.listNavigation, event, 'last');
          }
        },
        onPointerEnter(event: PointerEvent) {
          if (!ctx.openOnHover() || disabled() || event.pointerType === 'touch') return;
          clearTimeout(hoverTimer);
          hoverTimer = setTimeout(() => ctx.setOpen(true, REASONS.triggerHover, event), ctx.delay());
        },
        onPointerLeave() {
          clearTimeout(hoverTimer);
        },
      },
    ],
  });
}

/* ------------------------------------------------------------------------------------------------
 * Portal / Positioner / Popup / Arrow / Backdrop
 * ----------------------------------------------------------------------------------------------*/

function MenuPortal(props: PopupPortalProps) {
  const ctx = useMenu('Portal');
  return <PopupPortal {...props} root={ctx.root} />;
}

export type MenuPositionerProps = PositionerProps;

function MenuPositioner(props: MenuPositionerProps) {
  const ctx = useMenu('Positioner');
  return (
    <PopupPositioner
      {...props}
      root={ctx.root}
      defaults={
        ctx.isSubmenu
          ? { side: 'inline-end', align: 'start', sideOffset: 0 }
          : { side: 'bottom', align: 'center', sideOffset: 0 }
      }
    />
  );
}

export interface MenuPopupState {
  open: boolean;
  side: Side;
  align: Align;
  transitionStatus: TransitionStatus;
  nested: boolean;
}

export interface MenuPopupProps extends BaseUIComponentProps<'div', MenuPopupState> {}

function MenuPopup(props: MenuPopupProps) {
  const ctx = useMenu('Popup');
  const pos = usePositionerContext();
  const dir = useDirection();
  const state: MenuPopupState = {
    get open() {
      return ctx.root.open();
    },
    get side() {
      return pos?.side() ?? 'bottom';
    },
    get align() {
      return pos?.align() ?? 'center';
    },
    get transitionStatus() {
      return ctx.root.transitionStatus();
    },
    get nested() {
      return ctx.isSubmenu;
    },
  };
  return renderEl({
    tag: 'div',
    props,
    state,
    stateAttributesMapping: popupOpenMapping,
    ref: (el) => ctx.root.setPopupEl(el),
    internal: {
      role: 'menu',
      tabindex: -1,
      id: ctx.popupId,
      'data-menu-tree': ctx.treeId,
      get 'aria-orientation'() {
        return ctx.orientation();
      },
      onKeyDown(event: KeyboardEvent) {
        const popup = event.currentTarget as HTMLElement;
        // Solid portals bubble through the component tree; ignore events from nested submenus.
        if ((event.target as HTMLElement).closest('[role="menu"]') !== popup) return;
        if (event.key === 'Tab') {
          ctx.closeTree(event, REASONS.focusOut);
          return;
        }
        const closeKey = dir() === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
        if (ctx.isSubmenu && ctx.orientation() === 'vertical' && event.key === closeKey) {
          event.preventDefault();
          ctx.setOpen(false, REASONS.listNavigation, event);
          return;
        }
        ctx.nav.onKeyDown(event);
      },
    },
  });
}

function MenuArrow(props: BaseUIComponentProps<'div', any>) {
  const ctx = useMenu('Arrow');
  return <PopupArrow {...props} root={ctx.root} />;
}

function MenuBackdrop(props: BaseUIComponentProps<'div', any>) {
  const ctx = useMenu('Backdrop');
  return <PopupBackdrop {...props} root={ctx.root} />;
}

/* ------------------------------------------------------------------------------------------------
 * Items
 * ----------------------------------------------------------------------------------------------*/

/** Shared item behaviour: registration, highlight on hover/focus, keyboard activation. */
function createMenuItem(options: {
  ctx: MenuContextValue;
  disabled: Accessor<boolean>;
  label: Accessor<string | undefined>;
  onActivate?: (event: MouseEvent) => void;
  closeOnClick: Accessor<boolean>;
  /** The submenu opened by this item, when it's a SubmenuTrigger. */
  submenu?: () => MenuContextValue | undefined;
  /** Whether the item should stay highlighted while the pointer leaves (e.g. into its submenu). */
  keepHighlightOnLeave?: () => boolean;
}) {
  const { ctx } = options;
  // Element published after mount (see createElementRef): a ref writing a signal that the
  // item's own spread reads would loop (EFFECT_WRITES_OWN_SOURCE).
  const { ref: setEl, el, node: elNode } = createElementRef();
  const highlighted = () => {
    const i = ctx.nav.indexOf(el());
    return i !== -1 && ctx.nav.highlightedIndex() === i;
  };

  onSettled(() => {
    const node = elNode();
    if (node) return ctx.nav.register({ el: node, label: () => textOf(node, options.label()), disabled: options.disabled });
  });

  const internal = {
    tabindex: -1,
    get 'aria-disabled'() {
      return options.disabled() ? 'true' : undefined;
    },
    onFocus() {
      const i = ctx.nav.indexOf(el());
      if (i !== -1 && ctx.nav.highlightedIndex() !== i) ctx.nav.setHighlightedIndex(i);
    },
    onPointerMove(event: PointerEvent) {
      if (!ctx.highlightItemOnHover() || options.disabled() || event.pointerType === 'touch') return;
      const i = ctx.nav.indexOf(el());
      if (i !== -1 && (ctx.nav.highlightedIndex() !== i || document.activeElement !== el())) ctx.nav.highlight(i);
      // Hovering a sibling closes an open submenu.
      const open = ctx.child();
      if (open && open !== options.submenu?.()) open.setOpen(false, REASONS.triggerHover, event);
    },
    onPointerLeave(event: PointerEvent) {
      if (!ctx.highlightItemOnHover() || event.pointerType === 'touch') return;
      if (options.keepHighlightOnLeave?.()) return;
      if (highlighted()) {
        ctx.nav.setHighlightedIndex(-1);
        ctx.root.popupEl()?.focus({ preventScroll: true });
      }
    },
    onKeyDown(event: KeyboardEvent) {
      if (event.target !== event.currentTarget) return;
      const node = event.currentTarget as HTMLElement;
      const native = node.tagName === 'BUTTON' || node.tagName === 'A';
      if ((event.key === 'Enter' && !native) || event.key === ' ') {
        event.preventDefault();
        node.click();
      }
    },
    onClick(event: MouseEvent) {
      if (options.disabled()) {
        event.preventDefault();
        return;
      }
      options.onActivate?.(event);
      if (options.closeOnClick()) ctx.closeTree(event, REASONS.itemPress);
    },
  };

  return { el, setEl, highlighted, internal };
}

export interface MenuItemState {
  disabled: boolean;
  highlighted: boolean;
}

export interface MenuItemProps extends BaseUIComponentProps<'div', MenuItemState> {
  disabled?: boolean;
  /** Text used for typeahead when the content isn't plain text. */
  label?: string;
  /** Close the menu when clicked. Default `true`. */
  closeOnClick?: boolean;
}

function MenuItem(props: MenuItemProps) {
  const ctx = useMenu('Item');
  const item = createMenuItem({
    ctx,
    disabled: () => !!props.disabled,
    label: () => props.label,
    closeOnClick: () => props.closeOnClick ?? true,
  });
  const state: MenuItemState = {
    get disabled() {
      return !!props.disabled;
    },
    get highlighted() {
      return item.highlighted();
    },
  };
  return renderEl({
    tag: 'div',
    props,
    state,
    omit: ['disabled', 'label', 'closeOnClick'],
    ref: item.setEl,
    internal: [{ role: 'menuitem' }, item.internal],
  });
}

export interface MenuLinkItemProps extends BaseUIComponentProps<'a', MenuItemState> {
  label?: string;
  /** Close the menu when clicked. Default `false`. */
  closeOnClick?: boolean;
}

function MenuLinkItem(props: MenuLinkItemProps) {
  const ctx = useMenu('LinkItem');
  const item = createMenuItem({
    ctx,
    disabled: () => false,
    label: () => props.label,
    closeOnClick: () => props.closeOnClick ?? false,
  });
  const state: MenuItemState = {
    disabled: false,
    get highlighted() {
      return item.highlighted();
    },
  };
  return renderEl({
    tag: 'a',
    props,
    state,
    omit: ['label', 'closeOnClick'],
    ref: item.setEl,
    internal: [{ role: 'menuitem' }, item.internal],
  });
}

/* Checkbox item */

export interface MenuCheckboxItemState extends MenuItemState {
  checked: boolean;
}
const checkedMapping = {
  checked: (v: boolean) => (v ? { 'data-checked': '' } : { 'data-unchecked': '' }),
};
const [CheckboxItemProvider, useCheckboxItem] = createStrictContext<MenuCheckboxItemState>('Menu.CheckboxItem');

export interface MenuCheckboxItemProps extends BaseUIComponentProps<'div', MenuCheckboxItemState> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean, details: BaseUIChangeEventDetails) => void;
  disabled?: boolean;
  label?: string;
  /** Default `false`. */
  closeOnClick?: boolean;
}

function MenuCheckboxItem(props: MenuCheckboxItemProps) {
  const ctx = useMenu('CheckboxItem');
  const [checked, setChecked] = createControllableSignal({
    value: () => props.checked,
    defaultValue: () => props.defaultChecked ?? false,
  });
  const item = createMenuItem({
    ctx,
    disabled: () => !!props.disabled,
    label: () => props.label,
    closeOnClick: () => props.closeOnClick ?? false,
    onActivate(event) {
      const next = !checked();
      const details = createChangeEventDetails(REASONS.itemPress, event);
      props.onCheckedChange?.(next, details);
      if (!details.isCanceled) setChecked(next);
    },
  });
  const state: MenuCheckboxItemState = {
    get checked() {
      return checked();
    },
    get disabled() {
      return !!props.disabled;
    },
    get highlighted() {
      return item.highlighted();
    },
  };
  return (
    <CheckboxItemProvider value={state}>
      {renderEl({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: checkedMapping,
        omit: ['checked', 'defaultChecked', 'onCheckedChange', 'disabled', 'label', 'closeOnClick'],
        ref: item.setEl,
        internal: [
          {
            role: 'menuitemcheckbox',
            get 'aria-checked'() {
              return checked();
            },
          },
          item.internal,
        ],
      })}
    </CheckboxItemProvider>
  );
}

export interface ItemIndicatorProps extends BaseUIComponentProps<'span', any> {
  keepMounted?: boolean;
}

function MenuCheckboxItemIndicator(props: ItemIndicatorProps) {
  const state = useCheckboxItem();
  return (
    <Show when={state.checked || props.keepMounted}>
      {renderEl({
        tag: 'span',
        props,
        state,
        stateAttributesMapping: checkedMapping,
        omit: ['keepMounted'],
        internal: { 'aria-hidden': 'true' },
      })}
    </Show>
  );
}

/* Radio group + item */

interface RadioGroupContextValue {
  value: Accessor<unknown>;
  setValue(value: unknown, event: Event): void;
  disabled: Accessor<boolean>;
}
const [RadioGroupProvider, useRadioGroup] = createStrictContext<RadioGroupContextValue>('Menu.RadioGroup');

export interface MenuRadioGroupProps extends BaseUIComponentProps<'div', { disabled: boolean }> {
  value?: unknown;
  defaultValue?: unknown;
  onValueChange?: (value: any, details: BaseUIChangeEventDetails) => void;
  disabled?: boolean;
}

function MenuRadioGroup(props: MenuRadioGroupProps) {
  const [value, setValue] = createControllableSignal<unknown>({
    value: () => props.value,
    defaultValue: () => props.defaultValue,
  });
  const ctx: RadioGroupContextValue = {
    value,
    disabled: () => !!props.disabled,
    setValue(next, event) {
      const details = createChangeEventDetails(REASONS.itemPress, event);
      props.onValueChange?.(next, details);
      if (!details.isCanceled) setValue(next);
    },
  };
  const state = {
    get disabled() {
      return !!props.disabled;
    },
  };
  return (
    <RadioGroupProvider value={ctx}>
      {renderEl({
        tag: 'div',
        props,
        state,
        omit: ['value', 'defaultValue', 'onValueChange', 'disabled'],
        internal: { role: 'group' },
      })}
    </RadioGroupProvider>
  );
}

export interface MenuRadioItemProps extends BaseUIComponentProps<'div', MenuCheckboxItemState> {
  value: unknown;
  disabled?: boolean;
  label?: string;
  /** Default `false`. */
  closeOnClick?: boolean;
}

function MenuRadioItem(props: MenuRadioItemProps) {
  const ctx = useMenu('RadioItem');
  const group = useRadioGroup();
  const disabled = () => !!props.disabled || group.disabled();
  const checked = () => Object.is(group.value(), props.value);
  const item = createMenuItem({
    ctx,
    disabled,
    label: () => props.label,
    closeOnClick: () => props.closeOnClick ?? false,
    onActivate: (event) => !checked() && group.setValue(props.value, event),
  });
  const state: MenuCheckboxItemState = {
    get checked() {
      return checked();
    },
    get disabled() {
      return disabled();
    },
    get highlighted() {
      return item.highlighted();
    },
  };
  return (
    <CheckboxItemProvider value={state}>
      {renderEl({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: checkedMapping,
        omit: ['value', 'disabled', 'label', 'closeOnClick'],
        ref: item.setEl,
        internal: [
          {
            role: 'menuitemradio',
            get 'aria-checked'() {
              return checked();
            },
          },
          item.internal,
        ],
      })}
    </CheckboxItemProvider>
  );
}

/* Submenu trigger */

export interface MenuSubmenuTriggerState extends MenuItemState {
  open: boolean;
}
export interface MenuSubmenuTriggerProps extends BaseUIComponentProps<'div', MenuSubmenuTriggerState> {
  disabled?: boolean;
  label?: string;
}

function MenuSubmenuTrigger(props: MenuSubmenuTriggerProps) {
  const sub = useMenu('SubmenuTrigger');
  const parent = sub.parent;
  if (!parent) throw new Error('Base UI Solid: <Menu.SubmenuTrigger> must be inside <Menu.SubmenuRoot>.');
  const dir = useDirection();
  const disabled = () => !!props.disabled || sub.disabled();
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(hoverTimer));

  const item = createMenuItem({
    ctx: parent,
    disabled,
    label: () => props.label,
    closeOnClick: () => false,
    submenu: () => sub,
    keepHighlightOnLeave: () => sub.root.open(),
    onActivate: (event) => sub.setOpen(true, REASONS.triggerPress, event, event.detail === 0 ? 'first' : 'pointer'),
  });

  const state: MenuSubmenuTriggerState = {
    get disabled() {
      return disabled();
    },
    get highlighted() {
      return item.highlighted();
    },
    get open() {
      return sub.root.open();
    },
  };

  return renderEl({
    tag: 'div',
    props,
    state,
    stateAttributesMapping: triggerOpenMapping,
    omit: ['disabled', 'label'],
    ref: (el) => {
      item.setEl(el);
      sub.root.setTriggerEl(el);
    },
    internal: [
      item.internal,
      {
        role: 'menuitem',
        'aria-haspopup': 'menu',
        get 'aria-expanded'() {
          return sub.root.open();
        },
        onKeyDown(event: KeyboardEvent) {
          const openKey = dir() === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
          if (event.key === openKey && !disabled()) {
            event.preventDefault();
            event.stopPropagation();
            if (sub.root.open()) sub.nav.highlight(sub.nav.first());
            else sub.setOpen(true, REASONS.listNavigation, event, 'first');
          }
        },
        onPointerEnter(event: PointerEvent) {
          if (!sub.openOnHover() || disabled() || event.pointerType === 'touch') return;
          clearTimeout(hoverTimer);
          hoverTimer = setTimeout(() => sub.setOpen(true, REASONS.triggerHover, event), sub.delay());
        },
        onPointerLeave() {
          clearTimeout(hoverTimer);
        },
      },
    ],
  });
}

/* Group */

const GroupLabelContext = createContext<{ labelId: Accessor<string | undefined>; setLabelId(id: string): void } | null>(null);

function MenuGroup(props: BaseUIComponentProps<'div', {}>) {
  const [labelId, setLabelId] = signal<string>();
  return (
    <GroupLabelContext value={{ labelId, setLabelId }}>
      {renderEl({
        tag: 'div',
        props,
        internal: {
          role: 'group',
          get 'aria-labelledby'() {
            return labelId();
          },
        },
      })}
    </GroupLabelContext>
  );
}

function MenuGroupLabel(props: BaseUIComponentProps<'div', {}>) {
  const group = useContext(GroupLabelContext);
  const id = createBaseUIId('menu-group-label');
  const explicitId = untrack(() => props.id) as string | undefined;
  group?.setLabelId(explicitId || id);
  return renderEl({ tag: 'div', props, internal: { id, role: 'presentation' } });
}

export { GroupLabelContext as MenuGroupLabelContext };

export const Menu = {
  Root: MenuRoot,
  SubmenuRoot: MenuSubmenuRoot,
  Trigger: MenuTrigger,
  SubmenuTrigger: MenuSubmenuTrigger,
  Portal: MenuPortal,
  Positioner: MenuPositioner,
  Popup: MenuPopup,
  Arrow: MenuArrow,
  Backdrop: MenuBackdrop,
  Item: MenuItem,
  LinkItem: MenuLinkItem,
  CheckboxItem: MenuCheckboxItem,
  CheckboxItemIndicator: MenuCheckboxItemIndicator,
  RadioGroup: MenuRadioGroup,
  RadioItem: MenuRadioItem,
  RadioItemIndicator: MenuCheckboxItemIndicator,
  Group: MenuGroup,
  GroupLabel: MenuGroupLabel,
  Separator,
};
