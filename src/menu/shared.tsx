import { createContext, createEffect, onCleanup, Show, untrack, useContext, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Portal } from '@solidjs/web';
import {
  createAnchorPositioning,
  createChangeEventDetails,
  createControllableSignal,
  createTransitionStatus,
  renderElement,
  signal,
  transitionAttributes,
  type Align,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type Side,
  type TransitionStatus,
} from '../utils';

/**
 * Previously memoized children to work around children re-creation in utils/mergeProps.
 * That is fixed centrally now, so this is a plain alias kept for existing call sites.
 */
export const renderEl: typeof renderElement = renderElement;

/* ------------------------------------------------------------------------------------------------
 * Popup root: open state + elements + transition status, shared by Menu / Select / Tooltip.
 * ----------------------------------------------------------------------------------------------*/

export interface PopupRootApi {
  open: Accessor<boolean>;
  mounted: Accessor<boolean>;
  transitionStatus: Accessor<TransitionStatus>;
  triggerEl: Accessor<HTMLElement | undefined>;
  setTriggerEl(el: HTMLElement | undefined): void;
  popupEl: Accessor<HTMLElement | undefined>;
  setPopupEl(el: HTMLElement | undefined): void;
  positionerEl: Accessor<HTMLElement | undefined>;
  setPositionerEl(el: HTMLElement | undefined): void;
  /** Requests an open change; returns false if the change was canceled. */
  setOpen(next: boolean, reason: string, event?: Event, trigger?: Element): boolean;
  /** Reason of the last applied open change. */
  lastReason: Accessor<string | undefined>;
}

export function createPopupRoot(options: {
  open: () => boolean | undefined;
  defaultOpen: () => boolean | undefined;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  disabled?: () => boolean;
}): PopupRootApi {
  const [open, setOpenInternal] = createControllableSignal({
    value: options.open,
    defaultValue: () => options.defaultOpen() ?? false,
  });
  const [triggerEl, setTriggerEl] = signal<HTMLElement>();
  const [popupEl, setPopupEl] = signal<HTMLElement>();
  const [positionerEl, setPositionerEl] = signal<HTMLElement>();
  const [lastReason, setLastReason] = signal<string>();
  const { mounted, status } = createTransitionStatus(open, popupEl);

  createEffect(
    () => [mounted(), status()] as const,
    ([m, s], prev) => {
      if (!prev) return;
      if (prev[0] && !m) options.onOpenChangeComplete?.(false);
      else if (m && s === 'idle' && prev[1] === 'starting') options.onOpenChangeComplete?.(true);
    },
  );

  return {
    open,
    mounted,
    transitionStatus: status,
    triggerEl,
    setTriggerEl,
    popupEl,
    setPopupEl,
    positionerEl,
    setPositionerEl,
    lastReason,
    setOpen(next, reason, event, trigger) {
      if (untrack(open) === next) return true;
      if (next && options.disabled?.()) return false;
      const details = createChangeEventDetails(reason, event, trigger);
      options.onOpenChange?.(next, details);
      if (details.isCanceled) return false;
      setLastReason(reason);
      setOpenInternal(next);
      return true;
    },
  };
}

export const popupOpenMapping = {
  open: (v: boolean) => (v ? { 'data-open': '' } : { 'data-closed': '' }),
  transitionStatus: (s: TransitionStatus) => transitionAttributes(s),
};
export const triggerOpenMapping = {
  open: (v: boolean) => (v ? { 'data-popup-open': '' } : null),
};

/* ------------------------------------------------------------------------------------------------
 * Portal
 * ----------------------------------------------------------------------------------------------*/

export interface PopupPortalProps {
  children?: JSX.Element;
  /** Keep the portal contents in the DOM while closed. */
  keepMounted?: boolean;
  /** Where to portal into (defaults to document.body). */
  container?: Element | ShadowRoot;
}

const KeepMountedContext = createContext<Accessor<boolean>>(() => false);
export const usePortalKeepMounted = () => useContext(KeepMountedContext);

