// Port of packages/react/src/utils/popups/popupStoreUtils.ts
//
// Solid: hooks run once at setup. A trigger's id and store can change (a handle switches stores),
// so they are accessors, and the trigger-owned state is a getter object. Callbacks are plain
// functions that read the latest values when called. Layout effects become two-phase effects.
import { createEffect, onCleanup, untrack, type Accessor } from 'solid-js';
import type { ReactStore } from '../../base-utils/store';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { signal } from '../../base-utils/signal';
import { FOCUSABLE_ATTRIBUTE } from './constants';
import type { HTMLProps } from '../../internals/types';
import type {
  PopupStoreState,
  PopupStoreContext,
  popupStoreSelectors,
  PopupTriggerDataStore,
} from './store';
import { useSelection } from '../../base-utils/store/useStore';

// Solid: `tabindex` is the attribute name (upstream: React's `tabIndex`).
export const FOCUSABLE_POPUP_PROPS = {
  tabindex: -1,
  [FOCUSABLE_ATTRIBUTE]: '',
} satisfies HTMLProps<HTMLElement> & Record<typeof FOCUSABLE_ATTRIBUTE, string>;

/**
 * Returns the default `initialFocus` resolver for a popup. When opened by touch it focuses the
 * popup element itself to prevent the virtual keyboard from opening (required for Android
 * specifically; iOS handles this automatically). Otherwise it falls back to the default behavior.
 */
export function createDefaultInitialFocus(popupRef: { current: HTMLElement | null }) {
  return (interactionType: InteractionType) =>
    interactionType === 'touch' ? popupRef.current : true;
}

function syncTriggerCount(store: PopupTriggerDataStore<PopupStoreState<unknown>>) {
  if (store.select('open')) {
    store.set('triggerCount', store.context.triggerElements.size);
  }
}

/**
 * Returns a stable callback ref that registers/unregisters the trigger element in the store.
 *
 * Stable so a downstream ref merger that retains the callback it was first given still reaches the
 * trigger's current store. The registration is tracked as a `(store, id, element)` triple, so
 * unregistering targets the store the element was actually registered in.
 *
 * Since the callback never changes, the caller must re-run it from a layout effect keyed on
 * `[store, id]` to migrate an already-registered element. That effect is also what registers the
 * element in the first place when `id` only resolves after the first commit (React 17's `useId`
 * fallback), because the register call made while the id is still `undefined` does nothing.
 *
 * Solid: `id` and `store` are accessors, read when the callback runs. Solid never calls a ref with
 * `null`, so callers unregister with `register(null)` from their effect's cleanup.
 *
 * @param id Id of the trigger.
 * @param store The Store instance where the trigger should be registered.
 */
export function useTriggerRegistration<State extends PopupStoreState<unknown>>(
  id: Accessor<string | undefined>,
  store: Accessor<PopupTriggerDataStore<State>>,
) {
  const registrationRef: {
    current: {
      store: PopupTriggerDataStore<State>;
      id: string;
      element: Element;
    } | null;
  } = { current: null };

  return (element: Element | null) => {
    // Read like an event handler: callers include refs and effect callbacks.
    const currentId = untrack(id);
    const currentStore = untrack(store);
    const registration = registrationRef.current;

    if (registration !== null) {
      if (
        registration.element === element &&
        registration.store === currentStore &&
        registration.id === currentId
      ) {
        // Already registered where it belongs, so the caller's migration effect is free on mount.
        return;
      }

      registrationRef.current = null;
      const registeredStore = registration.store;
      if (
        registeredStore.context.triggerElements.getById(registration.id) === registration.element
      ) {
        registeredStore.context.triggerElements.delete(registration.id);
        syncTriggerCount(registeredStore);
      }
    }

    if (element !== null && currentId !== undefined) {
      registrationRef.current = { store: currentStore, id: currentId, element };
      currentStore.context.triggerElements.add(currentId, element);
      syncTriggerCount(currentStore);
    }
  };
}

/**
 * Sets up trigger data forwarding to the store.
 *
 * Solid: `triggerId` and `store` are accessors, and `stateUpdates` is an object with getters (for
 * example `{ get payload() { return props.payload; } }`). `isMountedByThisTrigger` is an accessor.
 *
 * @param triggerId Id of the trigger.
 * @param triggerElementRef Ref for the trigger DOM element.
 * @param store The Store instance managing the popup state.
 * @param stateUpdates An object with state updates to apply when the trigger is active.
 */
export function useTriggerDataForwarding<
  State extends PopupStoreState<unknown>,
  const Key extends keyof Omit<State, 'activeTriggerId' | 'activeTriggerElement'>,
