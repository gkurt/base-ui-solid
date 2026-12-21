// Port of packages/react/src/utils/popups/interactions/useListNavigation.ts
//
// Solid:
// - Runs once at setup. `props` is read lazily, so pass getters for values that change. The dev
//   warnings run once at setup.
// - Layout effects become two-phase effects whose compute reads every dependency. Solid runs them
//   in creation order, like React runs one component's layout effects. The effect that runs after
//   every render (recording the previous `open` and mount state) runs on the values it records.
// - Callbacks that can run inside an effect's apply phase (`onNavigate`, `focusItem`) read reactive
//   values with `untrack`.
// - Events are native: `event.nativeEvent` becomes `event`.
// - The returned bags are built once. Bags whose key set changes (`floating` and `reference` with
//   `aria-activedescendant`, and the whole result, which upstream empties while disabled) are live
//   props objects (see `createLiveProps`).
// - Scrolling the focused item into view: see `scrollIntoViewWithinPopup`.
import { createEffect, createRoot, getOwner, runWithOwner, untrack } from 'solid-js';
import { useAnimationFrame } from '../../../base-utils/useAnimationFrame';
import { ownerDocument } from '../../../base-utils/owner';
import { activeElement, contains, getTarget } from '../../../base-utils/shadowDom';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import { isElement, isHTMLElement } from '@floating-ui/utils/dom';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import type { ElementProps, PopupInteractionStore } from '../types';
import {
  getMaxListIndex,
  getMinListIndex,
  getNextListIndex,
  isIndexOutOfListBounds,
} from '../../../internals/composite/listIndex';
import type { gridNavigation } from './gridNavigation';
import { ARROW_DOWN, ARROW_LEFT, ARROW_RIGHT, ARROW_UP } from '../constants';
import { getFloatingFocusElement, isTypeableCombobox, isTypeableElement } from '../element';
import { enqueueFocus } from '../focus/enqueueFocus';
import {
  isStationaryWebKitPointer,
  isVirtualClick,
  isVirtualPointerEvent,
  stopEvent,
} from '../event';


function doSwitch(
  orientation: UseListNavigationProps['orientation'],
  vertical: boolean,
  horizontal: boolean,
) {
  switch (orientation) {
    case 'vertical':
      return vertical;
    case 'horizontal':
      return horizontal;
    default:
      return vertical || horizontal;
  }
}

export function isMainOrientationKey(
  key: string,
  orientation: UseListNavigationProps['orientation'],
) {
  const vertical = key === ARROW_UP || key === ARROW_DOWN;
  const horizontal = key === ARROW_LEFT || key === ARROW_RIGHT;
  return doSwitch(orientation, vertical, horizontal);
}

export function isMainOrientationToEndKey(
  key: string,
  orientation: UseListNavigationProps['orientation'],
  rtl: boolean,
) {
  const vertical = key === ARROW_DOWN;
  const horizontal = rtl ? key === ARROW_LEFT : key === ARROW_RIGHT;
  return (
    doSwitch(orientation, vertical, horizontal) || key === 'Enter' || key === ' ' || key === ''
  );
}

export function isCrossOrientationOpenKey(
  key: string,
  orientation: UseListNavigationProps['orientation'],
  rtl: boolean,
) {
  const vertical = rtl ? key === ARROW_LEFT : key === ARROW_RIGHT;
  const horizontal = key === ARROW_DOWN;
  return doSwitch(orientation, vertical, horizontal);
}

export function isCrossOrientationCloseKey(
  key: string,
  orientation: UseListNavigationProps['orientation'],
  rtl: boolean,
  grid: boolean,
) {
  const vertical = rtl ? key === ARROW_RIGHT : key === ARROW_LEFT;
  const horizontal = key === ARROW_UP;
  if (orientation === 'both' || (orientation === 'horizontal' && grid)) {
    return key === 'Escape';
  }
  return doSwitch(orientation, vertical, horizontal);
}

