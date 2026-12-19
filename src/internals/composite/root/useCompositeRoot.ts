// Port of packages/react/src/internals/composite/root/useCompositeRoot.ts
// Solid:
// - Parameters are read lazily (getters); `highlightedIndex` is returned as an accessor.
// - Native events: `event.nativeEvent` is the event itself.
// - The root listens to `focusin` (`onFocusIn`): React's `onFocus` bubbles from the items, Solid's
//   binds the non-bubbling `focus` event.
// - Writes become visible after a flush. Like upstream's render closures, handlers read the
//   highlighted index of the last flush.
import { createEffect, untrack, type Accessor } from 'solid-js';
import { isElementDisabled } from '../../../base-utils/isElementDisabled';
import { useMergedRefs } from '../../../base-utils/useMergedRefs';
import { EMPTY_ARRAY } from '../../../base-utils/empty';
import { activeElement, contains, getTarget } from '../../../base-utils/shadowDom';
import { ownerDocument } from '../../../base-utils/owner';
import { signal } from '../../../base-utils/signal';
import type { TextDirection } from '../../direction-context/DirectionContext';
import {
  COMPOSITE_KEYS,
  ARROW_DOWN,
  ARROW_LEFT,
  ARROW_RIGHT,
  ARROW_UP,
  END,
  HOME,
  MODIFIER_KEYS,
  findNonDisabledListIndex,
  getMaxListIndex,
  getMinListIndex,
  isListIndexDisabled,
  isIndexOutOfListBounds,
  isNativeInput,
  scrollIntoViewIfNeeded,
} from '../composite';
import type { ModifierKey } from '../composite';
import { isElementVisible } from '../listIndex';
import { ACTIVE_COMPOSITE_ITEM, COMPOSITE_ROOT_ATTRIBUTE } from '../constants';
import type { CompositeMetadata } from '../list/CompositeList';
import type { HTMLProps } from '../../types';
import type { CompositeGridNavigator } from './gridNavigation';

type Ref<T> = ((instance: T) => void) | { current: T | null };

export interface UseCompositeRootParameters {
  orientation?: 'horizontal' | 'vertical' | 'both' | undefined;
  grid?: CompositeGridNavigator | undefined;
  loopFocus?: boolean | undefined;
  onLoop?:
    | ((
        event: KeyboardEvent,
        prevIndex: number,
        nextIndex: number,
        elementsRef: { current: Array<HTMLElement | null> },
      ) => number)
    | undefined;
  highlightedIndex?: number | undefined;
  onHighlightedIndexChange?: ((index: number) => void) | undefined;
  direction: TextDirection;
  rootRef?: Ref<Element> | undefined;
  /**
   * When `true`, pressing the Home key moves focus to the first item,
   * and pressing the End key moves focus to the last item.
   * @default false
   */
  enableHomeAndEndKeys?: boolean | undefined;
  /**
   * When `true`, keypress events on Composite's navigation keys
   * be stopped with event.stopPropagation().
   * @default false
   */
  stopEventPropagation?: boolean | undefined;
  /**
   * Array of item indices to be considered disabled.
   * Used for composite items that are focusable when disabled.
   */
  disabledIndices?: number[] | undefined;
  /**
   * Array of [modifier key values](https://developer.mozilla.org/en-US/docs/Web/API/UI_Events/Keyboard_event_key_values#modifier_keys) that should allow normal keyboard actions
   * when pressed. By default, all modifier keys prevent normal actions.
   * @default []
   */
  modifierKeys?: ModifierKey[] | undefined;
}

