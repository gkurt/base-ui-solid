// Port of packages/react/src/dialog/root/useDialogRoot.ts
//
// Solid: `DialogInteractions` runs once. The store and `isDrawer` are fixed for its lifetime (the
// Root creates them once); `parentContext` is read from the props when the effect runs. Store reads
// are accessors, and the dismiss options are getters or functions that read them when they run.
// Layout effects become two-phase effects.
import { createEffect, untrack } from 'solid-js';
import { isElement } from '@floating-ui/utils/dom';
import { useScrollLock } from '../../base-utils/useScrollLock';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { signal } from '../../base-utils/signal';
import { useDismiss } from '../../utils/popups/interactions/useDismiss';
import type { DialogStore } from '../store/DialogStore';
import { usePopupInteractionProps } from '../../utils/popups/popupStoreUtils';

export function DialogInteractions(props: {
  store: DialogStore<any>;
  parentContext: DialogStore<unknown>['context'] | undefined;
  isDrawer: boolean;
}) {
  const store = untrack(() => props.store);

  const open = store.useState('open');
  const mounted = store.useState('mounted');
  const disablePointerDismissal = store.useState('disablePointerDismissal');
  const modal = store.useState('modal');
  const popupElement = store.useState('popupElement');

  const [ownNestedOpenDialogs, setOwnNestedOpenDialogs] = signal(0);
  const [ownNestedOpenDrawers, setOwnNestedOpenDrawers] = signal(0);
  const isTopmost = () => ownNestedOpenDialogs() === 0;

  const dismiss = useDismiss(store, {
    outsidePressEvent() {
      if (store.context.internalBackdropRef.current || store.context.backdropRef.current) {
        return 'intentional';
      }
      // Ensure `aria-hidden` on outside elements is removed immediately
      // on outside press when trapping focus.
      return {
        mouse: untrack(modal) === 'trap-focus' ? 'sloppy' : 'intentional',
        touch: 'sloppy',
      };
    },
    outsidePress(event) {
      if (!store.context.outsidePressEnabledRef.current) {
        return false;
      }

      // For mouse events, only accept left button (button 0)
      // For touch events, a single touch is equivalent to left button
      if ('button' in event && event.button !== 0) {
        return false;
      }
      if ('touches' in event) {
        // Outside press can be handled on `touchend`, where the lifted point is
        // reported in `changedTouches` and `touches` contains any remaining
        // active points. Treat it as a single-finger tap only when exactly one
        // touch ended and no other fingers are still down.
        if (event.type === 'touchend') {
          if (event.changedTouches.length !== 1 || event.touches.length !== 0) {
            return false;
          }
        } else if (event.touches.length !== 1) {
          return false;
        }
      }

      const target = getTarget(event) as Element | null;
      // Solid: read like upstream's rendered values (this runs from event listeners).
      return untrack(() => {
        if (isTopmost() && !disablePointerDismissal()) {
          // Only close if the click occurred on the dialog's owning backdrop.
          // This supports multiple modal dialogs that aren't nested in the React tree:
          // https://github.com/mui/base-ui/issues/1320
          if (modal()) {
            const internalBackdrop = store.context.internalBackdropRef.current;
            const backdrop = store.context.backdropRef.current;
            return internalBackdrop || backdrop
              ? internalBackdrop === target ||
                  backdrop === target ||
                  // `target` can be the document, which contains the popup but isn't an element.
                  (contains(target, popupElement()) &&
                    !(isElement(target) && target.hasAttribute('data-base-ui-portal')))
              : true;
          }
          return true;
        }
        return false;
      });
    },
    get escapeKey() {
      return isTopmost();
    },
  });

  useScrollLock(() => open() && modal() === true, popupElement);

  // Listen for nested open/close events on this store to maintain the counts.
  // A close notification is an open notification with zeroed counts.
  store.useContextCallback('onNestedDialogOpen', () => (dialogCount, drawerCount) => {
    // A handle-backed root keeps these interactions mounted while closed. Ignore nested roots that
    // open meanwhile so their counts don't carry into the next open session.
    if (!store.select('open') && !store.select('mounted')) {
      return;
    }
    setOwnNestedOpenDialogs(dialogCount);
    setOwnNestedOpenDrawers(drawerCount);
  });

  createEffect(
    () => [open(), mounted()] as const,
    ([isOpen, isMounted]) => {
      if (!isOpen && !isMounted) {
        setOwnNestedOpenDialogs(0);
        setOwnNestedOpenDrawers(0);
      }
    },
  );

  // Notify parent of our open/close state using parent callbacks, if any
  createEffect(
    () =>
      [
        props.isDrawer,
        open(),
        ownNestedOpenDialogs(),
        ownNestedOpenDrawers(),
        props.parentContext,
      ] as const,
    ([isDrawer, isOpen, nestedOpenDialogs, nestedOpenDrawers, parentContext]) => {
      if (!isOpen) {
        return undefined;
      }

      parentContext?.onNestedDialogOpen?.(
        nestedOpenDialogs + 1,
        nestedOpenDrawers + (isDrawer ? 1 : 0),
      );
      return () => parentContext?.onNestedDialogOpen?.(0, 0);
    },
  );

  usePopupInteractionProps(store, {
    // `enabled` is not passed to `useDismiss`, so its props are always defined,
    // and `trigger` is the same object as `reference`.
    get activeTriggerProps() {
      return dismiss.reference!;
    },
    get inactiveTriggerProps() {
      return dismiss.trigger!;
    },
    // DialogPopup and DrawerPopup spread `FOCUSABLE_POPUP_PROPS` directly, so
    // this only needs to carry the dismiss handlers.
    get popupProps() {
      return dismiss.floating!;
    },
    get nestedOpenDialogCount() {
      return ownNestedOpenDialogs();
    },
    get nestedOpenDrawerCount() {
      return ownNestedOpenDrawers();
    },
  });

  return null;
}