export interface UseListNavigationProps {
  /**
   * A ref that holds an array of list items.
   * @default empty list
   */
  listRef: { current: Array<HTMLElement | null> };
  /**
   * The index of the currently active (focused or highlighted) item, which may
   * or may not be selected.
   * @default null
   */
  activeIndex: number | null;
  /**
   * A callback that is called when the user navigates to a new active item,
   * passed in a new `activeIndex`.
   */
  onNavigate?:
    ((activeIndex: number | null, event: Event | undefined) => void) | undefined;
  /**
   * Whether the Hook is enabled, including all internal Effects and event
   * handlers.
   * @default true
   */
  enabled?: boolean | undefined;
  /**
   * The currently selected item index, which may or may not be active.
   * @default null
   */
  selectedIndex?: number | null | undefined;
  /**
   * Whether to focus the item upon opening the floating element. 'auto' infers
   * what to do based on the input type (keyboard vs. pointer), while a boolean
   * value will force the value.
   * @default 'auto'
   */
  focusItemOnOpen?: boolean | 'auto' | undefined;
  /**
   * Whether hovering an item synchronizes the focus.
   * @default true
   */
  focusItemOnHover?: boolean | undefined;
  /**
   * Whether pressing an arrow key on the navigation's main axis opens the
   * floating element.
   * @default true
   */
  openOnArrowKeyDown?: boolean | undefined;
  /**
   * By default elements with either a `disabled` or `aria-disabled` attribute
   * are skipped in the list navigation — however, this requires the items to
   * be rendered.
   * This prop allows you to manually specify indices which should be disabled,
   * overriding the default logic.
   * For Windows-style select popups, where the menu does not open when
   * navigating via arrow keys, specify an empty array.
   * @default undefined
   */
  disabledIndices?: ReadonlyArray<number> | ((index: number) => boolean) | undefined;
  /**
   * Determines whether focus can escape the list, such that nothing is selected
   * after navigating beyond the boundary of the list. In some
   * autocomplete/combobox components, this may be desired, as screen
   * readers will return to the input.
   * `loopFocus` must be `true`.
   * @default false
   */
  allowEscape?: boolean | undefined;
  /**
   * Determines whether focus should loop around when navigating past the first
   * or last item.
   * @default false
   */
  loopFocus?: boolean | undefined;
  /**
   * If the list is nested within another one (e.g. a nested submenu), the
   * navigation semantics change.
   * @default false
   */
  nested?: boolean | undefined;
  /**
   * Allows to specify the orientation of the parent list, which is used to
   * determine the direction of the navigation.
   * This is useful when list navigation is used within a Composite,
   * as the hook can't determine the orientation of the parent list automatically.
   */
  parentOrientation?: UseListNavigationProps['orientation'] | undefined;
  /**
   * Whether the direction of the floating element's navigation is in RTL
   * layout.
   * @default false
   */
  rtl?: boolean | undefined;
  /**
   * Whether the focus is virtual (using `aria-activedescendant`).
   * Use this if you need focus to remain on the reference element
   * (such as an input), but allow arrow keys to navigate list items.
   * This is common in autocomplete listbox components.
   * Your virtually-focused list items must have a unique `id` set on them.
   * @default false
   */
  virtual?: boolean | undefined;
  /**
   * The orientation in which navigation occurs.
   * @default 'vertical'
   */
  orientation?: 'vertical' | 'horizontal' | 'both' | undefined;
  /**
   * The orientation used to open the list from its trigger.
   * @default orientation
   */
  triggerOrientation?: 'vertical' | 'horizontal' | 'both' | undefined;
  /**
   * The id of the root component.
   */
  id?: string | undefined;
  /**
   * Whether to clear the active index when the pointer leaves an item.
   * @default true
   */
  resetOnPointerLeave?: boolean | undefined;
  /**
   * Focus target used when a nested list returns to a virtually focused parent.
   */
  nestedReturnFocusRef?: { current: HTMLElement | null } | undefined;
  /**
   * Computes two-dimensional list navigation for grid-capable consumers.
   */
  grid?: typeof gridNavigation | null | undefined;
  /**
   * Whether Tab closes the open list the same way Shift+Tab does.
   * @default false
   */
  closeOnTab?: boolean | undefined;
}

/**
 * Adds arrow key-based navigation of a list of items, either using real DOM
 * focus or virtual focus.
 * @see https://floating-ui.com/docs/useListNavigation
 */
