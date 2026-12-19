// Port of packages/react/src/utils/popups/focus/FloatingFocusManager.tsx
//
// Solid:
// - Props are read lazily (getters); `store.useState(key)` returns accessors.
// - Each `React.useEffect` / `useIsoLayoutEffect` is a two-phase `createEffect` whose compute reads
//   the reactive dependencies. They run in upstream's code order: upstream runs its layout effects
//   before its passive effects, which none of these effects relies on (they only attach listeners or
//   queue work in a microtask).
// - `useValueAsRef(x)` values are read with `untrack` where upstream reads `.current`.
// - Guard refs are `{ current }` objects; the guards clear them when they unmount, as Solid never
//   calls refs with `null`.
import {
  createEffect,
  createMemo,
  createRoot,
  getOwner,
  onCleanup,
  runWithOwner,
  Show,
  untrack,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import { getNodeName, isHTMLElement } from '@floating-ui/utils/dom';
import { addEventListener } from '../../../base-utils/addEventListener';
import { mergeCleanups } from '../../../base-utils/mergeCleanups';
import { useMergedRefs } from '../../../base-utils/useMergedRefs';
import { useTimeout } from '../../../base-utils/useTimeout';
import { platform } from '../../../base-utils/platform';
import type { InteractionType } from '../../../base-utils/useEnhancedClickHandler';
import { useAnimationFrame } from '../../../base-utils/useAnimationFrame';
import { ownerDocument, ownerWindow } from '../../../base-utils/owner';
import { activeElement, closest, contains, getTarget } from '../../../base-utils/shadowDom';
import { FocusGuard } from './FocusGuard';
import { isTypeableCombobox, getFloatingFocusElement, isTypeableElement } from '../element';
import { isVirtualClick, isVirtualPointerEvent, stopEvent } from '../event';
import {
  tabbable,
  focusable,
  isOutsideEvent,
  isTabbable,
  getNextTabbable,
  getPreviousTabbable,
  getTabbableNearElement,
} from './tabbable';
import type { FocusableElement } from './tabbable';
import { isElementVisible } from '../../../internals/composite/listIndex';
import type { PopupInteractionStore } from '../types';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import { createAttribute } from '../createAttribute';
import { enqueueFocus } from './enqueueFocus';
import { markOthers } from './markOthers';
import { usePortalContext } from '../portal/FloatingPortal';
import { CLICK_TRIGGER_IDENTIFIER } from '../../../internals/constants';
import type { FloatingUIOpenChangeDetails } from '../../../internals/types';
import { resolveRef } from '../../resolveRef';

type RefObject<T> = { current: T };

function getEventType(event: Event, lastInteractionType?: InteractionType): InteractionType {
  const win = ownerWindow(getTarget(event));
  if (event instanceof win.KeyboardEvent) {
    return 'keyboard';
  }
  if (event instanceof win.FocusEvent) {
    // Focus events can be caused by a preceding pointer interaction (e.g., focusout on outside press).
    // Prefer the last known pointer type if provided, else treat as keyboard.
    return lastInteractionType || 'keyboard';
  }
  if ('pointerType' in event) {
    // A trusted click without a pointerType is keyboard/AT; only synthesized
    // clicks (e.g. a test harness) pair an empty pointerType with a click count.
    return (
      (event.pointerType as InteractionType) ||
      (isVirtualClick(event as PointerEvent) ? 'keyboard' : lastInteractionType || 'mouse')
    );
  }
  if ('touches' in event) {
    return 'touch';
  }
  if (event instanceof win.MouseEvent) {
    // onClick events may not contain pointer events, and will fall through to here
    return lastInteractionType || (event.detail === 0 ? 'keyboard' : 'mouse');
  }
  return '';
}

const LIST_LIMIT = 20;
let previouslyFocusedElements: WeakRef<Element>[] = [];

// Solid: `[autofocus]` elements the focus manager has already handled (see the `autofocus` effect).
const autoFocusSeenElements = new WeakSet<Element>();

function clearDisconnectedPreviouslyFocusedElements() {
  previouslyFocusedElements = previouslyFocusedElements.filter((entry) => {
    return entry.deref()?.isConnected;
  });
}

function addPreviouslyFocusedElement(element: Element | null | undefined) {
  clearDisconnectedPreviouslyFocusedElements();
  if (element && getNodeName(element) !== 'body') {
    previouslyFocusedElements.push(new WeakRef(element));
    if (previouslyFocusedElements.length > LIST_LIMIT) {
      previouslyFocusedElements = previouslyFocusedElements.slice(-LIST_LIMIT);
    }
  }
}

function getPreviouslyFocusedElement(skipHidden?: boolean) {
  clearDisconnectedPreviouslyFocusedElements();
  for (let i = previouslyFocusedElements.length - 1; i >= 0; i -= 1) {
    const element = previouslyFocusedElements[i].deref();
    // The marker skips elements outside an open popup, such as behind a modal.
    if (!skipHidden || !closest(element, '[hidden],[data-base-ui-inert]')) {
      return element;
    }
  }
  return undefined;
}

function getFirstTabbableElement(container: Element | null) {
  if (!container) {
    return null;
  }

  if (isTabbable(container)) {
    return container;
  }

  return tabbable(container)[0] || container;
}

function getLabels(element: Element | null): Element[] {
  if (!element) {
    return [];
  }

  const win = ownerWindow(element);
  if (element instanceof win.HTMLInputElement || element instanceof win.HTMLTextAreaElement) {
    return Array.from(element.labels ?? []);
  }

  return [];
}

function handleTabIndex(floatingFocusElement: HTMLElement) {
  if (
    floatingFocusElement.hasAttribute('tabindex') &&
    !floatingFocusElement.hasAttribute('data-tabindex')
  ) {
    return;
  }

  if (!floatingFocusElement.getAttribute('role')?.includes('dialog')) {
    return;
  }

  const focusableElements = focusable(floatingFocusElement);
  const tabbableContent = focusableElements.filter((element) => {
    const dataTabIndex = element.getAttribute('data-tabindex') || '';
    return (
      isTabbable(element) ||
      (element.hasAttribute('data-tabindex') && !dataTabIndex.startsWith('-'))
    );
  });
  const tabIndex = floatingFocusElement.getAttribute('tabindex');

  if (tabbableContent.length === 0) {
    if (tabIndex !== '0') {
      floatingFocusElement.setAttribute('tabindex', '0');
      // Mark our own write so the externally-managed early-return above doesn't
      // mistake it for a user-authored `tabindex` and freeze management.
      floatingFocusElement.setAttribute('data-tabindex', '0');
    }
  } else if (
    tabIndex !== '-1' ||
    (floatingFocusElement.hasAttribute('data-tabindex') &&
      floatingFocusElement.getAttribute('data-tabindex') !== '-1')
  ) {
    floatingFocusElement.setAttribute('tabindex', '-1');
    floatingFocusElement.setAttribute('data-tabindex', '-1');
  }
}

/**
 * Solid-only: Solid never calls refs with `null`, so a guard clears its ref objects when it
 * unmounts. Call inside the guard's owner.
 */
function clearRefsOnCleanup(...refs: Array<RefObject<HTMLSpanElement | null> | undefined>) {
  onCleanup(() => {
    for (const ref of refs) {
      if (ref) {
        ref.current = null;
      }
    }
  });
}

export interface FloatingFocusManagerProps {
  children: JSX.Element;
  /**
   * The popup's interaction store.
   */
  store: PopupInteractionStore;
  /**
   * The interaction type used to open the floating element.
   */
  openInteractionType?: InteractionType | null | undefined;
  /**
   * Whether or not the focus manager should be disabled. Useful to delay focus
   * management until after a transition completes or some other conditional
   * state.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Determines the element to focus when the floating element is opened.
   *
   * - `false`: Do not move focus.
   * - `true`: Move focus based on the default behavior (first tabbable element or floating element).
   * - `RefObject`: Move focus to the ref element.
   * - `function`: Called with the interaction type (`mouse`, `touch`, `pen`, or `keyboard`).
   *   Return an element to focus, `true` to use default behavior, `null` to fallback to default behavior,
   *   or `false`/`undefined` to do nothing.
   * @default true
   */
  initialFocus?:
    | boolean
    | RefObject<HTMLElement | null>
    | ((openType: InteractionType) => boolean | HTMLElement | null | void)
    | undefined;
  /**
   * Determines the element to focus when the floating element is closed.
   *
   * - `false`: Do not move focus.
   * - `true`: Move focus based on the default behavior (reference or previously focused element).
   * - `RefObject`: Move focus to the ref element.
   * - `function`: Called with the interaction type (`mouse`, `touch`, `pen`, or `keyboard`).
   *   Return an element to focus, `true` to use the default behavior, `null` to fallback to default behavior,
   *   or `false`/`undefined` to do nothing.
   * @default true
   */
  returnFocus?:
    | boolean
    | RefObject<HTMLElement | null>
    | ((closeType: InteractionType) => boolean | HTMLElement | null | void)
    | undefined;
  /**
   * Whether `returnFocus` is an explicit consumer target. Internal dynamic defaults use `false`
   * so focus that has already moved outside the floating tree is respected.
   * @internal
   */
  explicitReturnFocus?: boolean | undefined;
  /**
   * Determines where focus should be restored if focus inside the floating element is lost
   * (such as due to the removal of the currently focused element from the DOM).
   *
   * - `true`: restore to the nearest tabbable element inside the floating tree (previous
   *   tabbable if possible, otherwise the last tabbable, then the floating element itself)
   * - `'popup'`: restore directly to the floating element (container) itself
   * - `false`: do not restore focus
   * @default false
   */
  restoreFocus?: boolean | 'popup' | undefined;
  /**
   * Determines if focus is “modal”, meaning focus is fully trapped inside the
   * floating element and outside content cannot be accessed. This includes
   * screen reader virtual cursors.
   * @default true
   */
  modal?: boolean | undefined;
  /**
   * Determines whether `focusout` event listeners that control whether the
   * floating element should be closed if the focus moves outside of it are
   * attached to the reference and floating elements. This affects non-modal
   * focus management.
   * @default true
   */
  closeOnFocusOut?: boolean | undefined;
  /**
   * Overrides the element to focus when tabbing forward out of the floating element.
   */
  nextFocusableElement?: HTMLElement | RefObject<HTMLElement | null> | null | undefined;
  /**
   * Overrides the element to focus when tabbing backward out of the floating element.
   */
  previousFocusableElement?: HTMLElement | RefObject<HTMLElement | null> | null | undefined;
  /**
   * Ref to the focus guard preceding the floating element content.
   * Can be useful to focus the popup programmatically.
   */
  beforeContentFocusGuardRef?: RefObject<HTMLSpanElement | null> | undefined;
  /**
   * Additional elements that should be treated as part of the floating subtree
   * even if they are rendered outside the floating element itself.
   */
  getInsideElements?: (() => Array<Element | null | undefined>) | undefined;
}

/**
 * Provides focus management for the floating element.
 * @see https://floating-ui.com/docs/FloatingFocusManager
 * @internal
 */
export function FloatingFocusManager(props: FloatingFocusManagerProps): JSX.Element {
  // Solid: the store is read once; the remaining props are read lazily below.
  const store = untrack(() => props.store);
  const disabled = () => props.disabled ?? false;
  const initialFocus = () => props.initialFocus ?? true;
  const returnFocus = () => props.returnFocus ?? true;
  const explicitReturnFocus = () => props.explicitReturnFocus;
  const restoreFocus = () => props.restoreFocus ?? false;
  const modal = () => props.modal ?? true;
  const closeOnFocusOut = () => props.closeOnFocusOut ?? true;
  // Solid: `null` must survive the default, like React's destructuring default.
  const openInteractionType = () =>
    props.openInteractionType === undefined ? '' : props.openInteractionType;
  const nextFocusableElement = () => props.nextFocusableElement;
  const previousFocusableElement = () => props.previousFocusableElement;

  const open = store.useState('open');
  const domReference = store.useState('anchorElement');
  const floating = store.useState('positionerElement');

  const storeContext = store.context;
  const { events } = storeContext;

  const ignoreInitialFocus = () => initialFocus() === false;
  // A typeable combobox reference (e.g. input/textarea) with `initialFocus={false}`
  // has different focus semantics: focus is not trapped inside the floating element,
  // so in the modal case the guards are not rendered, but `aria-hidden` is still
  // applied to the outside nodes.
  const isUntrappedTypeableCombobox = () =>
    isTypeableCombobox(domReference()) && ignoreInitialFocus();

  // Solid: `useValueAsRef` values are accessors read with `untrack` (see the file header).
  const initialFocusRef = initialFocus;
  const returnFocusRef = returnFocus;
  // Read through a ref so a mid-open change can't re-run the return-focus effect, whose cleanup
  // would move focus while the floating element is still open.
  const explicitReturnFocusRef = explicitReturnFocus;
  const openInteractionTypeRef = openInteractionType;
  // Solid: upstream's `openRef` is `store.select('open')` below (see `shouldFocus`).

  const tree = store.useState('popupTree');
  const portalContext = usePortalContext();

  const preventReturnFocusRef = { current: false };
  const isPointerDownRef = { current: false };
  const pointerDownOutsideRef = { current: false };
  const lastFocusedTabbableRef: RefObject<FocusableElement | null> = { current: null };
  const closeTypeRef: RefObject<InteractionType> = { current: '' };
  const lastInteractionTypeRef: RefObject<InteractionType> = { current: '' };

  const beforeGuardRef: RefObject<HTMLSpanElement | null> = { current: null };
  const afterGuardRef: RefObject<HTMLSpanElement | null> = { current: null };

  const beforeContentFocusGuardRef = untrack(() => props.beforeContentFocusGuardRef);
  const mergedBeforeGuardRef = useMergedRefs<HTMLSpanElement | null>(
    beforeGuardRef,
    beforeContentFocusGuardRef,
    portalContext?.beforeInsideRef,
  );
  const mergedAfterGuardRef = useMergedRefs<HTMLSpanElement | null>(
    afterGuardRef,
    portalContext?.afterInsideRef,
  );

  const blurTimeout = useTimeout();
  const pointerDownTimeout = useTimeout();
  const restoreFocusFrame = useAnimationFrame();

  const floatingFocusElement = createMemo(() => getFloatingFocusElement(floating()));

  // Solid: reads are untracked, as this also runs from effect callbacks.
  const getTabbableContent = (container: Element | null = untrack(floatingFocusElement)) => {
    return container ? tabbable(container) : [];
  };

  const getResolvedInsideElements = () =>
    untrack(
      () =>
        props.getInsideElements?.().filter((element): element is Element => element != null) ??
        [],
    );

  // Solid: React focuses an `autoFocus` element in the commit that mounts it, before any effect
  // below reads the active element. Solid only sets the `autofocus` attribute, which browsers
  // ignore on inserted elements, so this first effect stands in for that commit: it focuses the
  // popup's `[autofocus]` element once, when it is first seen while open. One mounted while the
  // popup is closed (kept mounted, hidden) is marked as seen, as React's focus would have failed.
  createEffect(
    () => ({ open: open(), floatingFocusElement: floatingFocusElement() }),
    (deps) => {
      const focusElement = deps.floatingFocusElement;
      if (!isHTMLElement(focusElement)) {
        return;
      }
      const candidates = focusElement.querySelectorAll<HTMLElement>('[autofocus]');
      if (!deps.open) {
        candidates.forEach((element) => autoFocusSeenElements.add(element));
        return;
      }
      const autoFocusElement = Array.from(candidates).find(
        (element) => !autoFocusSeenElements.has(element),
      );
      candidates.forEach((element) => autoFocusSeenElements.add(element));
      autoFocusElement?.focus();
    },
  );

  // Prevent Tab from escaping the modal when there are no tabbable elements.
  createEffect(
    () => ({
      disabled: disabled(),
      floatingFocusElement: floatingFocusElement(),
      modal: modal(),
      isUntrappedTypeableCombobox: isUntrappedTypeableCombobox(),
    }),
    (deps) => {
      if (deps.disabled || !deps.modal) {
        return undefined;
      }

      function onKeyDown(event: KeyboardEvent) {
        if (event.key === 'Tab') {
          // The focus guards have nothing to focus, so we need to stop the event.
          if (
            contains(
              deps.floatingFocusElement,
              activeElement(ownerDocument(deps.floatingFocusElement)),
            ) &&
            getTabbableContent().length === 0 &&
            !deps.isUntrappedTypeableCombobox
          ) {
            stopEvent(event);
          }
        }
      }

      const doc = ownerDocument(deps.floatingFocusElement);
      return addEventListener(doc, 'keydown', onKeyDown);
    },
  );

  // Track pointer/keyboard interactions to disambiguate focus and outside presses.
  createEffect(
    () => ({
      disabled: disabled(),
      floating: floating(),
      domReference: domReference(),
      floatingFocusElement: floatingFocusElement(),
      open: open(),
    }),
    (deps) => {
      if (deps.disabled || !deps.open) {
        return undefined;
      }

      const doc = ownerDocument(deps.floatingFocusElement);

      function clearPointerDownOutside() {
        pointerDownOutsideRef.current = false;
      }

      function onPointerDown(event: PointerEvent) {
        const target = getTarget(event) as Element | null;
        const insideElements = getResolvedInsideElements();
        const pointerTargetInside =
          contains(deps.floating, target) ||
          contains(deps.domReference, target) ||
          contains(portalContext?.portalNode, target) ||
          insideElements.some((element) => contains(element, target));
        pointerDownOutsideRef.current = !pointerTargetInside;
        lastInteractionTypeRef.current = (event.pointerType as InteractionType) || 'keyboard';

        if (closest(target, `[${CLICK_TRIGGER_IDENTIFIER}]`)) {
          isPointerDownRef.current = true;
          // Reset on the next tick so a single click on a click-trigger doesn't
          // permanently suppress focus-out closing for the lifetime of the instance.
          pointerDownTimeout.start(0, () => {
            isPointerDownRef.current = false;
          });
        }
      }

      function onKeyDown() {
        lastInteractionTypeRef.current = 'keyboard';
      }

      return mergeCleanups(
        addEventListener(doc, 'pointerdown', onPointerDown, true),
        addEventListener(doc, 'pointerup', clearPointerDownOutside, true),
        addEventListener(doc, 'pointercancel', clearPointerDownOutside, true),
        addEventListener(doc, 'keydown', onKeyDown, true),
        // Avoid a stale `true` leaking into the next open (e.g. keep-mounted popups)
        // if the popup dismissed between pointerdown and pointerup.
        clearPointerDownOutside,
      );
    },
  );

  // Close on focus out and restore focus within the floating tree when needed.
  createEffect(
    () => ({
      disabled: disabled(),
      domReference: domReference(),
      floating: floating(),
      floatingFocusElement: floatingFocusElement(),
      modal: modal(),
      tree: tree(),
      closeOnFocusOut: closeOnFocusOut(),
      restoreFocus: restoreFocus(),
      isUntrappedTypeableCombobox: isUntrappedTypeableCombobox(),
      nextFocusableElement: nextFocusableElement(),
      previousFocusableElement: previousFocusableElement(),
      // Solid: upstream re-runs when the portal context value (and so `portalNode`) changes.
      portalNode: portalContext?.portalNode,
    }),
    (deps) => {
      const {
        domReference: reference,
        floating: floatingElement,
        floatingFocusElement: focusElement,
        modal: isModal,
        tree: popupTree,
      } = deps;

      if (deps.disabled || !deps.closeOnFocusOut) {
        return undefined;
      }

      const doc = ownerDocument(focusElement);
      // Strict Mode can replay a dialog's focus effect, so focus leaves the popup twice before
      // either microtask runs. Mark each event, because the first microtask clears the shared flag.
      const insideFocusOutEvents = new WeakSet<FocusEvent>();

      // In Safari, buttons lose focus when pressing them.
      function handlePointerDown() {
        isPointerDownRef.current = true;
        pointerDownTimeout.start(0, () => {
          isPointerDownRef.current = false;
        });
      }

      function handleFocusIn(event: FocusEvent) {
        const target = getTarget(event) as FocusableElement | null;
        if (isTabbable(target)) {
          lastFocusedTabbableRef.current = target;
        }
      }

      function handleFocusOutside(event: FocusEvent) {
        const relatedTarget = event.relatedTarget as HTMLElement | null;
        const currentTarget = event.currentTarget;
        const target = getTarget(event) as HTMLElement | null;

        // When focus is lost to the body (e.g. on a backdrop press), record the element that
        // had focus so a confirmation dialog opened while the body is focused can return focus
        // to it. Scoped to `modal` to avoid non-modal popups polluting the shared stack.
        if (isModal && relatedTarget == null && target != null && contains(floatingElement, target)) {
          addPreviouslyFocusedElement(target);
        }

        queueMicrotask(() => {
          const nodeId = store.select('popupNodeId');
          const triggers = store.context.triggerElements;
          const insideElements = getResolvedInsideElements();
          const isRelatedFocusGuard =
            relatedTarget?.hasAttribute(createAttribute('focus-guard')) &&
            [
              beforeGuardRef.current,
              afterGuardRef.current,
              portalContext?.beforeInsideRef.current,
              portalContext?.afterInsideRef.current,
              portalContext?.beforeOutsideRef.current,
              portalContext?.afterOutsideRef.current,
              resolveRef(deps.previousFocusableElement),
              resolveRef(deps.nextFocusableElement),
            ].includes(relatedTarget);

          const movedToUnrelatedNode = !(
            contains(reference, relatedTarget) ||
            contains(floatingElement, relatedTarget) ||
            contains(relatedTarget, floatingElement) ||
            contains(deps.portalNode, relatedTarget) ||
            insideElements.some((element) => contains(element, relatedTarget)) ||
            triggers.hasMatchingElement((trigger) => contains(trigger, relatedTarget)) ||
            isRelatedFocusGuard ||
            popupTree?.descendantContains(
              nodeId,
              relatedTarget,
              /* includeClosed */ false,
              /* includeTriggers */ true,
            ) ||
            popupTree
              ?.ancestors(nodeId)
              .some(
                (node) =>
                  [
                    node.context?.elements.floating,
                    getFloatingFocusElement(node.context?.elements.floating),
                  ].includes(relatedTarget) ||
                  node.context?.elements.domReference === relatedTarget,
              )
          );

          if (currentTarget === reference && focusElement) {
            handleTabIndex(focusElement);
          }

          // Restore focus to the previously focused tabbable element to prevent
          // focus from being lost outside the floating tree.
          if (
            deps.restoreFocus &&
            currentTarget !== reference &&
            !isElementVisible(target) &&
            activeElement(doc) === doc.body
          ) {
            // Let `FloatingPortal` effect knows that focus is still inside the
            // floating tree.
            if (isHTMLElement(focusElement)) {
              focusElement.focus();
              // If explicitly requested to restore focus to the popup container, do not search
              // for the next/previous tabbable element.
              if (deps.restoreFocus === 'popup') {
                // If the focused element is removed on pointerdown, the browser
                // tries to move focus to it right after the `.focus()` call above,
                // but because it's removed in the same tick, focus is lost instead.
                // Re-focusing asynchronously (next frame) wins that race, but only
                // while focus is still lost: focus moved elsewhere meanwhile is kept.
                restoreFocusFrame.request(() => {
                  const currentActiveElement = activeElement(doc);
                  if (currentActiveElement == null || currentActiveElement === doc.body) {
                    focusElement.focus();
                  }
                });
                return;
              }
            }

            const tabbableContent = getTabbableContent() as Array<Element | null>;
            const prevTabbable = lastFocusedTabbableRef.current;
            const nodeToFocus =
              (prevTabbable && tabbableContent.includes(prevTabbable) ? prevTabbable : null) ||
              tabbableContent[tabbableContent.length - 1] ||
              focusElement;

            if (isHTMLElement(nodeToFocus)) {
              nodeToFocus.focus();
            }
          }

          // https://github.com/floating-ui/floating-ui/issues/3060
          if (insideFocusOutEvents.has(event) || storeContext.insideReactTree) {
            storeContext.insideReactTree = false;
            return;
          }

          // Focus did not move inside the floating tree, and there are no tabbable
          // portal guards to handle closing.
          if (
            (deps.isUntrappedTypeableCombobox || !isModal) &&
            relatedTarget &&
            movedToUnrelatedNode &&
            !isPointerDownRef.current &&
            // Fix React 18 Strict Mode returnFocus due to double rendering.
            // For an "untrapped" typeable combobox (input role=combobox with
            // initialFocus=false), re-opening the popup and tabbing out should still close it even
            // when the previously focused element (e.g. the next tabbable outside the popup) is
            // focused again. Otherwise, the popup remains open on the second Tab sequence:
            // click input -> Tab (closes) -> click input -> Tab.
            // Allow closing when `isUntrappedTypeableCombobox` regardless of the previously focused element.
            (deps.isUntrappedTypeableCombobox || relatedTarget !== getPreviouslyFocusedElement())
          ) {
            preventReturnFocusRef.current = true;
            // A popup that stays mounted after it closed (during its exit animation or after
            // `preventUnmountOnClose()`) already reported that close.
            if (store.select('open')) {
              store.setOpen(false, createChangeEventDetails(REASONS.focusOut, event));
            }
          }
        });
      }

      function markInsideReactTree(event: FocusEvent) {
        if (pointerDownOutsideRef.current) {
          return;
        }
        insideFocusOutEvents.add(event);
        storeContext.insideReactTree = true;
        blurTimeout.start(0, () => {
          storeContext.insideReactTree = false;
        });
      }

      const anchorElement = isHTMLElement(reference) ? reference : null;
      if (!floatingElement && !anchorElement) {
        return undefined;
      }

      return mergeCleanups(
        anchorElement && addEventListener(anchorElement, 'focusout', handleFocusOutside),
        anchorElement && addEventListener(anchorElement, 'pointerdown', handlePointerDown),
        floatingElement && addEventListener(floatingElement, 'focusin', handleFocusIn),
        floatingElement && addEventListener(floatingElement, 'focusout', handleFocusOutside),
        floatingElement &&
          portalContext &&
          addEventListener(floatingElement, 'focusout', markInsideReactTree, true),
      );
    },
  );

  // Hide everything outside the floating tree from assistive tech while open.
  createEffect(
    () => ({
      open: open(),
      disabled: disabled(),
      domReference: domReference(),
      floating: floating(),
      modal: modal(),
      isUntrappedTypeableCombobox: isUntrappedTypeableCombobox(),
      tree: tree(),
      nextFocusableElement: nextFocusableElement(),
      previousFocusableElement: previousFocusableElement(),
      // Solid: upstream re-runs when the portal context value (and so `portalNode`) changes.
      portalNode: portalContext?.portalNode,
    }),
    (deps) => {
      const { floating: floatingElement, domReference: reference } = deps;
      if (deps.disabled || !floatingElement || !deps.open) {
        return undefined;
      }

      // Don't hide portals nested within the parent portal.
      const portalNodes = Array.from(
        deps.portalNode?.querySelectorAll(`[${createAttribute('portal')}]`) || [],
      );

      const rootAncestorComboboxDomReference = deps.tree
        ?.ancestors(store.select('popupNodeId'))
        .find((node) => isTypeableCombobox(node.context?.elements.domReference || null))?.context
        ?.elements.domReference;

      const controlInsideElements = [
        floatingElement,
        ...portalNodes,
        beforeGuardRef.current,
        afterGuardRef.current,
        portalContext?.beforeOutsideRef.current,
        portalContext?.afterOutsideRef.current,
        ...getResolvedInsideElements(),
      ];
      const insideElements = [
        ...controlInsideElements,
        rootAncestorComboboxDomReference,
        resolveRef(deps.previousFocusableElement),
        resolveRef(deps.nextFocusableElement),
        deps.isUntrappedTypeableCombobox ? reference : null,
        // Keep the input's `<label>`s exposed so it keeps its accessible name.
        ...(deps.isUntrappedTypeableCombobox ? getLabels(reference) : []),
      ].filter((x): x is Element => x != null);

      const ariaHiddenCleanup = markOthers(insideElements, {
        ariaHidden: deps.modal || deps.isUntrappedTypeableCombobox,
        mark: false,
      });

      const markerInsideElements = [floatingElement, ...portalNodes].filter(
        (x): x is Element => x != null,
      );
      const markerCleanup = markOthers(markerInsideElements);

      return () => {
        markerCleanup();
        ariaHiddenCleanup();
      };
    },
  );

  // Focus the initial element when the floating element opens.
  createEffect(
    () => ({
      disabled: disabled(),
      open: open(),
      floatingFocusElement: floatingFocusElement(),
    }),
    (deps) => {
      const focusElement = deps.floatingFocusElement;
      if (!deps.open || deps.disabled || !isHTMLElement(focusElement)) {
        return;
      }

      closeTypeRef.current = '';
      lastInteractionTypeRef.current = '';

      const doc = ownerDocument(focusElement);
      const previouslyFocusedElement = activeElement(doc);

      // Wait for any layout effect state setters to execute to set `tabIndex`.
      queueMicrotask(() => {
        const initialFocusValueOrFn = untrack(initialFocusRef);
        const resolvedInitialFocus =
          typeof initialFocusValueOrFn === 'function'
            ? initialFocusValueOrFn(untrack(openInteractionTypeRef) || '')
            : initialFocusValueOrFn;

        // `null` should fallback to default behavior in case of an empty ref.
        if (resolvedInitialFocus === undefined || resolvedInitialFocus === false) {
          return;
        }

        const focusAlreadyInsideFloatingEl = contains(focusElement, previouslyFocusedElement);

        if (focusAlreadyInsideFloatingEl) {
          return;
        }

        let focusableElements: Array<FocusableElement> | null = null;
        const getDefaultFocusElement = () => {
          if (focusableElements == null) {
            focusableElements = getTabbableContent(focusElement);
          }

          return focusableElements[0] || focusElement;
        };

        let elToFocus: FocusableElement | null | undefined;
        if (resolvedInitialFocus === true || resolvedInitialFocus === null) {
          elToFocus = getDefaultFocusElement();
        } else {
          elToFocus = resolveRef(resolvedInitialFocus);
        }
        elToFocus = elToFocus || getDefaultFocusElement();

        const hadFocusInside = contains(focusElement, activeElement(doc));

        // Screen readers re-sync focus to their cursor right after a synthesized press. A focus
        // that lands a frame later reads as a stray move and gets pulled back to the reference.
        const openEvent = storeContext.openEvent;
        const openedByVirtualPress =
          openEvent?.type === 'mousedown' && isVirtualClick(openEvent as MouseEvent);

        // enqueueFocus returns a rAF-cancel function; we intentionally don't cancel this focus.
        void enqueueFocus(elToFocus, {
          sync: openedByVirtualPress,
          preventScroll: elToFocus === focusElement,
          shouldFocus() {
            // If the floating element has closed before this runs — e.g. tabbing out of a
            // kept-mounted popup — don't pull focus back onto the initial element after it has
            // legitimately moved elsewhere.
            // Solid: the store state is current, where the accessor only updates after a flush.
            if (!store.select('open')) {
              return false;
            }

            if (hadFocusInside) {
              return true;
            }

            const currentActiveElement = activeElement(doc);
            const focusMovedInside =
              currentActiveElement !== elToFocus &&
              contains(focusElement, currentActiveElement);

            return !focusMovedInside;
          },
        });
      });
    },
  );

  // A return-focus queued by the effect cleanup. If the effect re-arms in the same commit, a
  // dependency changed while the popup stayed open, so the cleanup was not a close.
  const pendingReturnFocusRef: RefObject<{ cancelled: boolean } | null> = { current: null };

  // Solid: an owner disposes its children newest first, and the effect below is created before the
  // popup content. See its cleanup.
  const focusManagerOwner = getOwner();

  // Track return focus targets and restore focus on unmount/close.
  // Solid: effects re-run on every notification, while upstream's re-runs only when a dependency
  // changes. A re-run during the closing flush would cancel the pending return-focus job after it
  // was armed (resetting `preventReturnFocusRef`), so the deps go through a memo compared field by
  // field.
  const returnFocusDeps = createMemo(
    () => ({
      disabled: disabled(),
      floating: floating(),
      floatingFocusElement: floatingFocusElement(),
      tree: tree(),
      domReference: domReference(),
    }),
    {
      equals: (a, b) =>
        a.disabled === b.disabled &&
        a.floating === b.floating &&
        a.floatingFocusElement === b.floatingFocusElement &&
        a.tree === b.tree &&
        a.domReference === b.domReference,
    },
  );
  createEffect(
    () => returnFocusDeps(),
    (deps) => {
      const {
        floating: floatingElement,
        floatingFocusElement: focusElement,
        tree: popupTree,
        domReference: reference,
      } = deps;
      if (deps.disabled || !focusElement) {
        pendingReturnFocusRef.current = null;
        return undefined;
      }

      if (pendingReturnFocusRef.current) {
        pendingReturnFocusRef.current.cancelled = true;
        pendingReturnFocusRef.current = null;
      }

      const doc = ownerDocument(focusElement);
      const elementFocusedBeforeOpen = activeElement(doc);
      // Only an explicit `null` interaction type represents a programmatic open.
      // `undefined` is normalized to `''` by the prop default, so it never reaches
      // here as nullish and is intentionally not treated as programmatic.
      const preferPreviousFocus = untrack(openInteractionTypeRef) == null;

      // Safari and Firefox on macOS don't focus a pressed button, so record the reference instead.
      addPreviouslyFocusedElement(
        elementFocusedBeforeOpen === doc.body && !preferPreviousFocus
          ? reference
          : elementFocusedBeforeOpen,
      );

      function onOpenChangeLocal(details: FloatingUIOpenChangeDetails) {
        if (!details.open) {
          closeTypeRef.current = getEventType(details.nativeEvent, lastInteractionTypeRef.current);
        }

        // Focus guards transfer focus themselves; other close handlers may still need return focus.
        if (
          (details.reason === REASONS.focusOut &&
            details.triggerElement?.hasAttribute(createAttribute('focus-guard'))) ||
          (details.reason === REASONS.triggerHover && details.nativeEvent.type === 'mouseleave')
        ) {
          preventReturnFocusRef.current = true;
        }

        if (details.reason !== REASONS.outsidePress) {
          return;
        }

        let canReturnFocus =
          store.select('popupParentNodeId') != null ||
          isVirtualClick(details.nativeEvent as MouseEvent) ||
          isVirtualPointerEvent(details.nativeEvent as PointerEvent);

        if (!canReturnFocus) {
          // On outside press, only return focus to the reference when the browser supports the
          // `focus({ preventScroll })` option; without it, restoring focus scrolls the page.
          // Chrome on Android and Samsung Internet still don't support `preventScroll`
          // (https://issues.chromium.org/issues/41453122), so the runtime check keeps return
          // focus disabled there to avoid the scroll jump.
          ownerDocument(focusElement)
            .createElement('div')
            .focus({
              get preventScroll() {
                canReturnFocus = true;
                return false;
              },
            });
        }

        preventReturnFocusRef.current = !canReturnFocus;
      }

      events.on('openChange', onOpenChangeLocal);

      function getDefaultReturnElement() {
        const referenceReturnElement = reference?.isConnected ? reference : null;
        const previousReturnElement =
          elementFocusedBeforeOpen?.isConnected && getNodeName(elementFocusedBeforeOpen) !== 'body'
            ? elementFocusedBeforeOpen
            : null;

        return (
          (preferPreviousFocus
            ? previousReturnElement || referenceReturnElement
            : referenceReturnElement || previousReturnElement) ||
          getPreviouslyFocusedElement() ||
          null
        );
      }

      // Solid: upstream resolves `returnFocus` in a layout-effect cleanup, before React detaches the
      // refs inside the popup. Here the effect's own cleanup would run after the popup content's
      // cleanups (an owner disposes its children first), so the same cleanup also runs from a child
      // owner created now, after the content: disposal reaches it before the content.
      let cleanedUp = false;
      const disposeEarlyCleanup = runWithOwner(focusManagerOwner, () =>
        createRoot((disposeRoot) => {
          onCleanup(() => cleanup());
          return disposeRoot;
        }),
      );

      function cleanup() {
        if (cleanedUp) {
          return;
        }
        cleanedUp = true;
        events.off('openChange', onOpenChangeLocal);

        const activeEl = activeElement(doc);
        const insideElements = getResolvedInsideElements();
        const isFocusInsideFloatingTree =
          contains(floatingElement, activeEl) ||
          insideElements.some((element) => contains(element, activeEl)) ||
          popupTree?.descendantContains(
            store.select('popupNodeId'),
            activeEl,
            /* includeClosed */ true,
          );

        const returnFocusValueOrFn = untrack(returnFocusRef);
        const closeType = closeTypeRef.current;
        // Resolved here: a consumer's callback or ref can depend on what unmounts with the popup.
        const returnFocusValue =
          typeof returnFocusValueOrFn === 'function'
            ? untrack(() => returnFocusValueOrFn(closeType))
            : returnFocusValueOrFn;
        const explicitReturnElement =
          typeof returnFocusValue === 'object' && resolveRef(returnFocusValue);
        const defaultReturnElement = getDefaultReturnElement();
        const defaultReturnPortal = closest(defaultReturnElement, `[${createAttribute('portal')}]`);
        const floatingPortal = closest(floatingElement, `[${createAttribute('portal')}]`);
        const isFocusInsidePortal = contains(floatingPortal, activeEl);

        const job = { cancelled: false };
        pendingReturnFocusRef.current = job;

        queueMicrotask(() => {
          if (pendingReturnFocusRef.current === job) {
            pendingReturnFocusRef.current = null;
          }
          // `true`, and `null` in case of an empty ref, fall back to the default element. That is
          // resolved again if it was removed with a popup's portal: a closing popup's elements are
          // still connected while its effects clean up, and must not be candidates.
          const returnElement =
            returnFocusValue === undefined || returnFocusValue === false
              ? null
              : explicitReturnElement ||
                (defaultReturnPortal?.isConnected === false
                  ? getDefaultReturnElement()
                  : defaultReturnElement);
          // `returnElement` if it is tabbable, otherwise its first tabbable child,
          // otherwise `returnElement` itself (which may not be tabbable at all).
          let tabbableReturnElement = getFirstTabbableElement(returnElement);
          // A hidden element, such as an item in a closed Select or `keepMounted` Menu, can't take
          // focus. Use the newest visible element focused before it instead, unless the closing
          // commit already moved focus (e.g. `autoFocus`).
          if (tabbableReturnElement?.isConnected && closest(tabbableReturnElement, '[hidden]')) {
            tabbableReturnElement = [activeEl, doc.body].includes(activeElement(doc))
              ? getPreviouslyFocusedElement(true) || null
              : null;
          }
          // Read in the cleanup on purpose: the latest `explicitReturnFocus` decides.
          const hasExplicitReturnFocus =
            untrack(explicitReturnFocusRef) ?? typeof returnFocusValueOrFn !== 'boolean';

          if (
            !job.cancelled &&
            returnFocusValueOrFn &&
            !preventReturnFocusRef.current &&
            isHTMLElement(tabbableReturnElement) &&
            // If the focus moved somewhere else after mount, avoid returning focus
            // since it likely entered a different element which should be
            // respected: https://github.com/floating-ui/floating-ui/issues/2607
            (hasExplicitReturnFocus ||
              tabbableReturnElement === activeEl ||
              activeEl === doc.body ||
              // The focused element was removed with the popup's portal.
              (isFocusInsidePortal && !floatingPortal?.isConnected) ||
              isFocusInsideFloatingTree)
          ) {
            const focusOptions: FocusOptions = { preventScroll: true };
            if (closeType === 'keyboard') {
              focusOptions.focusVisible = true;
            }
            tabbableReturnElement.focus(focusOptions);
          }

          // A cancelled return must also clear suppression before the next close.
          preventReturnFocusRef.current = false;
        });
      }

      return () => {
        cleanup();
        disposeEarlyCleanup?.();
      };
    },
  );

  // Safari may randomly scroll to the bottom of the page if an input inside a popup has focus
  // when the popup unmounts from the DOM.
  // By blurring it before the popup unmounts, we can prevent this behavior.
  createEffect(
    () => [open(), floating()] as const,
    ([isOpen, floatingElement]) => {
      if (!platform.engine.webkit || isOpen || !floatingElement) {
        return;
      }

      const activeEl = activeElement(ownerDocument(floatingElement));
      if (!isHTMLElement(activeEl) || !isTypeableElement(activeEl)) {
        return;
      }

      if (contains(floatingElement, activeEl)) {
        activeEl.blur();
      }
    },
  );

  // Synchronize the focus manager state (modal, closeOnFocusOut, open, etc.) to the
  // FloatingPortal context, which uses it to decide whether to render its own guards.
  // Solid: published once per enable with getters, so `modal`/`open`/... changes reach the portal
  // in the same flush instead of being relayed through a re-published snapshot (EFFECT_RELAY_TEAR).
  createEffect(disabled, (isDisabled) => {
    if (isDisabled || !portalContext) {
      return undefined;
    }

    portalContext.setFocusManagerState({
      get modal() {
        return modal();
      },
      get closeOnFocusOut() {
        return closeOnFocusOut();
      },
      get open() {
        return open();
      },
      onOpenChange: store.setOpen,
      get domReference() {
        return domReference();
      },
    });

    return () => {
      portalContext.setFocusManagerState(null);
    };
  });

  // Keep the floating element tabIndex in sync and clear stale focus records.
  createEffect(
    () => [disabled(), floatingFocusElement()] as const,
    ([isDisabled, focusElement]) => {
      if (isDisabled || !focusElement) {
        return undefined;
      }
      handleTabIndex(focusElement);
      return () => {
        queueMicrotask(clearDisconnectedPreviouslyFocusedElements);
      };
    },
  );

  const shouldRenderGuards = () =>
    !disabled() && (modal() ? !isUntrappedTypeableCombobox() : portalContext != null);

  return (
    <>
      <Show when={shouldRenderGuards()}>
        {(() => {
          clearRefsOnCleanup(beforeGuardRef, beforeContentFocusGuardRef, portalContext?.beforeInsideRef);
          return (
            <FocusGuard
              data-type="inside"
              ref={(element: HTMLSpanElement) => mergedBeforeGuardRef?.(element)}
              onFocus={(event) => {
                if (modal()) {
                  const els = getTabbableContent();
                  els[els.length - 1]?.focus();
                } else if (portalContext?.portalNode) {
                  preventReturnFocusRef.current = false;
                  if (isOutsideEvent(event, portalContext.portalNode)) {
                    const nextTabbable = getNextTabbable(domReference());
                    nextTabbable?.focus();
                  } else {
                    (
                      resolveRef(previousFocusableElement()) ??
                      portalContext.beforeOutsideRef.current
                    )?.focus();
                  }
                }
              }}
            />
          );
        })()}
      </Show>
      {props.children}
      <Show when={shouldRenderGuards()}>
        {(() => {
          clearRefsOnCleanup(afterGuardRef, portalContext?.afterInsideRef);
          return (
            <FocusGuard
              data-type="inside"
              ref={(element: HTMLSpanElement) => mergedAfterGuardRef?.(element)}
              onFocus={(event) => {
                if (modal()) {
                  getTabbableContent()[0]?.focus();
                } else if (portalContext?.portalNode) {
                  if (closeOnFocusOut()) {
                    preventReturnFocusRef.current = true;
                  }

                  if (isOutsideEvent(event, portalContext.portalNode)) {
                    const prevTabbable = getPreviousTabbable(domReference());
                    prevTabbable?.focus();
                  } else {
                    // A closed popup that stays mounted for its exit animation no longer renders the
                    // guards after the reference, so continue the tab order from the reference itself.
                    (
                      resolveRef(nextFocusableElement()) ??
                      portalContext.afterOutsideRef.current ??
                      getTabbableNearElement(domReference(), 1, floating())
                    )?.focus();
                  }
                }
              }}
            />
          );
        })()}
      </Show>
    </>
  );
}