export function PopupPortal(props: PopupPortalProps & { root: PopupRootApi }) {
  return (
    <Show when={props.root.mounted() || props.root.open() || props.keepMounted}>
      <Portal mount={props.container}>
        <KeepMountedContext value={() => !!props.keepMounted}>{props.children}</KeepMountedContext>
      </Portal>
    </Show>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Positioner + Arrow
 * ----------------------------------------------------------------------------------------------*/

export interface PositionerContextValue {
  side: Accessor<Side>;
  align: Accessor<Align>;
  anchorHidden: Accessor<boolean>;
  arrowStyles: Accessor<JSX.CSSProperties>;
  setArrowEl(el: HTMLElement | undefined): void;
}
const PositionerContext = createContext<PositionerContextValue | null>(null);
export const usePositionerContext = () => useContext(PositionerContext) ?? undefined;

export interface PositionerState {
  open: boolean;
  side: Side;
  align: Align;
  anchorHidden: boolean;
}

export interface PositionerProps extends BaseUIComponentProps<'div', PositionerState> {
  side?: Side;
  align?: Align;
  sideOffset?: number;
  alignOffset?: number;
  collisionPadding?: number;
  /** Element to position against instead of the trigger. */
  anchor?: Element | (() => Element | undefined | null) | null;
  positionMethod?: 'absolute' | 'fixed';
}

const positionerOmit = ['side', 'align', 'sideOffset', 'alignOffset', 'collisionPadding', 'anchor', 'positionMethod'] as const;

export function PopupPositioner(
  props: PositionerProps & {
    root: PopupRootApi;
    defaults: { side: Side; align: Align; sideOffset?: number; alignOffset?: number };
    /** Extra internal props (e.g. pointer handlers for hoverable popups). */
    internal?: Record<string, any>;
  },
) {
  const { root } = props;
  const keepMounted = usePortalKeepMounted();
  const [arrowEl, setArrowEl] = signal<HTMLElement>();
  const positioning = createAnchorPositioning({
    anchor: () => {
      const a = props.anchor;
      if (typeof a === 'function') return a();
      return a ?? root.triggerEl();
    },
    floating: root.positionerEl,
    arrow: arrowEl,
    enabled: () => root.mounted() || root.open(),
    side: () => props.side ?? props.defaults.side,
    align: () => props.align ?? props.defaults.align,
    sideOffset: () => props.sideOffset ?? props.defaults.sideOffset ?? 0,
    alignOffset: () => props.alignOffset ?? props.defaults.alignOffset ?? 0,
    collisionPadding: () => props.collisionPadding ?? 5,
    positionMethod: () => props.positionMethod ?? 'absolute',
  });

  const state: PositionerState = {
    get open() {
      return root.open();
    },
    get side() {
      return positioning.side();
    },
    get align() {
      return positioning.align();
    },
    get anchorHidden() {
      return positioning.anchorHidden();
    },
  };

  const ctx: PositionerContextValue = {
    side: positioning.side,
    align: positioning.align,
    anchorHidden: positioning.anchorHidden,
    arrowStyles: positioning.arrowStyles,
    setArrowEl,
  };

  return (
    <PositionerContext value={ctx}>
      {renderEl({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: { open: popupOpenMapping.open },
        omit: [...positionerOmit, 'root', 'defaults', 'internal'],
        ref: (el) => root.setPositionerEl(el),
        internal: [
          {
            role: 'presentation',
            'data-base-ui-layer': '',
            get hidden() {
              return !root.mounted() && !root.open() && keepMounted() ? true : undefined;
            },
            get style() {
              return { ...positioning.floatingStyles(), 'z-index': 50 };
            },
          },
          props.internal,
        ],
      })}
    </PositionerContext>
  );
}

export interface ArrowState {
  open: boolean;
  side: Side;
  align: Align;
}

export function PopupArrow(props: BaseUIComponentProps<'div', ArrowState> & { root: PopupRootApi }) {
  const pos = usePositionerContext();
  const state: ArrowState = {
    get open() {
      return props.root.open();
    },
    get side() {
      return pos?.side() ?? 'bottom';
    },
    get align() {
      return pos?.align() ?? 'center';
    },
  };
  return renderEl({
    tag: 'div',
    props,
    state,
    stateAttributesMapping: { open: popupOpenMapping.open },
    omit: ['root'],
    ref: (el) => pos?.setArrowEl(el),
    internal: {
      'aria-hidden': 'true',
      get style() {
        return pos?.arrowStyles();
      },
    },
  });
}

export interface BackdropState {
  open: boolean;
  transitionStatus: TransitionStatus;
}
export function PopupBackdrop(props: BaseUIComponentProps<'div', BackdropState> & { root: PopupRootApi }) {
  const state: BackdropState = {
    get open() {
      return props.root.open();
    },
    get transitionStatus() {
      return props.root.transitionStatus();
    },
  };
  return (
    <Show when={props.root.mounted() || props.root.open()}>
      {renderEl({
        tag: 'div',
        props,
        state,
        stateAttributesMapping: popupOpenMapping,
        omit: ['root'],
        internal: {
          role: 'presentation',
          style: { position: 'fixed', inset: '0', 'user-select': 'none' },
        },
      })}
    </Show>
  );
}

/* ------------------------------------------------------------------------------------------------
 * List navigation + typeahead for menus and listboxes. DOM focus follows the highlight.
 * ----------------------------------------------------------------------------------------------*/

export interface ListEntry {
  el: HTMLElement;
  label: () => string;
  disabled: () => boolean;
}

export function createListNavigation(options: {
  loop: () => boolean;
  orientation?: () => 'vertical' | 'horizontal';
  onHighlight?: (index: number, entry: ListEntry | undefined) => void;
}) {
  const [registered, setRegistered] = signal<ListEntry[]>([]);
  const [highlighted, setHighlighted] = signal(-1);
  // Plain mirrors: Solid 2.0 signal writes are only readable after a flush, but keyboard
  // handling needs the latest value immediately (e.g. several keys within one tick).
  let current = -1;
  let list: ListEntry[] = [];
  const setHighlightedIndex = (i: number) => {
    current = i;
    setHighlighted(i);
  };
  const highlightedIndex = () => (highlighted(), current);

  // Sorted by DOM order on read: refs register before nodes are attached.
  const sortEntries = (l: ListEntry[]) =>
    [...l].sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const entries = () => (registered(), sortEntries(list));

  /** Registers an entry; returns its unregister function. */
  const register = (entry: ListEntry) => {
    list = [...list, entry];
    setRegistered(list);
    return () => {
      list = list.filter((e) => e !== entry);
      setRegistered(list);
    };
  };

  const indexOf = (el: HTMLElement | undefined) => (el ? entries().findIndex((e) => e.el === el) : -1);

  const highlight = (index: number, focus = true) => {
    setHighlightedIndex(index);
    const entry = entries()[index];
    options.onHighlight?.(index, entry);
    if (focus && entry) {
      // preventScroll: the popup may not be positioned yet on open; scroll within it instead.
      entry.el.focus({ preventScroll: true });
      // Scroll only the list container (scrollIntoView would also scroll the document).
      const list = entry.el.closest<HTMLElement>('[role="menu"], [role="listbox"]');
      if (list && list.scrollHeight > list.clientHeight) {
        const top = entry.el.offsetTop;
        const bottom = top + entry.el.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top;
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
      }
    }
  };

  const step = (from: number, dir: 1 | -1): number => {
    const list = entries();
    const n = list.length;
    if (n === 0) return -1;
    let i = from;
    for (let tries = 0; tries < n; tries++) {
      i += dir;
      if (i < 0 || i >= n) {
        if (!options.loop()) return from;
        i = (i + n) % n;
      }
      if (!list[i].disabled()) return i;
    }
    return from;
  };
  const first = () => step(-1, 1);
  const last = () => step(entries().length, -1);

  let typeBuffer = '';
  let typeTimer: ReturnType<typeof setTimeout> | undefined;
  const typeahead = (char: string) => {
    clearTimeout(typeTimer);
    typeTimer = setTimeout(() => (typeBuffer = ''), 750);
    typeBuffer += char.toLowerCase();
    const list = entries();
    const start = Math.max(highlightedIndex(), 0);
    // Repeated single letters cycle through matches.
    const single = typeBuffer.split('').every((c) => c === typeBuffer[0]);
    const query = single ? typeBuffer[0] : typeBuffer;
    const offset = single || typeBuffer.length === 1 ? 1 : 0;
    for (let k = 0; k < list.length; k++) {
      const i = (start + offset + k) % list.length;
      if (!list[i].disabled() && list[i].label().trim().toLowerCase().startsWith(query)) {
        highlight(i);
        return true;
      }
    }
    return false;
  };
  onCleanup(() => clearTimeout(typeTimer));

  /** Handles arrows/Home/End/typeahead. Returns true when the key was consumed. */
  const onKeyDown = (event: KeyboardEvent): boolean => {
    const vertical = (options.orientation?.() ?? 'vertical') === 'vertical';
    const nextKey = vertical ? 'ArrowDown' : 'ArrowRight';
    const prevKey = vertical ? 'ArrowUp' : 'ArrowLeft';
    let next = -2;
    if (event.key === nextKey) next = highlightedIndex() === -1 ? first() : step(highlightedIndex(), 1);
    else if (event.key === prevKey) next = highlightedIndex() === -1 ? last() : step(highlightedIndex(), -1);
    else if (event.key === 'Home') next = first();
    else if (event.key === 'End') next = last();
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.key === ' ' && typeBuffer === '') return false;
      if (typeahead(event.key)) {
        event.preventDefault();
        return true;
      }
      return false;
    } else return false;
    event.preventDefault();
    if (next >= 0) highlight(next);
    return true;
  };

  return { entries, register, indexOf, highlightedIndex, setHighlightedIndex, highlight, first, last, onKeyDown };
}

/** Text label for an item element (prefers an explicit label). */
export const textOf = (el: HTMLElement | undefined, explicit?: string) => explicit ?? el?.textContent ?? '';
