// Port of packages/react/src/toast/viewport/ToastViewport.tsx
// Solid: runs once.
// - Store values are accessors; handlers read the store's current state.
// - The window/document listener effect follows `[viewport, isEmpty]` (upstream reads the viewport
//   from the store when its effect runs; here the effect also re-runs when it attaches).
// - `store.setViewport` is cleared when the viewport unmounts (Solid never calls refs with `null`).
// - React's bubbling `onFocus`/`onBlur` become `onFocusIn`/`onFocusOut`.
// - The focus guard element that upstream renders in three places is created once per place.
// - The component's `ref` stays in its element props.
import { createEffect, createMemo, For, omit, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import { mergeCleanups } from '../../base-utils/mergeCleanups';
import { ownerDocument, ownerWindow } from '../../base-utils/owner';
import { visuallyHidden } from '../../base-utils/visuallyHidden';
import { useTimeout } from '../../base-utils/useTimeout';
import { activeElement, contains, getTarget } from '../../base-utils/shadowDom';
import { FocusGuard } from '../../utils/popups/focus/FocusGuard';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useToastProviderContext } from '../provider/ToastProviderContext';
import type { ToastStore } from '../store';
import { useRenderElement } from '../../internals/useRenderElement';
import { isFocusVisible } from '../utils/focusVisible';
import * as ToastViewportCssVars from './ToastViewportCssVars';

/**
 * Ends one of the interactions that pause the timers, resuming them once none remains.
 */
function setAndResumeTimers(
  store: ToastStore,
  key: 'hovering' | 'focused' | 'isWindowFocused',
  value: boolean,
) {
  store.set(key, value);
  if (!store.select('expandedOrOutOfFocus')) {
    store.resumeTimers();
  }
}

/**
 * A container viewport for toasts.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Toast](https://base-ui.com/react/components/toast)
 */