>(
  triggerId: Accessor<string | undefined>,
  triggerElementRef: { current: Element | null },
  store: Accessor<PopupTriggerDataStore<State>>,
  stateUpdates: Pick<State, Key>,
) {
  const isMountedByThisTrigger = useSelection(
    () => store().select('isMountedByTrigger', triggerId()) as boolean,
  );

  const baseRegisterTrigger = useTriggerRegistration(triggerId, store);

  // Applies trigger-owned state (active-trigger ownership and payload) when the trigger registers.
  // Stable so payload/`stateUpdates` changes do not change the ref identity (which would needlessly
  // churn registration); it reads the latest closure values when invoked.
  const applyTriggerData = (element: Element) => {
    const currentStore = untrack(store);
    const currentTriggerId = untrack(triggerId);
    const open = currentStore.select('open');
    const activeTriggerId = currentStore.select('activeTriggerId');

    if (activeTriggerId === currentTriggerId) {
      const changes = {
        activeTriggerElement: element,
        ...(open ? untrack(() => ({ ...stateUpdates })) : null),
      } as Pick<Readonly<State>, Key | 'activeTriggerElement'>;
      currentStore.update(changes);
      return;
    }

    if (activeTriggerId == null && open && !currentStore.state.openedWithoutTrigger) {
      // If a popup is already open, a detached trigger can mount before any active trigger
      // has been established. Claim the first registered trigger so trigger-owned focus
      // management and ARIA relationships work. A popup opened deliberately without a trigger
      // stays unassociated so the trigger's `payload` does not replace the programmatic one.
      const changes = {
        activeTriggerId: currentTriggerId ?? null,
        activeTriggerElement: element,
        ...untrack(() => ({ ...stateUpdates })),
      } as Pick<Readonly<State>, Key | 'activeTriggerId' | 'activeTriggerElement'>;
      currentStore.update(changes);
    }
  };

  // Stable, so the merged ref on the rendered element keeps its identity for the trigger's whole
  // lifetime.
  const registerTrigger = (element: Element | null) => {
    baseRegisterTrigger(element);
    if (element) {
      applyTriggerData(element);
    }
  };

  // A stable ref does not re-fire on a store or id change, so migrate here instead: unregister from
  // the previous store, then register the element the trigger still renders into the current one.
  createEffect(
    () => [store(), triggerId()] as const,
    () => {
      registerTrigger(triggerElementRef.current);
      return () => registerTrigger(null);
    },
  );

  // Solid: the store and the updates are only read while this trigger has the popup mounted, the
  // only time they are applied.
  createEffect(
    () =>
      isMountedByThisTrigger()
        ? ([true, store(), { ...stateUpdates }] as const)
        : ([false, undefined, undefined] as const),
    ([isMounted, currentStore, updates]) => {
      if (isMounted) {
        const changes = {
          activeTriggerElement: triggerElementRef.current,
          ...updates,
        } as Pick<Readonly<State>, Key | 'activeTriggerElement'>;
        currentStore!.update(changes);
      }
    },
  );

  return { registerTrigger, isMountedByThisTrigger };
}

type PopupInteractionPropKey = 'activeTriggerProps' | 'inactiveTriggerProps' | 'popupProps';

// Solid-only: see `usePopupInteractionProps`.
const POPUP_INTERACTION_PROP_KEYS: PopupInteractionPropKey[] = [
  'activeTriggerProps',
  'inactiveTriggerProps',
  'popupProps',
];

/**
 * Solid: `statePart` is an object with getters (see `ReactStore.useSyncedValues`).
 */
export function usePopupInteractionProps<
  State extends PopupStoreState<unknown>,
  const Key extends keyof State,
>(
  // Solid: a `Pick` of the members used, so component stores with other selectors fit (PORTING.md).
  store: Pick<ReactStore<State, any, any>, 'update' | 'useSyncedValues'>,
  statePart: Pick<State, Key | PopupInteractionPropKey>,
) {
  // Solid: synced keys go on reading their accessors after this owner is disposed, so the cleanup
  // below can't overwrite the prop bags. They read `EMPTY_OBJECT` once cleaned up instead:
  // `cleared` right away, and `clearedSignal` for readers that track them.
  let cleared = false;
  const [clearedSignal, setClearedSignal] = signal(false);
  const syncedPart = {} as Pick<State, Key | PopupInteractionPropKey>;
  for (const key of Object.keys(statePart) as Array<Key | PopupInteractionPropKey>) {
    Object.defineProperty(syncedPart, key, {
      enumerable: true,
      get() {
        if (POPUP_INTERACTION_PROP_KEYS.includes(key as PopupInteractionPropKey)) {
          clearedSignal();
          if (cleared) {
            return EMPTY_OBJECT;
          }
        }
        return statePart[key];
      },
    });
  }

  store.useSyncedValues(syncedPart);

  onCleanup(() => {
    cleared = true;
    setClearedSignal(true);
    store.update({
      activeTriggerProps: EMPTY_OBJECT,
      inactiveTriggerProps: EMPTY_OBJECT,
      popupProps: EMPTY_OBJECT,
    } as Pick<State, PopupInteractionPropKey>);
  });
}