export function useCompositeRoot(params: UseCompositeRootParameters) {
  const loopFocus = () => params.loopFocus ?? true;
  const orientation = () => params.orientation ?? 'both';
  const modifierKeys = () => params.modifierKeys ?? (EMPTY_ARRAY as ModifierKey[]);

  const [internalHighlightedIndex, internalSetHighlightedIndex] = signal(0);

  const rootRef = { current: null as HTMLElement | null };
  // Solid: the external ref is read once (refs are attached once).
  const mergedRef = useMergedRefs<HTMLElement>(
    rootRef,
    untrack(() => params.rootRef) as Ref<HTMLElement> | undefined,
  );

  const elementsRef = { current: [] as Array<HTMLElement | null> };
  const hasSetDefaultIndexRef = { current: false };
  const highlightedElementRef = { current: null as HTMLElement | null };

  const highlightedIndex: Accessor<number> = () =>
    params.highlightedIndex ?? internalHighlightedIndex();
  const onHighlightedIndexChange = (index: number, shouldScrollIntoView?: boolean) => {
    highlightedElementRef.current = elementsRef.current[index] ?? null;
    (params.onHighlightedIndexChange ?? internalSetHighlightedIndex)(index);
    if (shouldScrollIntoView) {
      const newActiveItem = elementsRef.current[index];
      scrollIntoViewIfNeeded(rootRef.current, newActiveItem, params.direction, orientation());
    }
  };

  // Moves the tab stop to the item that should hold it: the focused item, otherwise the active
  // item, otherwise the highlighted one.
  const syncTabStop = () => {
    const elements = elementsRef.current;
    const highlighted = untrack(highlightedIndex);
    // Called from effect apply phases (CompositeList map changes): read untracked.
    const disabledIndices = untrack(() => params.disabledIndices);

    // An item removed in this commit stays listed until the list flushes. When it held the tab
    // stop, the flush decides where the tab stop goes.
    if (elements[highlighted]?.isConnected === false) {
      return null;
    }

    const focusedElement = activeElement(ownerDocument(rootRef.current));
    const activeItem =
      elements.find((compositeElement) => compositeElement === focusedElement) ??
      elements.find((compositeElement) => compositeElement?.hasAttribute(ACTIVE_COMPOSITE_ITEM)) ??
      null;
    const activeIndex = activeItem ? elements.indexOf(activeItem) : -1;

    let nextIndex = activeIndex;

    // A disabled item should not hold the single roving tab stop: a natively disabled
    // element is removed from the tab order, and an aria-disabled one should not be the
    // entry point. Move the tab stop to an enabled item. If every item is disabled, keep
    // it where it is. A focused item keeps the tab stop either way.
    if (
      (!activeItem || activeItem !== focusedElement) &&
      isListIndexDisabled(elements, activeIndex === -1 ? highlighted : activeIndex, disabledIndices)
    ) {
      nextIndex = getFallbackIndex(elements, disabledIndices, -1);
      // No item can take focus while an ancestor hides the composite, so choose the tab stop
      // it needs once shown.
      if (nextIndex === -1) {
        nextIndex = isElementVisible(rootRef.current)
          ? activeIndex
          : getFallbackIndex(elements, disabledIndices, activeIndex, true);
      }
    }

    if (nextIndex !== -1) {
      onHighlightedIndexChange(nextIndex);
    }

    return activeItem;
  };

  const onMapChange = (map: Map<Element, CompositeMetadata<any>>) => {
    if (map.size === 0) {
      return;
    }

    // An item can take focus before it registers, for example with `autoFocus`. Its focus handler
    // reports index -1 then, so the tab stop moves to it here once the list resolves.
    const focusedElement = activeElement(ownerDocument(rootRef.current));

    if (hasSetDefaultIndexRef.current) {
      const elements = elementsRef.current;
      const highlighted = untrack(highlightedIndex);
      // Items added or removed around the highlighted one shift its index, so the tab stop would
      // otherwise move to a different item and navigation would resume from the wrong position.
      const nextIndex = elements.indexOf(highlightedElementRef.current);
      const focusedIndex = focusedElement ? elements.indexOf(focusedElement as HTMLElement) : -1;

      if (nextIndex === -1 && focusedIndex !== -1) {
        onHighlightedIndexChange(focusedIndex);
      } else if (nextIndex === -1) {
        // A replacement at the same index can keep the tab stop. Otherwise move it to an
        // eligible item so a missing, hidden, or disabled replacement does not take the
        // composite out of the tab order.
        const replacement = elements[highlighted];
        // Runs in CompositeList's effect apply phase: read untracked.
        const disabledIndices = untrack(() => params.disabledIndices);
        if (!replacement || isListIndexDisabled(elements, highlighted, disabledIndices)) {
          onHighlightedIndexChange(getFallbackIndex(elements, disabledIndices));
        } else {
          highlightedElementRef.current = replacement;
        }
      } else if (nextIndex !== highlighted) {
        onHighlightedIndexChange(nextIndex);
      }
      return;
    }

    hasSetDefaultIndexRef.current = true;

    scrollIntoViewIfNeeded(rootRef.current, syncTabStop(), params.direction, orientation());
  };

  createEffect(
    () => [params.disabledIndices, params.highlightedIndex, highlightedIndex()] as const,
    ([disabledIndices, externalHighlightedIndex, highlighted]) => {
      // `disabledIndices` can resolve a render after the initial map population
      // (e.g. Toolbar derives it from item metadata through a state update), so the
      // default tab stop at index 0 may now point at a disabled item, leaving the
      // composite without a reachable tab stop. Re-validate and move it to the first
      // enabled item. Gated on `disabledIndices` being provided so composites that
      // rely on the DOM disabled fallback keep their existing behavior.
      if (
        disabledIndices == null ||
        externalHighlightedIndex != null ||
        !hasSetDefaultIndexRef.current
      ) {
        return;
      }
      const elements = elementsRef.current;
      if (isListIndexDisabled(elements, highlighted, disabledIndices)) {
        const firstEnabledIndex = findNonDisabledListIndex(elements, { disabledIndices });
        if (!isIndexOutOfListBounds(elements, firstEnabledIndex)) {
          onHighlightedIndexChange(firstEnabledIndex);
        }
      }
    },
  );

  const wrappedOnLoop = (event: KeyboardEvent, prevIndex: number, nextIndex: number) => {
    const onLoop = params.onLoop;
    if (!onLoop) {
      return nextIndex;
    }
    return onLoop(event, prevIndex, nextIndex, elementsRef);
  };

  // Stable so that `relayKeyboardEvent` does not invalidate identity-sensitive
  // consumers (the `CompositeRootContext` value and trigger data forwarding).
  const onKeyDown = (event: KeyboardEvent) => {
    const enableHomeAndEndKeys = params.enableHomeAndEndKeys;
    const isHomeOrEnd = event.key === HOME || event.key === END;
    if (!COMPOSITE_KEYS.has(event.key) || (!enableHomeAndEndKeys && isHomeOrEnd)) {
      return;
    }

    if (isModifierKeySet(event, modifierKeys())) {
      return;
    }

    const element = rootRef.current;
    if (!element) {
      return;
    }

    const orientationValue = orientation();
    const disabledIndices = params.disabledIndices;
    const highlighted = untrack(highlightedIndex);
    const isRtl = params.direction === 'rtl';

    const horizontalForwardKey = isRtl ? ARROW_LEFT : ARROW_RIGHT;
    const horizontalBackwardKey = isRtl ? ARROW_RIGHT : ARROW_LEFT;
    const forwardKey = orientationValue === 'vertical' ? ARROW_DOWN : horizontalForwardKey;
    const backwardKey = orientationValue === 'vertical' ? ARROW_UP : horizontalBackwardKey;

    const target = getTarget(event);
    if (target != null && isNativeInput(target) && !isElementDisabled(target)) {
      const selectionStart = target.selectionStart;
      const selectionEnd = target.selectionEnd;
      const textContent = target.value;
      // return to native textbox behavior when
      // 1 - Shift is held to make a text selection, or if there already is a text selection
      if (selectionStart == null || event.shiftKey || selectionStart !== selectionEnd) {
        return;
      }
      // 2 - arrow-ing forward and not in the last position of the text
      if (event.key !== backwardKey && selectionStart < textContent.length) {
        return;
      }
      // 3 -arrow-ing backward and not in the first position of the text
      if (event.key !== forwardKey && selectionStart > 0) {
        return;
      }
    }

    let nextIndex = highlighted;
    const minIndex = getMinListIndex(elementsRef, disabledIndices);
    const maxIndex = getMaxListIndex(elementsRef, disabledIndices);

    const grid = params.grid;
    if (grid) {
      nextIndex = grid({
        disabledIndices,
        elementsRef,
        event,
        highlightedIndex: highlighted,
        loopFocus: loopFocus(),
        maxIndex,
        minIndex,
        onLoop: wrappedOnLoop,
        orientation: orientationValue,
        rtl: isRtl,
      });
    }

    const isForwardKey =
      (orientationValue !== 'vertical' && event.key === horizontalForwardKey) ||
      (orientationValue !== 'horizontal' && event.key === ARROW_DOWN);
    const isBackwardKey =
      (orientationValue !== 'vertical' && event.key === horizontalBackwardKey) ||
      (orientationValue !== 'horizontal' && event.key === ARROW_UP);

    if (enableHomeAndEndKeys) {
      if (event.key === HOME) {
        nextIndex = minIndex;
      } else if (event.key === END) {
        nextIndex = maxIndex;
      }
    }

    if (nextIndex === highlighted && (isForwardKey || isBackwardKey)) {
      if (loopFocus() && nextIndex === (isForwardKey ? maxIndex : minIndex)) {
        nextIndex = isForwardKey ? minIndex : maxIndex;
        const onLoop = params.onLoop;
        if (onLoop) {
          nextIndex = onLoop(event, highlighted, nextIndex, elementsRef);
        }
      } else {
        nextIndex = findNonDisabledListIndex(elementsRef.current, {
          startingIndex: nextIndex,
          decrement: isBackwardKey,
          disabledIndices,
        });
      }
    }

    if (nextIndex !== highlighted && !isIndexOutOfListBounds(elementsRef.current, nextIndex)) {
      if (params.stopEventPropagation) {
        event.stopPropagation();
      }

      if (grid || isHomeOrEnd || isForwardKey || isBackwardKey) {
        event.preventDefault();
      }
      onHighlightedIndexChange(nextIndex, true);

      // Wait for FocusManager `returnFocus` to execute.
      queueMicrotask(() => {
        elementsRef.current[nextIndex]?.focus();
      });
    }
  };

  // Portaled children such as popups still bubble React events up to the root, but they aren't
  // part of the composite. Like other React handlers, this reads React's `event.target` (#4516).
  function isFromOutsideRoot(event: Event) {
    return !contains(rootRef.current, event.target as Element);
  }

  const props: HTMLProps & Record<typeof COMPOSITE_ROOT_ATTRIBUTE, string> = {
    [COMPOSITE_ROOT_ATTRIBUTE]: '',
    ref: mergedRef,
    // Solid: `focusin`, the bubbling event React's `onFocus` listens to.
    onFocusIn(event: FocusEvent) {
      if (isFromOutsideRoot(event)) {
        return;
      }
      const target = getTarget(event);
      // A focused item reports its own index, but until it re-renders with the index its list
      // delivered, that index is -1, for example when the item is focused in a mount effect. The
      // tab stop would then be on no item, so the item is resolved from the list instead.
      const focusedIndex = elementsRef.current.indexOf(target as HTMLElement | null);
      if (focusedIndex !== -1) {
        onHighlightedIndexChange(focusedIndex);
      }

      if (target == null || !isNativeInput(target)) {
        return;
      }
      target.setSelectionRange(0, target.value.length);
    },
    onKeyDown(event: KeyboardEvent) {
      if (isFromOutsideRoot(event)) {
        return;
      }
      onKeyDown(event);
    },
  } as HTMLProps & Record<typeof COMPOSITE_ROOT_ATTRIBUTE, string>;

  return {
    props,
    highlightedIndex,
    onHighlightedIndexChange,
    elementsRef,
    onMapChange,
    relayKeyboardEvent: onKeyDown,
    syncTabStop,
  };
}

// Resolves the item that should hold the tab stop: the active item when it can take focus,
// otherwise the first item that can. Falls back to index 0 by default so an all-disabled composite
// keeps the index in range and regains a tab stop as soon as one of its items becomes focusable.
function getFallbackIndex(
  elements: Array<HTMLElement | null>,
  disabledIndices?: number[],
  defaultIndex = 0,
  ignoreAncestorVisibility = false,
) {
  let fallbackIndex = -1;

  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];

    if (
      !element ||
      isListIndexDisabled(elements, index, disabledIndices, ignoreAncestorVisibility)
    ) {
      continue;
    }

    if (element.hasAttribute(ACTIVE_COMPOSITE_ITEM)) {
      return index;
    }

    if (fallbackIndex === -1) {
      fallbackIndex = index;
    }
  }

  return fallbackIndex === -1 ? defaultIndex : fallbackIndex;
}

function isModifierKeySet(event: KeyboardEvent, ignoredModifierKeys: ModifierKey[]) {
  for (const key of MODIFIER_KEYS) {
    if (ignoredModifierKeys.includes(key)) {
      continue;
    }
    if (event.getModifierState(key)) {
      return true;
    }
  }
  return false;
}
