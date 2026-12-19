// Port of packages/react/src/tooltip/provider/TooltipProviderContext.ts
// Solid: the context keeps its real default. `useTooltipDelayGroup` takes accessors, and its layout
// effect becomes a two-phase effect whose apply phase reads the stores untracked.
import { createContext, createEffect, untrack, useContext, type Accessor } from 'solid-js';
import { Timeout } from '../../base-utils/useTimeout';
import type { TooltipHandleStore } from '../store/TooltipStore';

/**
 * The shared state of a `Tooltip.Provider`. Once a tooltip in the group opens, the others open
 * instantly until `timeout` passes after it closes.
 */
export interface TooltipDelayGroup {
  delay: number | undefined;
  closeDelay: number | undefined;
  timeout: number;
  timer: Timeout;
  /**
   * The trigger session keeping the group active, including the timeout after it closes.
   */
  current: { store: TooltipHandleStore<unknown> } | null;
}

/**
 * Tooltips outside a provider share this group, so only one of them is open at a time. They don't
 * open instantly.
 */
export const DEFAULT_DELAY_GROUP: TooltipDelayGroup = {
  delay: undefined,
  closeDelay: undefined,
  timeout: 0,
  timer: new Timeout(),
  current: null,
};

export const TooltipProviderContext = createContext<TooltipDelayGroup>(DEFAULT_DELAY_GROUP);

export function scheduleTooltipDelayGroupReset(group: TooltipDelayGroup) {
  const reset = () => {
    group.current = null;
  };

  if (group.timeout) {
    group.timer.start(group.timeout, reset);
  } else {
    group.timer.clear();
    reset();
  }
}

/**
 * Joins a trigger to its provider's delay group, or to the default group outside a provider.
 * @param store The store of the trigger's tooltip. Solid: an accessor.
 * @param open Whether the tooltip is open and was opened by this trigger. Solid: an accessor.
 */
export function useTooltipDelayGroup(
  store: Accessor<TooltipHandleStore<unknown>>,
  open: Accessor<boolean>,
) {
  const group = useContext(TooltipProviderContext);

  createEffect(
    () => [store(), open()] as const,
    ([currentStore, isOpen]) => {
      if (!isOpen) {
        return undefined;
      }

      return untrack(() => {
        // A shared tooltip can move to another trigger without closing its store.
        const session = { store: currentStore };
        const previous = group.current?.store;
        // During the timeout, the previous tooltip may already have reopened in another group.
        const reopened = group.timer.isStarted() && previous?.select('open');
        group.timer.clear();
        group.current = session;

        const instant = previous != null && previous !== currentStore;
        currentStore.set('isInstantPhase', instant);
        if (instant && !reopened) {
          previous.set('isInstantPhase', true);
          previous.closeForSibling();
        }

        return () => {
          if (group.current !== session) {
            return;
          }

          if (untrack(() => currentStore.select('open'))) {
            // The trigger unmounted or the open tooltip moved to another trigger.
            group.current = null;
          } else {
            currentStore.set('isInstantPhase', false);
            scheduleTooltipDelayGroupReset(group);
          }
        };
      });
    },
  );

  return group;
}
