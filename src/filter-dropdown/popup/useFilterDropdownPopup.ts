// Port of packages/react/src/filter-dropdown/popup/useFilterDropdownPopup.ts
//
// Solid:
// - Native events. React's bubbling `onFocus` becomes `onFocusIn`.
// - Upstream sees focus and keys inside nested popups because their events bubble through the
//   React tree, portals included. Solid's portaled popups don't propagate to this popup, so:
//   - whether focus sits in a nested popup is computed when the pointer moves (`isInNestedPopup`),
//     following the `aria-controls` of the triggers that opened them.
//   - the nested popups' cross-axis close keys don't reach the `onKeyDown` below; they still close
//     their own popup.
// - The dev warning is a two-phase `createEffect` over `open`. `orientation` may be an accessor,
//   read when a key arrives.
import { createEffect, type Accessor } from 'solid-js';
import { isElement, isHTMLElement } from '@floating-ui/utils/dom';
import { ownerDocument } from '../../base-utils/owner';
import { warn } from '../../base-utils/warn';
import { activeElement, closest, contains, getTarget } from '../../base-utils/shadowDom';
import { isTypeableElement } from '../../utils/popups/element';
import { useFilterDropdownRootContext } from '../root/FilterDropdownRootContext';
import { isRefocusingOwner, refocusOwner } from '../utils/refocusOwner';
import type { HTMLProps, Orientation } from '../../internals/types';
import { isCrossOrientationCloseKey } from '../../utils/popups/interactions/useListNavigation';
import { useDirection } from '../../internals/direction-context/DirectionContext';

/**
 * Interaction props for a filterable popup, whose input keeps real focus while the pointer and
 * nested popups move around it.
 *
 * @param component The public namespace, named in the missing-input warning.
 */
