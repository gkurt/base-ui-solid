// Port of packages/react/src/utils/popups/popupRoot.tsx
//
// Solid: the hooks run once, at the Root's setup.
// - `props` and `options` are read lazily (pass the Root's props object and getter objects).
// - The results that upstream recomputes on every render (`open`, `mounted`, `payload`,
//   `transitionStatus`) are accessors.
// - The props only seed the store (read once, untracked); controlled props are synced through
//   accessors (`useControlledProp`), and layout effects become two-phase effects.
// - `React.useImperativeHandle` becomes an effect that assigns `actionsRef.current`.
import {
  createEffect,
  createMemo,
  createRoot,
  getObserver,
  getOwner,
  onCleanup,
  runWithOwner,
  untrack,
  type Accessor,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { ReactStore } from '../../base-utils/store';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { useId } from '../../base-utils/useId';
import { usePopupParentNodeId, usePopupTree } from './tree/PopupTree';
import { useUnmountAfterClose } from '../../internals/useUnmountAfterClose';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type {
  PopupStoreState,
  PopupStoreContext,
  PopupStoreSelectors,
  popupStoreSelectors,
  PopupTriggerDataStore,
} from './store';

/**
 * The props every popup Root shares.
 */
export interface PopupRootProps<Store extends PopupRootStore> {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: Store['context']['onOpenChange'] | undefined;
  onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  actionsRef?: { current: PopupRootActions | null } | undefined;
  triggerId?: string | null | undefined;
  defaultTriggerId?: string | null | undefined;
}

export interface PopupRootActions {
  unmount: () => void;
  close: () => void;
}

/**
 * The store state a popup Root derives from its props when it creates the store.
 */
export type PopupRootInitialState = Pick<
  PopupStoreState<unknown>,
  'open' | 'openProp' | 'activeTriggerId' | 'triggerIdProp'
>;

export interface UsePopupRootOptions {
  /**
   * Whether the popup closes when its active trigger unmounts.
   * @default false
   */
  closeOnActiveTriggerUnmount?: boolean | undefined;
  /**
   * Whether a popup that mounts already open still plays its enter transition.
   * See `useOpenStateTransitions`.
   * @default false
   */
  animateInitialOpen?: boolean | undefined;
  /**
   * Whether the popup renders as closed. Its open state in the store is left as it is.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Whether the Root creates the id of the popup's node in the popup tree. Its Positioner
   * registers the node under that id.
   * @default false
   */
  ownsTreeNode?: boolean | undefined;
}

/**
 * Solid-only: the `ReactStore` members the Root hooks use. The port's `Store` keeps its listeners in
 * a private `Set<Listener<State>>`, which makes the class type invariant in `State` under this
 * repo's TypeScript, so a component store with more state than `PopupStoreState` would not satisfy
 * `ReactStore<PopupStoreState<unknown>, ...>` itself (upstream's checker accepts it).
 */
type PopupRootStoreKeys =
  | 'state'
  | 'context'
  | 'select'
  | 'set'
  | 'update'
  | 'subscribe'
  | 'useState'
  | 'useControlledProp'
  | 'useContextCallback'
  | 'useSyncedValue'
  | 'useSyncedValues';

/**
 * The popup store members a popup Root relies on.
 */
type PopupRootStore = Pick<
  ReactStore<PopupStoreState<unknown>, PopupStoreContext<never>, PopupStoreSelectors>,
  PopupRootStoreKeys
> & {
  setOpen(
    open: boolean,
    eventDetails: BaseUIChangeEventDetails<typeof REASONS.imperativeAction | typeof REASONS.none>,
  ): void;
  applyOpenProp(openProp: boolean | undefined): void;
  resetOnUnmount(): void;
};

/**
 * Runs what every popup Root does for its popup, in the order it needs: it creates the store,
 * syncs the controlled props and callbacks, keeps the active trigger current, runs the open and
 * close transitions, and exposes the `actionsRef` actions.
 *
 * @param props The props every popup Root shares.
 * @param createStore Builds the store exactly once, from the state the props describe and the
 *   default popup id. The store belongs to the Root, not to its handle: the handle attaches to it,
 *   so swapping the handle re-attaches rather than recreating state. The props only seed it;
 *   controlled props are synced after creation.
 * @param options What differs between popup Roots. Solid: read lazily, so it can have getters.
 * @returns The store, and the open and mounted state, payload and transition status it renders.
 *   Solid: all but the store are accessors.
 */
export function usePopupRoot<Store extends PopupRootStore>(
  props: PopupRootProps<Store>,
  createStore: (initialState: PopupRootInitialState, defaultPopupId: string | undefined) => Store,
  options: UsePopupRootOptions = {},
) {
  const defaultPopupId = useId();
  return usePopupRootWithPopupId(props, createStore, defaultPopupId, options);
}

/**
 * `usePopupRoot` for a Root that supplies its own default popup id instead of a generated one.
 *
 * @param defaultPopupId The default popup id, or `undefined` to leave the popup without one.
 *   Solid: an accessor.
 */
export function usePopupRootWithPopupId<Store extends PopupRootStore>(
  props: PopupRootProps<Store>,
  createStore: (initialState: PopupRootInitialState, defaultPopupId: string | undefined) => Store,
  defaultPopupId: Accessor<string | undefined>,
  options: UsePopupRootOptions,
) {
  const disabled = () => options.disabled ?? false;

  const store = usePopupRootStore(
    (initialPopupId) =>
      // The props only seed the store.
      untrack(() =>
        createStore(
          {
            open: props.defaultOpen ?? false,
            openProp: props.open,
            activeTriggerId: props.defaultTriggerId ?? null,
            triggerIdProp: props.triggerId,
          },
          initialPopupId,
        ),
      ),
    defaultPopupId,
    untrack(() => options.ownsTreeNode),
  );

  const transitionOpen = usePopupRootOpenState(store, props, disabled);
  store.useControlledProp('triggerIdProp', () => props.triggerId);
  // Root logic reads the open state from the store, in step with the active trigger and the other
  // values it syncs there. Only the transitions read the controlled prop as soon as it changes.
  const openState = store.useState('open');
  const open = () => !disabled() && openState();
  const mounted = store.useState('mounted');
  const payload = store.useState('payload') as Accessor<Store['state']['payload']>;

  useImplicitActiveTrigger(store, {
    get closeOnActiveTriggerUnmount() {
      return options.closeOnActiveTriggerUnmount;
    },
  });
  const transitionStatus = usePopupRootTransitions(
    store,
    transitionOpen,
    props,
    // Only decides the initial state.
    untrack(() => options.animateInitialOpen ?? false),
  );

  return { store, open, mounted, payload, transitionStatus };
}

/**
 * `usePopupRoot` for a popup that has a single anchor and no triggers to track, such as a Select
 * or a Combobox: it leaves out the trigger props and the active trigger.
 *
 * @param popupRef The element whose closing animations are awaited before the popup unmounts.
 *   Defaults to the store's `popupRef`.
 */
export function useSingleAnchorPopupRoot<Store extends PopupRootStore>(
  props: Omit<PopupRootProps<Store>, 'triggerId' | 'defaultTriggerId'>,
  createStore: (initialState: PopupRootInitialState, defaultPopupId: string | undefined) => Store,
  popupRef?: { current: HTMLElement | null },
) {
  const store = usePopupRootStore(
    (initialPopupId) =>
      // The props only seed the store.
      untrack(() =>
        createStore(
          {
            open: props.defaultOpen ?? false,
            openProp: props.open,
            activeTriggerId: null,
            triggerIdProp: undefined,
          },
          initialPopupId,
        ),
      ),
    useId(),
  );

  const open = usePopupRootOpenState(store, props, () => false);
  const transitionStatus = usePopupRootTransitions(store, open, props, false, popupRef);

  return { store, open, transitionStatus };
}

/**
 * Syncs the controlled `open` prop and the open change callbacks, and returns whether the popup
 * renders as open.
 */
function usePopupRootOpenState<Store extends PopupRootStore>(
  store: Store,
  props: Pick<PopupRootProps<Store>, 'open' | 'onOpenChange' | 'onOpenChangeComplete'>,
  disabled: Accessor<boolean>,
): Accessor<boolean> {
  store.useControlledProp('openProp', () => props.open);

  store.useContextCallback('onOpenChange', () => props.onOpenChange);
  store.useContextCallback('onOpenChangeComplete', () => props.onOpenChangeComplete);

  const openState = store.useState('open');
  // The store receives a controlled `open` prop in a layout effect, a commit after the Root renders
  // with it, so the transitions read the prop itself.
  // Solid: the store reads the prop in the same flush; this still reads it directly, as upstream.
  return () => !disabled() && (props.open ?? openState());
}

/**
 * Runs the open and close transitions and exposes the `actionsRef` actions.
 */
function usePopupRootTransitions<Store extends PopupRootStore>(
  store: Store,
  open: Accessor<boolean>,
  props: Pick<PopupRootProps<Store>, 'open' | 'actionsRef'>,
  animateInitialOpen: boolean,
  popupRef?: { current: HTMLElement | null },
) {
  const { forceUnmount, transitionStatus } = useOpenStateTransitions(
    open,
    store,
    () => props.open,
    animateInitialOpen,
    popupRef,
  );

  // React.useImperativeHandle
  createEffect(
    () => props.actionsRef,
    (actionsRef) => {
      if (!actionsRef) {
        return undefined;
      }
      actionsRef.current = {
        unmount: forceUnmount,
        close: () => store.setOpen(false, createChangeEventDetails(REASONS.imperativeAction)),
      };
      return () => {
        actionsRef.current = null;
      };
    },
  );

  return transitionStatus;
}

/**
 * Renders what a popup Root renders inside its context provider, in the order it needs:
 *
 * 1. The handle attachment, so its layout effect runs before its descendants' and they can call the
 *    handle during the Root's initial commit.
 * 2. The interactions.
 * 3. `children`, called with the payload when it's a function.
 *
 * It's a plain function rather than a component, so it adds no fiber.
 *
 * Solid: `parameters` is read lazily (pass getters for values that change), and `payload` is an
 * accessor. A function child is called once, with an object whose `payload` is a getter.
 */
export function renderPopupRootChildren<Store, Payload>(parameters: {
  store: Store;
  handle: PopupRootStoreHandle<Store> | undefined;
  interactions?: JSX.Element;
  children: JSX.Element | PayloadChildRenderFunction<Payload>;
  payload: Accessor<Payload | undefined>;
}): JSX.Element {
  const payloadArgument = {
    get payload() {
      return parameters.payload();
    },
  };

  return (
    <>
      {parameters.handle && (
        <PopupHandleAttachment handle={parameters.handle} store={parameters.store} />
      )}
      {parameters.interactions}
      {(() => {
        const children = parameters.children;
        // A payload render function declares its parameter. A zero-argument function is a part's
        // own output (e.g. a lone `<Dialog.Portal>` returns its `<Show>` accessor): insert it as
        // is so it stays reactive.
        return typeof children === 'function' && children.length > 0
          ? untrack(() => (children as PayloadChildRenderFunction<Payload>)(payloadArgument))
          : children;
      })()}
    </>
  );
}

export type PayloadChildRenderFunction<Payload> = (arg: {
  payload: Payload | undefined;
}) => JSX.Element;

/**
 * The subset of a popup handle that a Root needs to bind its store to. Both the real handle classes
 * and any test double satisfy it.
 */
interface PopupRootStoreHandle<Store> {
  attachStore(store: Store): () => void;
}

/**
 * Creates and owns a popup store on behalf of a Root part. The store is created exactly once, with
 * controlled props and root state synced separately after creation. Keeps the default popup id and
 * the popup's place in the popup tree current, and returns the store.
 *
 * @param createStore Factory that builds the store. Called exactly once, receiving the default
 * popup id resolved on the first render.
 * @param defaultPopupId The default popup id, or `undefined` to leave the popup without one.
 *   Solid: an accessor.
 * @param ownsTreeNode Whether the Root creates the id of the popup's node in the popup tree.
 */
function usePopupRootStore<Store extends PopupRootStore>(
  createStore: (defaultPopupId: string | undefined) => Store,
  defaultPopupId: Accessor<string | undefined>,
  ownsTreeNode?: boolean,
): Store {
  const popupTree = usePopupTree();
  const popupParentNodeId = usePopupParentNodeId();
  const generatedNodeId = useId();
  const popupNodeId = ownsTreeNode ? generatedNodeId() : undefined;

  const store = (() => {
    const createdStore = createStore(untrack(defaultPopupId));
    // Nothing subscribes to a store that was just created, so this notifies no one, and the
    // first render already reads the popup's place in the tree.
    createdStore.update({ popupTree, popupNodeId, popupParentNodeId });
    return createdStore;
  })();

  store.useSyncedValue('defaultPopupId', defaultPopupId);
  // Solid: context values are read once, at setup, so these never change: the `update` above is
  // all upstream's `useSyncedValues` would do.

  return store;
}

/**
 * Attaches a Root's store to a handle for this component's committed lifetime. Rendered before the
 * Root's interactions and user children so its layout effect runs before descendant layout
 * effects. This lets descendants call the handle during the Root's initial commit without attaching
 * during render, which would leak suspended or abandoned stores. Store subscribers are notified by
 * `attachStore` in this ordinary layout phase, where React permits synchronous updates.
 *
 * Rendered only when a handle is present so handle-less Roots avoid mounting an extra fiber and
 * layout effect.
 */
function PopupHandleAttachment<Store>(props: {
  handle: PopupRootStoreHandle<Store>;
  store: Store;
}): JSX.Element {
  createEffect(
    () => [props.handle, props.store] as const,
    ([handle, store]) => {
      return handle.attachStore(store);
    },
  );

  return null;
}

/**
 * Keeps trigger registration state synchronized while the popup is open.
 *
 * When a popup opens without an explicit trigger id and exactly one trigger is registered, that
 * trigger is claimed as the active trigger, unless the open request deliberately carried no trigger
 * (`openedWithoutTrigger`). When the active trigger id is still registered but its
 * element changed, the active element is refreshed. When the active trigger id is missing from the
 * registry but the same element is still registered under a different id (e.g. the rendered trigger
 * carries its own DOM `id` that differs from Base UI's internal trigger id), the active id is
 * reassociated to the registered id instead of being treated as lost. When the active trigger
 * unregisters, the default path preserves existing ownership so non-closing popup families do not
 * silently claim a different trigger while staying open.
 *
 * If `closeOnActiveTriggerUnmount` is enabled, unregistering a previously resolved active trigger
 * requests a close after a microtask so a same-tick replacement trigger with the same id can
 * register first. An active trigger id that has not matched a registered trigger yet is treated as
 * pending and does not request a close.
 *
 * This should be called on the Root part.
 *
 * Solid: `options` is read lazily, so it can have getters.
 *
 * @param store The Store instance managing the popup state.
 * @param options Options for active trigger unmount behavior.
 */
export function useImplicitActiveTrigger<State extends PopupStoreState<unknown>>(
  store: PopupTriggerDataStore<State> & {
    setOpen(open: boolean, eventDetails: BaseUIChangeEventDetails<typeof REASONS.none>): void;
  },
  options: {
    closeOnActiveTriggerUnmount?: boolean | undefined;
  } = {},
) {
  const open = store.useState('open');
  // Solid-only: until the popup first opens, the reconciliation below would only reset values that
  // are still at their initial state, so it's created when `open` first turns `true`, under an
  // owner made now. A popup created open has it from the start.
  if (untrack(open)) {
    createImplicitActiveTriggerSync(store, options, open);
    return;
  }
  const scope = createRoot(() => getOwner());
  let created = false;
  createEffect(
    () => {
      if (!created && open()) {
        created = true;
        untrack(() =>
          runWithOwner(scope, () => createImplicitActiveTriggerSync(store, options, open)),
        );
      }
      return created;
    },
    () => {},
  );
}

function createImplicitActiveTriggerSync<State extends PopupStoreState<unknown>>(
  store: PopupTriggerDataStore<State> & {
    setOpen(open: boolean, eventDetails: BaseUIChangeEventDetails<typeof REASONS.none>): void;
  },
  options: {
    closeOnActiveTriggerUnmount?: boolean | undefined;
  },
  open: Accessor<boolean>,
) {
  // Distinguishes a trigger that unmounted from a new active trigger that has not hydrated yet.
  const resolvedActiveTriggerIdRef: { current: string | null } = { current: null };
  const storeTriggerCount = store.useState('triggerCount');
  // Solid: the effect below writes `triggerCount` itself (reset while closed, reconciled on open).
  // React re-renders once more for that write; Solid would re-run the effect because of its own
  // write (EFFECT_WRITES_OWN_SOURCE). The gate drops a change only when it is the value the effect
  // just wrote, so writes from trigger registration still re-run it.
  let selfWrittenTriggerCount: number | undefined;
  const writeTriggerCount = (value: number) => {
    if (store.state.triggerCount !== value) {
      selfWrittenTriggerCount = value;
    }
  };
  let lastTriggerCount = untrack(storeTriggerCount);
  let externalTriggerCountChanges = 0;
  const reactiveTriggerCount = createMemo(() => {
    const count = storeTriggerCount();
    if (count !== lastTriggerCount) {
      lastTriggerCount = count;
      if (count === selfWrittenTriggerCount) {
        selfWrittenTriggerCount = undefined;
      } else {
        externalTriggerCountChanges += 1;
      }
    }
    return externalTriggerCountChanges;
  });
  // Subscribe to the active trigger id so the reconciliation below reruns when ownership moves to
  // another trigger while the popup stays open (e.g. a focus/hover handoff between triggers).
  const activeTriggerId = store.useState('activeTriggerId');
  // Subscribe to the active trigger element so the reconciliation reruns when a pending active
  // trigger registers in a commit where the trigger count nets out unchanged (registration
  // forwards the element to the store when the registering trigger matches the active id).
  // Without this, the id would never be marked resolved and a later genuine unmount would be
  // misclassified as pending, disabling `closeOnActiveTriggerUnmount`.
  const reactiveActiveTriggerElement = store.useState('activeTriggerElement');

  createEffect(
    () =>
      [
        open(),
        reactiveTriggerCount(),
        activeTriggerId(),
        reactiveActiveTriggerElement(),
        options.closeOnActiveTriggerUnmount ?? false,
      ] as const,
    ([isOpen, , , , closeOnActiveTriggerUnmount]) => {
      if (!isOpen) {
        resolvedActiveTriggerIdRef.current = null;
        writeTriggerCount(0);
        store.set('triggerCount', 0);
        // The flag is cleared only here, once the popup is effectively closed: a controlled root may
        // decline a close request and stay open, and a controlled close never reaches
        // `createPopupOpenState` at all.
        store.set('openedWithoutTrigger', false);
        return;
      }

      const triggerCount = store.context.triggerElements.size;
      // The store ignores an update that changes nothing.
      const stateUpdates = { triggerCount } as Pick<
        State,
        'triggerCount' | 'activeTriggerId' | 'activeTriggerElement'
      >;

      const currentActiveTriggerId = store.select('activeTriggerId');
      let lostActiveTriggerId: string | null = null;

      if (currentActiveTriggerId) {
        const activeTriggerElement =
          store.context.triggerElements.getById(currentActiveTriggerId);
        if (!activeTriggerElement) {
          for (const [triggerId, triggerElement] of store.context.triggerElements.entries()) {
            if (triggerElement === store.state.activeTriggerElement) {
              stateUpdates.activeTriggerId = triggerId;
              stateUpdates.activeTriggerElement = triggerElement;
              resolvedActiveTriggerIdRef.current = triggerId;
              break;
            }
          }

          if (stateUpdates.activeTriggerId === undefined) {
            if (resolvedActiveTriggerIdRef.current === currentActiveTriggerId) {
              lostActiveTriggerId = currentActiveTriggerId;
            } else {
              resolvedActiveTriggerIdRef.current = null;
            }
          }
        } else {
          resolvedActiveTriggerIdRef.current = currentActiveTriggerId;
          if (activeTriggerElement !== store.state.activeTriggerElement) {
            stateUpdates.activeTriggerElement = activeTriggerElement;
          }
        }
      } else {
        resolvedActiveTriggerIdRef.current = null;
      }

      if (
        !lostActiveTriggerId &&
        !currentActiveTriggerId &&
        !store.state.openedWithoutTrigger &&
        triggerCount === 1
      ) {
        const iteratorResult = store.context.triggerElements.entries().next();
        if (!iteratorResult.done) {
          const [implicitTriggerId, implicitTriggerElement] = iteratorResult.value;
          stateUpdates.activeTriggerId = implicitTriggerId;
          stateUpdates.activeTriggerElement = implicitTriggerElement;
          resolvedActiveTriggerIdRef.current = implicitTriggerId;
        }
      }

      writeTriggerCount(triggerCount);
      store.update(stateUpdates);

      if (lostActiveTriggerId) {
        if (closeOnActiveTriggerUnmount) {
          // Defer so a same-tick replacement trigger with the same id can register first.
          queueMicrotask(() => {
            if (
              store.select('open') &&
              store.select('activeTriggerId') === lostActiveTriggerId &&
              !store.context.triggerElements.getById(lostActiveTriggerId)
            ) {
              const eventDetails = createChangeEventDetails(REASONS.none);
              store.setOpen(false, eventDetails);
              // If closing is canceled, keep the previous active trigger ownership for the
              // still-open popup instead of claiming another trigger implicitly.
              if (!eventDetails.isCanceled) {
                store.update({
                  activeTriggerId: null,
                  activeTriggerElement: null,
                } as Pick<State, 'activeTriggerId' | 'activeTriggerElement'>);
              }
            }
          });
        }
      }
    },
  );
}

/**
 * Manages the mounted state of the popup.
 * Sets up the transition status listeners and handles unmounting when needed.
 * Updates the `mounted`, `transitionStatus`, and `preventUnmountingOnClose` states in the store.
 *
 * Solid: `open` and `openProp` are accessors; the returned `transitionStatus` is an accessor.
 *
 * @param open Whether the popup is open.
 * @param store The Store instance managing the popup state. It resets its open session through
 *   `resetOnUnmount` once the popup unmounts.
 * @param openProp The Root's `open` prop. Pass the prop itself, not the store's `openProp`: the
 *   store only receives it in a layout effect, which is a commit too late for the reset below.
 * @param animateInitialOpen Whether a popup that mounts already open should still play its enter
 *   transition. Defaults to `false`, so content that was open on the first render (a `defaultOpen`
 *   popup on page load, SSR'd markup) appears without animating. Opt in for popups whose subtree
 *   only mounts in response to something the user did, such as a submenu inside a menu popup.
 * @param popupRef The element whose closing animations are awaited before unmounting.
 *
 * @returns The transition status, and a function to forcibly unmount the popup. That function is a
 *   no-op once the popup is already unmounted, so calling it after the automatic unmount doesn't
 *   repeat the completion callback.
 */
function useOpenStateTransitions<State extends PopupStoreState<unknown>>(
  open: Accessor<boolean>,
  store: Pick<
    ReactStore<State, PopupStoreContext<never>, typeof popupStoreSelectors>,
    PopupRootStoreKeys
  > & {
    applyOpenProp(openProp: boolean | undefined): void;
    resetOnUnmount(): void;
  },
  openProp: Accessor<boolean | undefined>,
  animateInitialOpen?: boolean,
  popupRef: { current: HTMLElement | null } = store.context.popupRef,
) {
  // In controlled mode, `state.open` holds the last open-change request instead of the open state,
  // and a change through the prop doesn't reset it. Reconcile the two in the commit that receives
  // the prop, so `true` on unmount means a request made since the prop last closed the popup. Parts
  // read `open` through the store, where the prop is synced in a layout effect, so none of them
  // sees the new open state before this runs.
  // Solid-only: the prop value last applied, so `onUnmount` below applies a prop only when this
  // effect hasn't yet (see there).
  let appliedOpenProp: { value: boolean | undefined } | undefined;
  createEffect(openProp, (value) => {
    appliedOpenProp = { value };
    store.applyOpenProp(value);
  });

  const preventUnmountingOnClose = store.useState('preventUnmountingOnClose');

  const createTransitions = (animate: boolean | undefined) =>
    useUnmountAfterClose({
      get open() {
        return open();
      },
      ref: popupRef,
      // The popup part writes its element to the store as it attaches.
      subscribeToAttach: store.subscribe,
      get preventUnmountOnClose() {
        return preventUnmountingOnClose();
      },
      setPreventUnmountOnClose: (preventUnmountOnClose) =>
        store.set('preventUnmountingOnClose', preventUnmountOnClose),
      animateInitialOpen: animate,
      onUnmount() {
        // Solid: effects run in creation order, so an effect created before this one (such as
        // a parent's reacting to the same `open` change) can unmount the popup before the effect
        // above applies the prop. React runs the Root's layout effect first. Only a prop that
        // effect hasn't applied yet is applied here: re-applying an already applied `false` would
        // drop a request made since (a trigger press during the exit), which `resetOnUnmount`
        // must keep.
        const currentOpenProp = untrack(openProp);
        if (appliedOpenProp === undefined || appliedOpenProp.value !== currentOpenProp) {
          appliedOpenProp = { value: currentOpenProp };
          store.applyOpenProp(currentOpenProp);
        }
        store.resetOnUnmount();
        store.context.onOpenChangeComplete?.(false);
      },
    });

  // Solid-only: a popup that has never opened has nothing to transition or unmount, so the hooks
  // above are created the first time `mounted` or `transitionStatus` is read while open, under an
  // owner made now (created later on the Root's own owner, they would attach to an ancestor of
  // the code reading them). Until then the popup reads as unmounted and idle, which is what they
  // report while closed. A popup created open has them from the start.
  let transitions: ReturnType<typeof useUnmountAfterClose> | undefined;
  let scope: ReturnType<typeof getOwner> = null;
  if (untrack(open)) {
    transitions = createTransitions(animateInitialOpen);
  } else {
    scope = createRoot(() => getOwner());
  }
  // `null` while they're not created yet and the popup is open, but the read is untracked (a
  // handler, a store write from a ref callback, where Solid forbids creating effects). Such a read
  // gets what the hooks would report as they're created by an open transition.
  const getTransitions = () => {
    if (transitions === undefined) {
      if (!open()) {
        return undefined;
      }
      if (getObserver() == null) {
        return null;
      }
      // Created by an open transition, so it plays its enter transition.
      transitions = untrack(() => runWithOwner(scope, () => createTransitions(true)));
    }
    return transitions;
  };
  const mounted = () => {
    const current = getTransitions();
    return current === null ? true : (current?.mounted() ?? false);
  };
  const transitionStatus = (): TransitionStatus => {
    const current = getTransitions();
    return current === null ? 'starting' : current?.transitionStatus();
  };
  const forceUnmount = () => {
    transitions?.forceUnmount();
  };

  // Seed the Root-owned store before parts subscribe, matching the hook's initial mounted state.
  // Otherwise, an initially open Root looks like a reopen until the layout effect syncs the store.
  store.set('mounted', untrack(mounted));

  store.useSyncedValues({
    get mounted() {
      return mounted();
    },
    get transitionStatus() {
      return transitionStatus();
    },
  } as Pick<State, 'mounted' | 'transitionStatus'>);

  return { forceUnmount, transitionStatus };
}

/**
 * Solid: `open` is an accessor.
 */
export function usePopupRootSync<
  State extends PopupStoreState<unknown> & {
    openMethod: InteractionType | null;
  },
>(
  store: Pick<
    ReactStore<State, PopupStoreContext<never>, typeof popupStoreSelectors>,
    PopupRootStoreKeys
  >,
  open: Accessor<boolean>,
) {
  createEffect(open, (isOpen) => {
    if (!isOpen) {
      store.set('openMethod', null as State['openMethod']);
    }
  });

  onCleanup(() => {
    store.set('openMethod', null as State['openMethod']);
  });
}