export function useListNavigation(
  store: PopupInteractionStore,
  props: UseListNavigationProps,
): ElementProps {
  const listRef = {
    get current() {
      return props.listRef.current;
    },
  };
  const activeIndex = () => props.activeIndex;
  const enabled = () => props.enabled ?? true;
  const selectedIndex = () => props.selectedIndex ?? null;
  const allowEscape = () => props.allowEscape ?? false;
  const loopFocus = () => props.loopFocus ?? false;
  const nested = () => props.nested ?? false;
  const rtl = () => props.rtl ?? false;
  const virtual = () => props.virtual ?? false;
  const focusItemOnOpen = () => props.focusItemOnOpen ?? 'auto';
  const focusItemOnHover = () => props.focusItemOnHover ?? true;
  const openOnArrowKeyDown = () => props.openOnArrowKeyDown ?? true;
  const disabledIndices = () => props.disabledIndices;
  const orientation = () => props.orientation ?? 'vertical';
  const triggerOrientation = () => props.triggerOrientation ?? orientation();
  const id = () => props.id;
  const resetOnPointerLeave = () => props.resetOnPointerLeave ?? true;
  const navigateGrid = () => props.grid;
  const closeOnTab = () => props.closeOnTab ?? false;

  const isGrid = () => navigateGrid() != null;

  if (process.env.NODE_ENV !== 'production') {
    untrack(() => {
      if (allowEscape()) {
        if (!loopFocus()) {
          console.warn('`useListNavigation` looping must be enabled to allow escaping.');
        }

        if (!virtual()) {
          console.warn('`useListNavigation` must be virtual to allow escaping.');
        }
      }

      if (orientation() === 'vertical' && isGrid()) {
        console.warn(
          'In grid list navigation mode, the `orientation` should',
          'be either "horizontal" or "both".',
        );
      }
    });
  }

  const open = store.useState('open');
  const positionerElement = store.useState('positionerElement');
  const anchorElement = store.useState('anchorElement');

  const storeContext = store.context;

  const floatingFocusElement = () => getFloatingFocusElement(positionerElement());
  const typeableComboboxReference = () => isTypeableCombobox(anchorElement());

  const floatingFocusElementRef = {
    get current() {
      return untrack(floatingFocusElement);
    },
  };

  const tree = store.useState('popupTree');

  const focusItemOnOpenRef: { current: boolean | 'auto' } = {
    current: untrack(focusItemOnOpen),
  };
  const indexRef = { current: untrack(selectedIndex) ?? -1 };
  const keyRef: { current: null | string } = { current: null };
  const isPointerModalityRef = { current: true };

  const onNavigate = (event?: Event) => {
    untrack(() => props.onNavigate)?.(indexRef.current === -1 ? null : indexRef.current, event);
  };

  const previousMountedRef = { current: !!untrack(positionerElement) };
  const previousOpenRef = { current: untrack(open) };
  const forceSyncFocusRef = { current: false };
  const forceScrollIntoViewRef = { current: false };
  // Solid-only: the index the focus-sync effect last focused while open (see the open sync).
  const focusedIndexRef: { current: number | null } = { current: null };
  const cancelQueuedFocusRef: { current: (() => void) | null } = { current: null };

  const disabledIndicesRef = {
    get current() {
      return untrack(disabledIndices);
    },
  };
  const latestOpenRef = {
    get current() {
      return untrack(open);
    },
  };
  const selectedIndexRef = {
    get current() {
      return untrack(selectedIndex);
    },
  };
  const resetOnPointerLeaveRef = {
    get current() {
      return untrack(resetOnPointerLeave);
    },
  };

  const focusFrame = useAnimationFrame();
  const waitForListPopulatedFrame = useAnimationFrame();

  const focusItem = () => {
    // Synchronous navigation must also supersede any deferred focus from an earlier update.
    focusFrame.cancel();

    const isVirtual = untrack(virtual);

    function runFocus(item: HTMLElement) {
      if (!isVirtual) {
        cancelQueuedFocusRef.current = enqueueFocus(item, {
          sync: forceSyncFocusRef.current,
          preventScroll: true,
        });
      }
    }

    const initialItem = listRef.current[indexRef.current];
    const forceScrollIntoView = forceScrollIntoViewRef.current;

    if (initialItem) {
      runFocus(initialItem);
    }

    const focusWaitedItem = () => {
      const waitedItem = listRef.current[indexRef.current] || initialItem;

      if (!waitedItem) {
        return;
      }

      if (!initialItem) {
        runFocus(waitedItem);
      }

      if (forceScrollIntoView || !isPointerModalityRef.current) {
        // JSDOM doesn't support `.scrollIntoView()` but it's widely supported
        // by all browsers.
        waitedItem.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        // Solid-only: see `scrollIntoViewWithinPopup`. After the call above it finds the item in
        // view and does nothing; it scrolls the popup's own scrollers where `scrollIntoView` is
        // missing (jsdom).
        scrollIntoViewWithinPopup(waitedItem, untrack(positionerElement));
      }
    };

    if (forceSyncFocusRef.current) {
      focusWaitedItem();
    } else {
      focusFrame.request(focusWaitedItem);
    }
  };

  createEffect(orientation, (currentOrientation) => {
    storeContext.orientation = currentOrientation;
  });

  // Reset on its own: an explicit `focusItemOnOpen` can change one render before `open` does,
  // which must not discard the key the trigger just recorded.
  createEffect(open, (isOpen) => {
    if (!isOpen) {
      keyRef.current = null;
    }
  });

  createEffect(
    () => [open(), focusItemOnOpen()] as const,
    ([isOpen, currentFocusItemOnOpen]) => {
      // Explicit values can change with the opening interaction. Keep an inferred 'auto' value
      // from the trigger event, but apply a boolean before the initial highlight is synchronized.
      if (!isOpen || currentFocusItemOnOpen !== 'auto') {
        focusItemOnOpenRef.current = currentFocusItemOnOpen;
      }
    },
  );

  // Solid-only: until the positioner first mounts, the effects below have nothing to do (each
  // waits for it, or for `previousMountedRef`, which follows it), so they're created, in this
  // order, when it first appears, under an owner made now.
  const createMountedEffects = () => {
    // Sync `selectedIndex` to be the `activeIndex` upon opening the floating
    // element. Also, reset `activeIndex` upon closing the floating element.
    // Solid: effects re-run on every notification, while upstream's re-runs only when a dependency
    // changes. A re-run with unchanged values would re-highlight the selected item (e.g. when an
    // inline Combobox reopens after its highlight was cleared), so such a run is skipped.
    // `selectedIndex` is read only while open, since a closed run ignores it: a Combobox
    // re-indexes its selection once it closes, which would otherwise re-run this effect for
    // nothing (EFFECT_RELAY_TEAR).
    let openSyncDeps: readonly unknown[] | undefined;
    createEffect(
      () => [enabled(), open(), positionerElement(), open() ? selectedIndex() : null] as const,
      (deps) => {
        const [isEnabled, isOpen, positioner, currentSelectedIndex] = deps;
        if (openSyncDeps && deps.every((value, index) => value === openSyncDeps![index])) {
          return;
        }
        // Solid: whether the list was mounted at this effect's previous run, rather than
        // `previousMountedRef`, which another effect updates and may already hold this run's value.
        const wasMounted = openSyncDeps ? openSyncDeps[2] != null : previousMountedRef.current;
        openSyncDeps = deps;
        if (!isEnabled) {
          return;
        }

        if (isOpen && positioner) {
          indexRef.current = currentSelectedIndex ?? -1;
          if (focusItemOnOpenRef.current && currentSelectedIndex != null) {
            // Regardless of the pointer modality, we want to ensure the selected
            // item comes into view when the floating element is opened.
            forceScrollIntoViewRef.current = true;
            onNavigate();
            // Solid: a store can highlight the selected item in the commit that opens the list
            // (`SelectStore`), and the effect below can then focus it before this one runs. It
            // won't run again for the same index, so focus and scroll it here.
            if (focusedIndexRef.current === currentSelectedIndex) {
              focusItem();
              forceScrollIntoViewRef.current = false;
            }
          }
        } else if (wasMounted) {
          // Reset the active index when the list is no longer open and mounted (closing or
          // unmounting). `onNavigate` is a stable callback that always forwards to the latest
          // `onNavigate` prop.
          indexRef.current = -1;
          onNavigate();
        }
      },
    );

    // Sync `activeIndex` to be the focused item while the floating element is
    // open.
    // Solid: `activeIndex` is read only while open, since a closed run ignores it. The effect above
    // resets it a flush after the close, which would otherwise re-run this one for nothing
    // (EFFECT_RELAY_TEAR). Upstream's initial sync, which highlights the first or last item when
    // the list opens with no active item, is the effect below: it writes `activeIndex`, which this
    // effect reads, so as one effect it re-ran on its own write (EFFECT_WRITES_OWN_SOURCE).
    createEffect(
      () => [enabled(), open(), positionerElement(), open() ? activeIndex() : null] as const,
      ([isEnabled, isOpen, positioner, currentActiveIndex]) => {
        if (!isEnabled) {
          return;
        }
        focusedIndexRef.current = null;
        if (!isOpen) {
          forceSyncFocusRef.current = false;
          return;
        }
        if (!positioner) {
          return;
        }

        if (currentActiveIndex == null) {
          forceSyncFocusRef.current = false;

          if (selectedIndexRef.current != null) {
            return;
          }

          // Reset while the floating element was open (e.g. the list changed).
          if (previousMountedRef.current) {
            indexRef.current = -1;
            focusItem();
          }
        } else if (!isIndexOutOfListBounds(listRef.current, currentActiveIndex)) {
          indexRef.current = currentActiveIndex;
          focusItem();
          forceScrollIntoViewRef.current = false;
          focusedIndexRef.current = currentActiveIndex;
        }
      },
    );

    // Initial sync.
    // Solid: part of the effect above upstream (see there). It runs when the list opens or mounts,
    // before the effect below records the previous state, and reads `activeIndex` untracked.
    createEffect(
      () =>
        [enabled(), open(), positionerElement(), nested(), triggerOrientation(), rtl()] as const,
      ([isEnabled, isOpen, positioner, isNested, currentTriggerOrientation, isRtl]) => {
        if (!isEnabled || !isOpen || !positioner || untrack(activeIndex) != null) {
          return;
        }
        if (selectedIndexRef.current != null) {
          return;
        }

        // Solid: an explicit `focusItemOnOpen` that changes in the same flush as `open` (a filterable
        // select's `keyboardOpen`) may reach the effect that records it after this one; apply it here too.
        const explicitFocusItemOnOpen = untrack(focusItemOnOpen);
        if (explicitFocusItemOnOpen !== 'auto') {
          focusItemOnOpenRef.current = explicitFocusItemOnOpen;
        }
        if (
          (!previousOpenRef.current || !previousMountedRef.current) &&
          focusItemOnOpenRef.current &&
          (keyRef.current != null || focusItemOnOpenRef.current === true)
        ) {
          let runs = 0;
          const waitForListPopulated = () => {
            if (listRef.current[0] == null) {
              // Avoid letting the browser paint if possible on the first try,
              // otherwise use rAF. Don't try more than twice, since something
              // is wrong otherwise.
              if (runs === 0) {
                queueMicrotask(waitForListPopulated);
              } else if (runs === 1) {
                waitForListPopulatedFrame.request(waitForListPopulated);
              }
              runs += 1;
            } else {
              // Initially focus the first non-disabled item. `disabledIndices` is deliberately
              // omitted here so attribute-disabled items (`disabled`/`aria-disabled`) are skipped
              // on open even when the consumer passes an empty `disabledIndices` array. Passing it
              // would regress that behavior (see mui/base-ui#2604).
              // The key came from the trigger, so it is read on the trigger's orientation.
              indexRef.current =
                keyRef.current == null ||
                isMainOrientationToEndKey(keyRef.current, currentTriggerOrientation, isRtl) ||
                isNested
                  ? getMinListIndex(listRef)
                  : getMaxListIndex(listRef);
              keyRef.current = null;
              onNavigate();
            }
          };

          waitForListPopulated();
        }
      },
    );

    // Ensure the parent floating element has focus when a nested child closes
    // to allow arrow key navigation to work after the pointer leaves the child.
    createEffect(
      () => [enabled(), positionerElement(), anchorElement(), tree(), virtual()] as const,
      ([isEnabled, positioner, anchor, currentTree, isVirtual]) => {
        if (!isEnabled || positioner || !currentTree || isVirtual || !previousMountedRef.current) {
          return;
        }

        const parent = currentTree.getNode(store.select('popupParentNodeId'))?.context?.elements
          .floating;
        // `positionerElement` is null here (see the guard above), so resolve the owner document
        // from an in-DOM element for realm-safety (shadow DOM/iframes): the reference element, falling
        // back to the parent floating element when the reference is virtual (`anchorElement` is null).
        const activeEl = activeElement(ownerDocument(anchor ?? parent ?? null));
        const treeContainsActiveEl = currentTree.nodes.some((node) =>
          contains(node.context?.elements.floating, activeEl),
        );

        if (parent && !treeContainsActiveEl && isPointerModalityRef.current) {
          parent.focus({ preventScroll: true });
        }
      },
    );

    // Solid: upstream runs this after every render; the refs only change with these values.
    createEffect(
      () => [open(), positionerElement()] as const,
      ([isOpen, positioner]) => {
        previousOpenRef.current = isOpen;
        previousMountedRef.current = !!positioner;
      },
    );
  };
  if (untrack(positionerElement)) {
    createMountedEffects();
  } else {
    const scope = createRoot(() => getOwner());
    let created = false;
    createEffect(
      () => created || positionerElement() != null,
      (mounted) => {
        if (mounted && !created) {
          created = true;
          runWithOwner(scope, createMountedEffects);
        }
      },
    );
  }

  const syncCurrentTarget = (event: Event) => {
    if (!latestOpenRef.current) {
      return;
    }

    const index = listRef.current.indexOf(event.currentTarget as HTMLElement);
    if (index !== -1 && (indexRef.current !== index || untrack(activeIndex) !== index)) {
      indexRef.current = index;
      onNavigate(event);
    }
  };

  const getParentOrientation = () => {
    return (
      untrack(() => props.parentOrientation) ??
      untrack(tree)?.getNode(store.select('popupParentNodeId'))?.context?.rootStore.context
        .orientation
    );
  };

  const getMinEnabledIndex = () => {
    return getMinListIndex(listRef, disabledIndicesRef.current);
  };

  const commonOnKeyDown = (event: KeyboardEvent) => {
    isPointerModalityRef.current = false;
    forceSyncFocusRef.current = true;

    // When composing a character, Chrome fires ArrowDown twice. Firefox/Safari
    // don't appear to suffer from this. `event.isComposing` is avoided due to
    // Safari not supporting it properly (although it's not needed in the first
    // place for Safari, just avoiding any possible issues).
    if (event.which === 229) {
      return;
    }

    // If the floating element is animating out, ignore navigation. Otherwise,
    // the `activeIndex` gets set to 0 despite not being open so the next time
    // the user ArrowDowns, the first item won't be focused.
    if (!latestOpenRef.current && event.currentTarget === floatingFocusElementRef.current) {
      return;
    }

    const currentOrientation = orientation();
    const isRtl = rtl();
    const currentActiveIndex = activeIndex();
    const currentDisabledIndices = disabledIndices();

    if (nested() && isCrossOrientationCloseKey(event.key, currentOrientation, isRtl, isGrid())) {
      // If the nested list's close key is also the parent navigation key,
      // let the parent navigate. Otherwise, stop propagating the event.
      if (!isMainOrientationKey(event.key, getParentOrientation())) {
        stopEvent(event);
      }

      store.setOpen(false, createChangeEventDetails(REASONS.listNavigation, event));

      const returnElement = props.nestedReturnFocusRef?.current ?? anchorElement();
      if (isHTMLElement(returnElement)) {
        returnElement.focus();
      }

      return;
    }

    // The consumer owns `activeIndex` and may decline a navigation this hook proposed, such as a
    // virtual list keeping its highlight when the reference is refocused. Declining produces no
    // re-render, so reconcile here: otherwise the cursor drifts from the rendered highlight and
    // this key moves from the wrong position.
    if (
      currentActiveIndex != null &&
      currentActiveIndex !== indexRef.current &&
      !isIndexOutOfListBounds(listRef.current, currentActiveIndex)
    ) {
      indexRef.current = currentActiveIndex;
    }

    const currentIndex = indexRef.current;
    const minIndex = getMinListIndex(listRef, currentDisabledIndices);
    const maxIndex = getMaxListIndex(listRef, currentDisabledIndices);

    if (!typeableComboboxReference()) {
      if (event.key === 'Home') {
        stopEvent(event);
        indexRef.current = minIndex;
        onNavigate(event);
      }

      if (event.key === 'End') {
        stopEvent(event);
        indexRef.current = maxIndex;
        onNavigate(event);
      }
    }

    // Grid navigation is injected by grid-capable consumers so non-grid
    // consumers (menu, select) tree-shake the grid helpers out.
    const currentNavigateGrid = navigateGrid();
    if (currentNavigateGrid != null) {
      const index = currentNavigateGrid(
        event,
        indexRef.current,
        listRef,
        currentOrientation,
        loopFocus(),
        isRtl,
        currentDisabledIndices,
        minIndex,
        maxIndex,
      );

      // The grid navigator returns the unchanged index for keys it does not handle, and
      // reporting that as a navigation would re-emit the current highlight on every keydown.
      if (index != null && index !== indexRef.current) {
        indexRef.current = index;
        onNavigate(event);
      }

      if (currentOrientation === 'both') {
        return;
      }
    }

    if (isMainOrientationKey(event.key, currentOrientation)) {
      stopEvent(event);

      // Reset the index if no item is focused. Focus can also rest on a container inside the
      // popup, such as a list that holds the `menu` role. Keys bubbling from a portaled nested
      // popup are not in this popup's DOM, so they navigate from the current index.
      const currentTarget = event.currentTarget as HTMLElement;
      const focusedElement = activeElement(currentTarget.ownerDocument);
      if (
        open() &&
        !virtual() &&
        contains(currentTarget, focusedElement) &&
        !listRef.current.some((item) => item != null && contains(item, focusedElement))
      ) {
        indexRef.current = isMainOrientationToEndKey(event.key, currentOrientation, isRtl)
          ? minIndex
          : maxIndex;
        onNavigate(event);
        // The boundary item may already be highlighted, so `activeIndex` won't change and the
        // effect that moves focus to the highlighted item won't run.
        if (currentActiveIndex === indexRef.current) {
          focusItem();
        }
        return;
      }

      const { index, wrapped } = getNextListIndex(listRef.current, currentIndex, {
        decrement: !isMainOrientationToEndKey(event.key, currentOrientation, isRtl),
        loopFocus: loopFocus(),
        allowEscape: allowEscape(),
        disabledIndices: currentDisabledIndices,
        minIndex,
        maxIndex,
      });
      if (wrapped) {
        // Give time for virtualizers to update the listRef.
        forceSyncFocusRef.current = false;
      }
      indexRef.current = index;

      onNavigate(event);
    }
  };

  const item: NonNullable<ElementProps['item']> = {
    onFocus(event: FocusEvent) {
      forceSyncFocusRef.current = true;
      syncCurrentTarget(event);
    },
    onMouseMove(event: MouseEvent) {
      if (isStationaryWebKitPointer(event)) {
        return;
      }
      forceSyncFocusRef.current = true;
      forceScrollIntoViewRef.current = false;
      if (focusItemOnHover()) {
        syncCurrentTarget(event);
      }
    },
    onPointerLeave(event: PointerEvent) {
      if (
        !latestOpenRef.current ||
        !isPointerModalityRef.current ||
        event.pointerType === 'touch'
      ) {
        return;
      }

      forceSyncFocusRef.current = true;

      if (!resetOnPointerLeaveRef.current) {
        return;
      }

      const relatedTarget = isElement(event.relatedTarget) ? event.relatedTarget : null;
      if (
        !focusItemOnHover() ||
        listRef.current.some((listItem) => contains(listItem, relatedTarget))
      ) {
        return;
      }

      cancelQueuedFocusRef.current?.();
      cancelQueuedFocusRef.current = null;

      indexRef.current = -1;
      onNavigate(event);

      if (!virtual()) {
        const floatingFocusEl = floatingFocusElementRef.current;
        const activeEl = activeElement(ownerDocument(floatingFocusEl));
        if (floatingFocusEl && contains(floatingFocusEl, activeEl)) {
          floatingFocusEl.focus({ preventScroll: true });
        }
      }
    },
  };

  const ariaActiveDescendantProp = () => {
    return (
      virtual() &&
      open() &&
      activeIndex() != null && {
        'aria-activedescendant': `${id()}-${activeIndex()}`,
      }
    );
  };

  function floatingOnKeyDown(event: KeyboardEvent) {
    // Close on Shift+Tab, and on Tab when `closeOnTab` is set.
    if (event.key === 'Tab' && (event.shiftKey || closeOnTab()) && open() && !virtual()) {
      // If the event originated from within a nested element (e.g., a Dialog opened from
      // within the menu), don't close the menu. The nested element has its own focus
      // management and should handle the Tab key.
      const target = getTarget(event) as Element | null;
      if (target && !contains(floatingFocusElementRef.current, target)) {
        return;
      }

      stopEvent(event);
      const details = createChangeEventDetails(REASONS.focusOut, event);
      store.setOpen(false, details);

      const returnElement = props.nestedReturnFocusRef?.current ?? anchorElement();
      if (!details.isCanceled && isHTMLElement(returnElement)) {
        returnElement.focus();
      }

      return;
    }

    commonOnKeyDown(event);
  }

  function floatingOnPointerMove(event: PointerEvent) {
    if (isStationaryWebKitPointer(event)) {
      return;
    }
    isPointerModalityRef.current = true;
  }

  const floating: NonNullable<ElementProps['floating']> = createLiveProps(() => ({
    ...(!typeableComboboxReference() ? ariaActiveDescendantProp() : {}),
    onKeyDown: floatingOnKeyDown,
    onPointerMove: floatingOnPointerMove,
  }));

  function openOnNavigationKeyDown(event: KeyboardEvent) {
    store.setOpen(
      true,
      createChangeEventDetails(
        REASONS.listNavigation,
        event,
        event.currentTarget as HTMLElement,
      ),
    );
  }

  function checkVirtualMouse(event: MouseEvent) {
    if (focusItemOnOpen() === 'auto' && isVirtualClick(event)) {
      focusItemOnOpenRef.current = !virtual();
    }
  }

  function checkVirtualPointer(event: PointerEvent) {
    // `pointerdown` fires first, reset the state then perform the checks.
    focusItemOnOpenRef.current = focusItemOnOpen();
    if (focusItemOnOpen() === 'auto' && isVirtualPointerEvent(event)) {
      focusItemOnOpenRef.current = true;
    }
  }

  const trigger: NonNullable<ElementProps['trigger']> = {
    onKeyDown(event: KeyboardEvent) {
      // non-reactive open state (to prevent re-creation of the handler)
      const currentOpen = store.select('open');
      isPointerModalityRef.current = false;

      const isNested = nested();
      const isVirtual = virtual();
      const isArrowKey = event.key.startsWith('Arrow');
      const isParentCrossOpenKey = isCrossOrientationOpenKey(
        event.key,
        getParentOrientation(),
        rtl(),
      );
      const isMainKey = isMainOrientationKey(
        event.key,
        currentOpen ? orientation() : triggerOrientation(),
      );
      const isNavigationKey =
        (isNested ? isParentCrossOpenKey : isMainKey) ||
        event.key === 'Enter' ||
        event.key.trim() === '';

      if (isVirtual && currentOpen && (!isNested || isTypeableElement(event.currentTarget))) {
        return commonOnKeyDown(event);
      }

      // If a floating element should not open on arrow key down, avoid
      // setting `activeIndex` while it's closed.
      if (!currentOpen && !openOnArrowKeyDown() && isArrowKey) {
        return undefined;
      }

      if (isNavigationKey) {
        const isParentMainKey = isMainOrientationKey(event.key, getParentOrientation());
        keyRef.current = isNested && isParentMainKey ? null : event.key;
      }

      if (isNested) {
        if (isParentCrossOpenKey) {
          stopEvent(event);

          if (currentOpen) {
            indexRef.current = getMinEnabledIndex();
            onNavigate(event);
            if (isVirtual) {
              floatingFocusElementRef.current?.focus();
            }
          } else {
            openOnNavigationKeyDown(event);
          }
        }

        return undefined;
      }

      if (isMainKey) {
        if (selectedIndexRef.current != null) {
          indexRef.current = selectedIndexRef.current;
        }

        stopEvent(event);

        if (!currentOpen && openOnArrowKeyDown()) {
          openOnNavigationKeyDown(event);
        } else {
          commonOnKeyDown(event);
        }

        if (currentOpen) {
          onNavigate(event);
        }
      }

      return undefined;
    },
    onFocus(event: FocusEvent) {
      if (event.target !== event.currentTarget) {
        return;
      }

      if (store.select('open') && !virtual()) {
        indexRef.current = -1;
        onNavigate(event);
      }
    },
    onPointerDown: checkVirtualPointer,
    onPointerEnter: checkVirtualPointer,
    onMouseDown: checkVirtualMouse,
    onClick: checkVirtualMouse,
  };

  const reference: NonNullable<ElementProps['reference']> = createLiveProps(() => ({
    ...ariaActiveDescendantProp(),
    ...trigger,
  }));

  return createLiveProps<ElementProps>(() =>
    enabled() ? { reference, floating, item, trigger } : {},
  );
}

