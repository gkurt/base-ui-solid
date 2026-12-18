// Port of packages/react/src/utils/popups/interactions/usePopupTypeahead.ts
//
// Solid:
// - Runs once at setup. `props` is read lazily, so pass getters for values that change.
// - React's `onBlur` bubbles; Solid's doesn't, so the props use `onFocusOut`.
// - The returned bags keep one identity. Upstream returns `{}` while disabled; this returns a live
//   object whose keys follow `enabled` (see `createLiveProps`).
import { createEffect, untrack } from 'solid-js';
import { contains } from '../../../base-utils/shadowDom';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import type { ElementProps, PopupInteractionStore } from '../types';
import { useTypeahead } from './useTypeahead';
import type { UseTypeaheadProps } from './useTypeahead';

export interface UsePopupTypeaheadProps extends Omit<
  UseTypeaheadProps,
  'getLabel' | 'getCount' | 'getActiveIndex' | 'stopTypingKeys'
> {
  /**
   * The index of the active (focused or highlighted) item in the list.
   */
  activeIndex: number | null;
  /**
   * A ref which contains all strings of the list items, by index.
   */
  listRef: { current: Array<string | null> };
  /**
   * Whether the Hook is enabled, including all internal Effects and event
   * handlers.
   * @default true
   */
  enabled?: boolean | undefined;
}

/**
 * Typeahead for a popup and its trigger. While the popup is open, typing keys don't reach other
 * handlers. The typing session continues while focus moves between the trigger and the popup, and
 * resets when the popup opens or closes.
 * @see https://floating-ui.com/docs/useTypeahead
 */
export function usePopupTypeahead(
  store: PopupInteractionStore,
  props: UsePopupTypeaheadProps,
): ElementProps {
  const enabled = () => props.enabled ?? true;
  const selectedIndex = () => props.selectedIndex ?? null;
  const open = store.useState('open');

  // Solid: the remaining props are forwarded as getters so `useTypeahead` reads them lazily.
  const { onKeyDown, endSession, reset } = useTypeahead({
    get elementsRef() {
      return props.elementsRef;
    },
    get onMatch() {
      return props.onMatch;
    },
    get disabledIndices() {
      return props.disabledIndices;
    },
    get onTyping() {
      return props.onTyping;
    },
    get resetMs() {
      return props.resetMs;
    },
    get selectedIndex() {
      return selectedIndex();
    },
    getActiveIndex: () => props.activeIndex,
    getLabel: (index) => props.listRef.current[index],
    getCount: () => props.listRef.current.length,
    get stopTypingKeys() {
      return store.select('open');
    },
  });

  const onBlur = (event: FocusEvent) => {
    const next = event.relatedTarget as Element | null;
    const currentDomReferenceElement = store.select('anchorElement');
    const currentFloatingElement = store.select('positionerElement');
    const withinComposite =
      contains(currentDomReferenceElement, next) || contains(currentFloatingElement, next);

    // Keep the session if focus moves within the composite (reference <-> floating).
    if (withinComposite) {
      return;
    }

    // End the current typing session when focus leaves the composite entirely.
    endSession();
  };

  createEffect(
    () => [open(), selectedIndex()] as const,
    ([isOpen, currentSelectedIndex]) => {
      if (!isOpen && currentSelectedIndex !== null) {
        return;
      }

      untrack(reset);
    },
  );

  // Solid: `onBlur` becomes `onFocusOut` (see the file header).
  const sharedProps = { onKeyDown, onFocusOut: onBlur };

  return createLiveProps<ElementProps>(() =>
    enabled() ? { reference: sharedProps, floating: sharedProps } : {},
  );
}
