// Port of packages/react/src/menu/filter-root/useVirtualFocusParentHandoff.ts
// Solid: `open` is an accessor; the layout effect is a two-phase `createEffect` over it and the
// active trigger.
import { createEffect, type Accessor } from 'solid-js';
import { ownerDocument } from '../../base-utils/owner';
import { activeElement, contains } from '../../base-utils/shadowDom';
import type { MenuParent, MenuRoot } from '../root/MenuRoot';
import type { MenuStore } from '../store/MenuStore';
import { REASONS } from '../../internals/reasons';
import type { MenuFilterParentHandoff } from './MenuFilterContext';

/**
 * A plain submenu whose parent is filterable. The parent keeps real focus on its input, so its
 * trigger never blurs and its return focus waits for this popup's exit animation. The submenu
 * hands focus and the parent's highlight back itself.
 */
export function useVirtualFocusParentHandoff(
  store: MenuStore<unknown>,
  parent: MenuParent,
  open: Accessor<boolean>,
  virtualFocus: boolean,
): MenuFilterParentHandoff {
  const parentStore = parent.type === 'menu' ? parent.store : null;
  const parentVirtualFocusRef = parentStore?.context.virtualFocusRef;

  const returnToParent = (trigger: Element | null, reason: MenuRoot.ChangeEventReason | null) => {
    const focusOwner = parentVirtualFocusRef?.current;
    if (virtualFocus || store.select('open') || !parentStore?.select('open') || !focusOwner) {
      return;
    }

    if (contains(store.context.popupRef.current, activeElement(ownerDocument(focusOwner)))) {
      focusOwner.focus({ preventScroll: true });
    }

    if (
      (reason === REASONS.listNavigation || reason === REASONS.escapeKey) &&
      parentStore.state.activeIndex == null
    ) {
      // The closing key is gone by this microtask, so there is no event to report it with.
      parentStore.highlightItem(trigger, REASONS.none);
    }
  };

  // Solid: the store can clear `activeTriggerElement` in the same flush that closes the popup, so
  // the trigger is remembered while open.
  let lastTrigger: Element | null = null;
  createEffect(
    () => [open(), store.select('activeTriggerElement')] as const,
    ([isOpen, activeTrigger]) => {
      if (isOpen) {
        lastTrigger = activeTrigger;
        return;
      }
      if (lastTrigger === null && activeTrigger === null) {
        return;
      }
      // A parent closing in the same commit, such as on an item press, syncs its controlled
      // `open` in its own layout effect, which runs after this one. An unmount can clear the
      // trigger by then, so read it now.
      const trigger = activeTrigger ?? lastTrigger;
      lastTrigger = null;
      const reason = store.select('lastOpenChangeReason');
      queueMicrotask(() => returnToParent(trigger, reason));
    },
  );

  // Real focus entering this submenu is when a plain parent's trigger would blur: the parent has
  // no active item until a keyboard close hands the cursor back to the trigger.
  function handleFocus() {
    if (!virtualFocus && parentVirtualFocusRef && parentStore?.state.activeIndex != null) {
      parentStore.setActiveIndex(null, REASONS.none);
    }
  }

  return { parentVirtualFocusRef, handleFocus };
}