/**
 * Solid-only: scrolls the scrollable ancestors from the item up to the popup's positioner, the same
 * way `scrollIntoView({ block: 'nearest', inline: 'nearest' })` would, using only element geometry.
 * It runs after upstream's `scrollIntoView` call, where it is a no-op, and covers environments
 * without `scrollIntoView` (jsdom).
 */
function scrollIntoViewWithinPopup(item: HTMLElement, boundary: HTMLElement | null) {
  if (!boundary || !contains(boundary, item)) {
    return;
  }

  let parent = item.parentElement;
  while (parent) {
    if (parent.scrollHeight > parent.clientHeight || parent.scrollWidth > parent.clientWidth) {
      const itemRect = item.getBoundingClientRect();
      const parentRect = parent.getBoundingClientRect();
      const viewTop = parentRect.top + parent.clientTop;
      const viewBottom = viewTop + parent.clientHeight;
      const viewLeft = parentRect.left + parent.clientLeft;
      const viewRight = viewLeft + parent.clientWidth;

      if (itemRect.top < viewTop) {
        parent.scrollTop -= viewTop - itemRect.top;
      } else if (itemRect.bottom > viewBottom) {
        parent.scrollTop += Math.min(itemRect.bottom - viewBottom, itemRect.top - viewTop);
      }

      if (itemRect.left < viewLeft) {
        parent.scrollLeft -= viewLeft - itemRect.left;
      } else if (itemRect.right > viewRight) {
        parent.scrollLeft += Math.min(itemRect.right - viewRight, itemRect.left - viewLeft);
      }
    }

    if (parent === boundary) {
      break;
    }
    parent = parent.parentElement;
  }
}