export function ToastViewport(componentProps: ToastViewport.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'children');

  const store = useToastProviderContext();
  const windowFocusTimeout = useTimeout();

  const markedReadyForMouseLeaveRef = { current: false };
  const touchActiveRef = { current: false };

  const toasts = store.useState('toasts');
  const focused = store.useState('focused');
  const expanded = store.useState('expanded');
  const prevFocusElement = store.useState('prevFocusElement');
  const frontmostHeight = () => toasts()[0]?.height;
  const isEmpty = createMemo(() => toasts().length === 0);

  const hasTransitioningToasts = createMemo(() =>
    toasts().some((toast) => toast.transitionStatus === 'ending'),
  );
  const highPriorityToasts = createMemo(() => toasts().filter((toast) => toast.priority === 'high'));

  onCleanup(() => {
    if (store.state.viewport) {
      store.setViewport(null);
    }
  });

  createEffect(
    () => [store.state.viewport, isEmpty()] as const,
    ([viewport, empty]) => {
      // Window focus is tracked even while empty, so toasts added in the background start paused.
      // `isEmpty` only toggles the F6 and touch listeners.
      if (!viewport) {
        return undefined;
      }

      const win = ownerWindow(viewport);
      const doc = ownerDocument(viewport);

      // Listen globally for F6 so we can force-focus the viewport.
      function handleGlobalKeyDown(event: KeyboardEvent) {
        // Skip presses another viewport already handled.
        if (event.key !== 'F6' || event.defaultPrevented) {
          return;
        }

        event.preventDefault();
        // Set the restore target before focusing: consumer focus handlers may close the toasts.
        store.set('prevFocusElement', activeElement(doc) as HTMLElement | null);
        // `handleFocus` pauses only on visible focus, which script focus doesn't get everywhere.
        viewport?.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
      }

      function handleWindowBlur(event: FocusEvent) {
        if (getTarget(event) !== win) {
          return;
        }

        windowFocusTimeout.clear();
        store.set('isWindowFocused', false);
        store.pauseTimers();
      }

      function handleWindowFocus(event: FocusEvent) {
        if (event.relatedTarget) {
          return;
        }

        // This capture listener also sees element focus, e.g. a click on a toast while nothing
        // had focus. Wait for `handleFocus` so keyboard focus inside the viewport keeps the pause,
        // and resume after the flag flips so toasts added in between start running too.
        windowFocusTimeout.start(0, () => setAndResumeTimers(store, 'isWindowFocused', true));
      }

      return mergeCleanups(
        addEventListener(win, 'blur', handleWindowBlur, true),
        addEventListener(win, 'focus', handleWindowFocus, true),
        !empty && addEventListener(win, 'keydown', handleGlobalKeyDown),
        !empty && addEventListener(doc, 'pointerdown', store.handleDocumentPointerDown, true),
      );
    },
  );

  function handleFocusGuard(event: FocusEvent) {
    // If we're coming off the container, move to the first toast that can hold
    // focus, skipping toasts that are animating out or inert because they're limited.
    const firstFocusableToast =
      event.relatedTarget === store.state.viewport
        ? store.state.toasts.find((toast) => toast.transitionStatus !== 'ending' && !toast.limited)
        : undefined;

    if (firstFocusableToast) {
      firstFocusableToast.ref?.current?.focus();
    } else {
      store.restoreFocusToPrevElement();
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.defaultPrevented) {
      return;
    }

    const isF6 = event.key === 'F6';
    if (isF6) {
      // Keep F6 pressed inside the viewport away from the global F6 listeners (including this
      // one's), which would pull focus back to the viewport. Without a return target, leave the
      // default action to the browser.
      event.stopPropagation();
    }

    if (
      (isF6 ||
        (event.key === 'Tab' && event.shiftKey && getTarget(event) === store.state.viewport)) &&
      store.state.prevFocusElement &&
      store.restoreFocusToPrevElement()
    ) {
      // Cancel only if focus moved: a hidden or disabled return target leaves the
      // browser free to move focus. `handleBlur` resumes the timers.
      event.preventDefault();
    }
  }

  function flushMouseLeave() {
    const hasEndingToasts = store.state.toasts.some((toast) => toast.transitionStatus === 'ending');

    if (hasEndingToasts || touchActiveRef.current || !markedReadyForMouseLeaveRef.current) {
      return;
    }

    // Apply any mouseleave that was deferred until transitions finished.
    setAndResumeTimers(store, 'hovering', false);
    markedReadyForMouseLeaveRef.current = false;
  }

  createEffect(hasTransitioningToasts, () => {
    flushMouseLeave();
  });

  function handleDocumentMouseOver(event: MouseEvent) {
    if (
      store.state.hovering &&
      !contains(store.state.viewport, getTarget(event) as Element | null)
    ) {
      handleMouseLeave();
    }
  }

  createEffect(
    () => [expanded(), store.state.viewport] as const,
    ([isExpanded, viewport]) => {
      if (!isExpanded || !viewport) {
        return undefined;
      }

      // When the toast under the pointer is removed, the browser sends no `mouseout` from the
      // viewport, so `onMouseLeave` never fires. The next `mouseover` outside the viewport
      // is the only sign that the pointer has left.
      return addEventListener(ownerDocument(viewport), 'mouseover', handleDocumentMouseOver, true);
    },
  );

  function handleMouseEnter() {
    store.pauseTimers();
    store.set('hovering', true);
    markedReadyForMouseLeaveRef.current = false;
  }

  function handleMouseLeave() {
    // Defer to `flushMouseLeave`: while toasts are transitioning out or a touch gesture is active it
    // records the intent and collapses later; otherwise it collapses immediately.
    markedReadyForMouseLeaveRef.current = true;
    flushMouseLeave();
  }

  function handlePointerDown(event: PointerEvent) {
    // The browser moves focus after `pointerdown`, so this still sees the previous element.
    store.recordPointerFocusOrigin();

    if (event.pointerType === 'touch') {
      touchActiveRef.current = true;
    }
  }

  function handlePointerEnd(event: PointerEvent) {
    if (event.pointerType !== 'touch') {
      return;
    }

    touchActiveRef.current = false;
    flushMouseLeave();
  }

  function handleFocus() {
    if (store.state.focused) {
      return;
    }

    // Only set focused when the active element is focus-visible.
    // This prevents the viewport from staying expanded when clicking inside without
    // keyboard navigation.
    const activeEl = activeElement(ownerDocument(store.state.viewport));
    if (contains(store.state.viewport, activeEl) && isFocusVisible(activeEl)) {
      store.set('focused', true);
      store.pauseTimers();
    }
  }

  function handleBlur(event: FocusEvent) {
    if (
      !store.state.focused ||
      contains(store.state.viewport, event.relatedTarget as HTMLElement | null)
    ) {
      return;
    }

    setAndResumeTimers(store, 'focused', false);
  }

  const defaultProps: HTMLProps = {
    tabindex: -1,
    role: 'region',
    'aria-live': 'polite',
    'aria-atomic': 'false',
    'aria-relevant': 'additions text',
    'aria-label': 'Notifications',
    onMouseEnter: handleMouseEnter,
    onMouseMove: handleMouseEnter,
    onMouseLeave: handleMouseLeave,
    onFocusIn: handleFocus,
    onFocusOut: handleBlur,
    onKeyDown: handleKeyDown,
    onClick: handleFocus,
    onPointerDown: handlePointerDown,
    onPointerUp: handlePointerEnd,
    onPointerCancel: handlePointerEnd,
    get style() {
      const height = frontmostHeight();
      return {
        [ToastViewportCssVars.frontmostHeight as string]: height ? `${height}px` : undefined,
      } as JSX.CSSProperties;
    },
  };

  const state: ToastViewportState = {
    get expanded() {
      return expanded();
    },
  };

  const showFocusGuards = () => !isEmpty() && prevFocusElement() != null;
  const focusGuard = () => (
    <Show when={showFocusGuards()}>
      <FocusGuard onFocus={handleFocusGuard} />
    </Show>
  );

  // Solid-only: empty text nodes that always follow the children and the viewport element. When
  // the guards mount, Solid's `reconcileArrays` keeps `[...children, anchor]` as a run and inserts
  // the leading guard ahead of it. Without them a lone toast (or the viewport) is replaced by the
  // guard and re-inserted (where `moveBefore` is missing: jsdom, Firefox, Safari), which drops
  // focus a viewport `onFocusIn` handler just moved into it. Same fix as `PopoverTrigger`.
  const childrenGuardAnchor = document.createTextNode('');
  const elementGuardAnchor = document.createTextNode('');

  const element = useRenderElement<ToastViewportState, HTMLElement, 'div'>('div', componentProps, {
    ref: [store.setViewport],
    state,
    props: [
      defaultProps,
      elementProps,
      {
        get children() {
          return (
            <>
              {focusGuard()}
              {componentProps.children}
              {childrenGuardAnchor}
              {focusGuard()}
            </>
          );
        },
      },
    ],
  });

  return (
    <>
      {focusGuard()}
      {element}
      {elementGuardAnchor}
      <Show when={!focused() && highPriorityToasts().length > 0}>
        <div style={visuallyHidden}>
          <For each={highPriorityToasts()} keyed={(toast) => toast.id}>
            {(toast) => (
              <div role="alert" aria-atomic="true">
                <div>{cloneForAnnouncement(toast().title)}</div>
                <div>{cloneForAnnouncement(toast().description)}</div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </>
  );
}

/**
 * Solid-only: upstream renders `toast.title`/`description` both in the toast and in this hidden
 * alert region, which React can do because an element is a description. A Solid value can be a DOM
 * node, which can only be in one place, so the alert region renders a deep copy (the region is
 * visually hidden and only announced, so the copy needs no listeners or reactivity).
 */
function cloneForAnnouncement(value: JSX.Element): JSX.Element {
  if (typeof Node !== 'undefined' && value instanceof Node) {
    return value.cloneNode(true) as JSX.Element;
  }
  if (Array.isArray(value)) {
    return value.map(cloneForAnnouncement) as JSX.Element;
  }
  return value;
}

export interface ToastViewportState {
  /**
   * Whether toasts are expanded in the viewport.
   */
  expanded: boolean;
}

export interface ToastViewportProps extends BaseUIComponentProps<'div', ToastViewportState> {}

export namespace ToastViewport {
  export type State = ToastViewportState;
  export type Props = ToastViewportProps;
}