export function useFilterDropdownPopup(
  orientation: Orientation | Accessor<Orientation>,
  component: 'Menu' | 'Select',
): HTMLProps {
  const context = useFilterDropdownRootContext();
  const direction = useDirection();
  const { focusOwnerRef } = context;

  // Focus that entered a nested popup by keyboard or click stays there while the
  // pointer crosses the parent popup. Returning to a submenu trigger restores focus to the
  // parent input. Focus that merely followed the pointer in follows it back out.
  // Solid: computed when needed by `isInNestedPopup` (see the file header). The element that last
  // received focus through `refocusOwner` outside this popup is recorded, since that focus only
  // followed the pointer (upstream: it isn't recorded as nested focus).
  const pointerFocusRef = { current: null as Element | null };
  createEffect(
    () => context.open,
    (open) => {
      if (!open) {
        return undefined;
      }
      const doc = ownerDocument(focusOwnerRef.current);
      function handleDocumentFocusIn(event: FocusEvent) {
        const target = getTarget(event);
        if (target !== focusOwnerRef.current) {
          pointerFocusRef.current = isRefocusingOwner() ? (target as Element | null) : null;
        }
      }
      doc.addEventListener('focusin', handleDocumentFocusIn);
      return () => {
        doc.removeEventListener('focusin', handleDocumentFocusIn);
      };
    },
  );
  // A tap fires compatibility mouse events, which must not focus the input and raise the
  // on-screen keyboard.
  const pointerTypeRef = { current: 'mouse' };

  function trackPointerType(event: PointerEvent) {
    pointerTypeRef.current = event.pointerType || 'mouse';
  }

  /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => context.open,
      (open) => {
        if (open && focusOwnerRef.current === null) {
          const name = component.toLowerCase();
          warn(
            `A filterable ${name} opened without a <${component}.Input>. Render the input inside ` +
              `<${component}.Popup>, or drop <${component}.FilterProvider> for a ${name} that does ` +
              'not filter.',
          );
        }
      },
    );
  }

  // Solid: whether focus sits in a popup nested in this one, which upstream records from the
  // nested popups' focus events bubbling through the React tree. The nesting is followed through
  // the `aria-controls` of the triggers that opened them, as `MenuFilterList` finds a nested
  // popup's trigger upstream.
  function isInNestedPopup(popup: Element, element: Element | null) {
    // Focus that merely followed the pointer into a nested popup follows it back out.
    if (element == null || contains(popup, element) || element === pointerFocusRef.current) {
      return false;
    }
    const visited = new Set<Element>();
    const queue: Element[] = [popup];
    while (queue.length > 0) {
      const container = queue.shift()!;
      if (visited.has(container)) {
        continue;
      }
      visited.add(container);
      const root = container.getRootNode() as Document | ShadowRoot;
      container.querySelectorAll('[aria-controls]').forEach((trigger) => {
        const controlled = root.getElementById?.(trigger.getAttribute('aria-controls')!);
        if (controlled && controlled !== popup) {
          queue.push(closest(controlled, '[data-rootownerid], [role="dialog"]') ?? controlled);
        }
      });
      if (container !== popup && contains(container, element)) {
        return true;
      }
    }
    return false;
  }

  function restoreInputFocus(
    event: MouseEvent & { currentTarget: HTMLElement },
    enteredTrigger: boolean,
  ) {
    const focusOwner = focusOwnerRef.current;
    if (!context.open || !focusOwner) {
      return;
    }

    const activeEl = activeElement(ownerDocument(event.currentTarget));
    if (activeEl === focusOwner || contains(event.currentTarget, activeEl)) {
      return;
    }

    // The composed path only contains this popup when the pointer is really over it, and a
    // closing popup must not re-capture focus during its exit transition.
    let submenuTrigger: HTMLElement | null = null;
    const nearestPopup = event.composedPath().find((node) => {
      if (!isHTMLElement(node)) {
        return false;
      }
      if (node.getAttribute('role') === 'dialog' || node.hasAttribute('data-rootownerid')) {
        return true;
      }
      if (node.hasAttribute('aria-haspopup')) {
        submenuTrigger = node;
      }
      return false;
    });
    if (nearestPopup !== event.currentTarget) {
      return;
    }

    // A nested popup that took focus keeps it while the pointer moves over the parent popup.
    // Entering a submenu trigger returns focus to the parent's input.
    if (isInNestedPopup(event.currentTarget, activeEl) && !(enteredTrigger && submenuTrigger)) {
      return;
    }
    if (
      enteredTrigger &&
      submenuTrigger &&
      isElement(event.relatedTarget) &&
      contains(submenuTrigger, event.relatedTarget)
    ) {
      return;
    }
    refocusOwner(focusOwner);
  }

  return {
    // The input owns virtual focus.
    'aria-activedescendant': undefined,
    // Not valid on a dialog; the list's implicit orientation is already vertical.
    'aria-orientation': undefined,
    onMouseDown(event: MouseEvent) {
      if (getTarget(event) === event.currentTarget) {
        // Keep focus on the virtual focus owner when the popup's own background is pressed.
        event.preventDefault();
      }
    },
    onPointerDown: trackPointerType,
    // `pointerover` precedes the compatibility `mouseover`, so a mouse entering right after a tap
    // is recognized before the handoff below.
    onPointerOver: trackPointerType,
    onPointerMove: trackPointerType,
    onMouseMove(event: MouseEvent & { currentTarget: HTMLElement }) {
      if (pointerTypeRef.current === 'mouse') {
        restoreInputFocus(event, false);
      }
    },
    onMouseOver(event: MouseEvent & { currentTarget: HTMLElement }) {
      if (
        pointerTypeRef.current === 'mouse' &&
        isInNestedPopup(event.currentTarget, activeElement(ownerDocument(event.currentTarget)))
      ) {
        restoreInputFocus(event, true);
      }
    },
    onFocusIn(event: FocusEvent & { currentTarget: HTMLElement }) {
      // `focusin` bubbles, so this also sees the owner itself being focused.
      // Solid: upstream records focus entering a nested popup here, which `isInNestedPopup`
      // computes instead.
      const target = getTarget(event);

      // Focus that lands on the popup itself, the focus manager's fallback target, moves on to
      // the input, which owns focus while the menu filters.
      if (context.open && target === event.currentTarget) {
        focusOwnerRef.current?.focus({ preventScroll: true });
      }
    },
    onKeyDown(event: KeyboardEvent) {
      const target = getTarget(event);
      if (target === focusOwnerRef.current || isTypeableElement(target)) {
        return;
      }

      const currentOrientation = typeof orientation === 'function' ? orientation() : orientation;
      if (
        isCrossOrientationCloseKey(event.key, currentOrientation, direction() === 'rtl', false)
      ) {
        focusOwnerRef.current?.focus({ preventScroll: true });
        event.stopPropagation();
      }
    },
  } as HTMLProps;
}
