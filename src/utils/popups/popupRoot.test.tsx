// Port of packages/react/src/utils/popups/popupRoot.test.tsx (rewritten for Solid), plus tests of
// the Solid-specific parts of `usePopupRoot` (synced keys replayed through `BasePopupStore`).
// Solid: `rerender` becomes signals that add or remove the test components, `act` becomes `flush`.
import { describe, expect, it, vi } from 'vitest';
import { createEffect, flush as solidFlush, For, Show } from 'solid-js';
import { render, flush, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { useImplicitActiveTrigger, usePopupRoot, usePopupRootSync } from './popupRoot';
import type { PopupRootActions } from './popupRoot';
import {
  BasePopupStore,
  createInitialPopupStoreState,
  createPopupOpenState,
  createPopupStoreContext,
  popupStoreSelectors,
} from './store';
import type { PopupOpenChangeEventDetails, PopupStoreContext, PopupStoreState } from './store';
import { createTestPopupStore, TestForwardedTrigger, TestTrigger } from '../../../test/popupStoreTestUtils';
import type { TestPopupStore } from '../../../test/popupStoreTestUtils';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

function ImplicitActiveTriggerTest(props: { store: TestPopupStore }) {
  useImplicitActiveTrigger(props.store);
  return null;
}

function CloseOnActiveTriggerUnmountTest(props: { store: TestPopupStore }) {
  useImplicitActiveTrigger(props.store, { closeOnActiveTriggerUnmount: true });
  return null;
}

function HideOnLayout(props: { setVisible: (visible: boolean) => void }) {
  createEffect(
    () => props.setVisible,
    (setVisible) => {
      setVisible(false);
    },
  );
  return null;
}

function ImplicitTriggerUnmountTest(props: { store: TestPopupStore; element: HTMLElement }) {
  const [triggerVisible, setTriggerVisible] = signal(true);

  // Solid: effects run in creation order, while React runs a child's layout effects before its
  // parent's. The hook renders after the trigger so it runs in the claim commit after it, as
  // upstream's parent hook does.
  return (
    <>
      <Show when={triggerVisible()}>
        <TestTrigger id="trigger" store={props.store} element={props.element} />
        <HideOnLayout setVisible={setTriggerVisible} />
      </Show>
      <CloseOnActiveTriggerUnmountTest store={props.store} />
    </>
  );
}

interface TriggerSpec {
  key: string;
  id: string;
  element: HTMLElement;
}

/**
 * Renders a keyed list of triggers (`TestTrigger` or `TestForwardedTrigger`) and then `root`.
 */
function renderTriggers(
  initial: TriggerSpec[],
  store: TestPopupStore,
  Root: (props: { store: TestPopupStore }) => null,
  forwarded = false,
) {
  const [triggers, setTriggers] = signal(initial);
  const [rootVisible] = signal(true);
  const Trigger = forwarded ? TestForwardedTrigger : TestTrigger;
  const result = render(() => (
    <>
      <For each={triggers()} keyed={(trigger: TriggerSpec) => trigger.key}>
        {(trigger) => <Trigger id={trigger().id} store={store} element={trigger().element} />}
      </For>
      <Show when={rootVisible()}>
        <Root store={store} />
      </Show>
    </>
  ));
  return {
    ...result,
    setTriggers(next: TriggerSpec[]) {
      setTriggers(next);
      flush();
    },
  };
}

describe('useImplicitActiveTrigger', () => {
  it('claims the only registered trigger when a closed popup opens', () => {
    const store = createTestPopupStore();
    const element = document.createElement('button');

    render(() => (
      <>
        <ImplicitActiveTriggerTest store={store} />
        <TestTrigger id="trigger" store={store} element={element} />
      </>
    ));

    expect(store.context.triggerElements.getById('trigger')).toBe(element);
    expect(store.state.triggerCount).toBe(0);
    expect(store.state.activeTriggerId).toBe(null);

    store.set('open', true);
    flush();

    expect(store.state.triggerCount).toBe(1);
    expect(store.state.activeTriggerId).toBe('trigger');
    expect(store.state.activeTriggerElement).toBe(element);
  });

  it('does not claim the only registered trigger when the popup opened without a trigger', () => {
    const store = createTestPopupStore();
    const element = document.createElement('button');

    render(() => (
      <>
        <ImplicitActiveTriggerTest store={store} />
        <TestTrigger id="trigger" store={store} element={element} />
      </>
    ));

    store.update(createPopupOpenState(store.state, true, undefined, false));
    flush();

    expect(store.state.triggerCount).toBe(1);
    expect(store.state.openedWithoutTrigger).toBe(true);
    expect(store.state.activeTriggerId).toBe(null);
    expect(store.state.activeTriggerElement).toBe(null);
  });

  it('claims the only registered trigger again after a trigger-less open is closed by a controlled prop', () => {
    const store = createTestPopupStore();
    const element = document.createElement('button');

    render(() => (
      <>
        <ImplicitActiveTriggerTest store={store} />
        <TestTrigger id="trigger" store={store} element={element} />
      </>
    ));

    store.update(createPopupOpenState(store.state, true, undefined, false));
    flush();
    expect(store.state.activeTriggerId).toBe(null);

    // A controlled close bypasses `createPopupOpenState`, so the root clears the flag itself.
    store.set('open', false);
    flush();
    expect(store.state.openedWithoutTrigger).toBe(false);

    store.set('open', true);
    flush();
    expect(store.state.activeTriggerId).toBe('trigger');
    expect(store.state.activeTriggerElement).toBe(element);
  });

  it('does not let a trigger registering into an open trigger-less popup claim it', () => {
    const store = createTestPopupStore();
    const element = document.createElement('button');
    store.set('payload', 'programmatic');
    store.update(createPopupOpenState(store.state, true, undefined, false));

    render(() => (
      <TestForwardedTrigger id="trigger" store={store} element={element} payload="from trigger" />
    ));

    expect(store.context.triggerElements.getById('trigger')).toBe(element);
    expect(store.state.activeTriggerId).toBe(null);
    expect(store.state.activeTriggerElement).toBe(null);
    expect(store.state.payload).toBe('programmatic');
  });

  it('lets a trigger registering into a popup opened by a controlled prop claim it', () => {
    const store = createTestPopupStore();
    const element = document.createElement('button');
    store.set('open', true);

    render(() => (
      <TestForwardedTrigger id="trigger" store={store} element={element} payload="from trigger" />
    ));

    expect(store.state.activeTriggerId).toBe('trigger');
    expect(store.state.activeTriggerElement).toBe(element);
    expect(store.state.payload).toBe('from trigger');
  });

  it('closes when an implicitly claimed trigger unmounts during the claim commit', async () => {
    const store = createTestPopupStore();
    const element = document.createElement('button');
    store.set('open', true);

    render(() => <ImplicitTriggerUnmountTest store={store} element={element} />);

    await waitFor(() => {
      expect(store.setOpen).toHaveBeenCalledTimes(1);
    });

    expect(store.context.triggerElements.getById('trigger')).toBeUndefined();
    expect(store.state.activeTriggerId).toBe(null);
    expect(store.state.activeTriggerElement).toBe(null);
    expect(store.setOpen).toHaveBeenCalledWith(false, expect.objectContaining({ reason: 'none' }));
    expect(store.state.open).toBe(false);
  });

  it('closes when the active trigger unregisters while open', async () => {
    const store = createTestPopupStore();
    const first = document.createElement('button');
    const second = document.createElement('button');

    store.update({
      open: true,
      activeTriggerId: 'first',
      activeTriggerElement: first,
    });

    const { setTriggers } = renderTriggers(
      [
        { key: 'first', id: 'first', element: first },
        { key: 'second', id: 'second', element: second },
      ],
      store,
      CloseOnActiveTriggerUnmountTest,
    );

    expect(store.state.triggerCount).toBe(2);
    expect(store.state.activeTriggerId).toBe('first');
    expect(store.state.activeTriggerElement).toBe(first);

    setTriggers([{ key: 'second', id: 'second', element: second }]);

    await waitFor(() => {
      expect(store.setOpen).toHaveBeenCalledTimes(1);
    });
    flush();

    expect(store.state.triggerCount).toBe(0);
    expect(store.state.activeTriggerId).toBe(null);
    expect(store.state.activeTriggerElement).toBe(null);
    expect(store.setOpen).toHaveBeenCalledWith(false, expect.objectContaining({ reason: 'none' }));
    expect(store.state.open).toBe(false);
  });

  it.each([
    ['a different unresolved id', 'second'],
    ['no active trigger', null],
  ] as const)(
    'keeps the popup open when ownership returns to a pending trigger after %s',
    async (_description, pendingTriggerId) => {
      const store = createTestPopupStore();
      const first = document.createElement('button');
      const replacement = document.createElement('button');

      store.update({
        open: true,
        activeTriggerId: 'first',
        activeTriggerElement: first,
      });

      const [registeredTrigger, setRegisteredTrigger] = signal<HTMLElement | null>(first);
      render(() => (
        <>
          <Show when={registeredTrigger()} keyed>
            {(element) => <TestTrigger id="first" store={store} element={element} />}
          </Show>
          <CloseOnActiveTriggerUnmountTest store={store} />
        </>
      ));

      store.context.triggerElements.delete('first');
      store.update({
        activeTriggerId: pendingTriggerId,
        activeTriggerElement: null,
        triggerCount: 0,
      });
      flush();

      setRegisteredTrigger(null);
      flush();

      store.update({
        activeTriggerId: 'first',
        activeTriggerElement: null,
      });
      flush();

      await flushMicrotasks();

      expect(store.state.open).toBe(true);
      expect(store.setOpen).not.toHaveBeenCalled();

      setRegisteredTrigger(replacement);
      flush();

      expect(store.context.triggerElements.getById('first')).toBe(replacement);
      expect(store.state.open).toBe(true);
      expect(store.setOpen).not.toHaveBeenCalled();
    },
  );

  it('closes when the active trigger unmounts after registering in a count-neutral commit', async () => {
    const store = createTestPopupStore();
    const first = document.createElement('button');
    const second = document.createElement('button');

    store.update({
      open: true,
      // The `activeTriggerElement` selector resolves to null while unmounted, so reflect the
      // real open-popup state for the element subscription to observe registration.
      mounted: true,
      activeTriggerId: 'first',
      activeTriggerElement: first,
    });

    const { setTriggers } = renderTriggers(
      [{ key: 'first', id: 'first', element: first }],
      store,
      CloseOnActiveTriggerUnmountTest,
      true,
    );

    // Ownership moves to a trigger that has not registered yet: the popup stays open (pending).
    store.update({ activeTriggerId: 'second', activeTriggerElement: null });
    flush();

    await flushMicrotasks();

    expect(store.state.open).toBe(true);
    expect(store.setOpen).not.toHaveBeenCalled();

    // Swap "first" out and "second" in within one commit, so the trigger count nets out
    // unchanged and only the forwarded active trigger element reruns the reconciliation.
    setTriggers([{ key: 'second', id: 'second', element: second }]);

    await flushMicrotasks();

    expect(store.context.triggerElements.getById('second')).toBe(second);
    expect(store.state.activeTriggerElement).toBe(second);
    expect(store.state.open).toBe(true);
    expect(store.setOpen).not.toHaveBeenCalled();

    // The now-registered active trigger genuinely unmounts: the popup must close.
    setTriggers([]);

    await waitFor(() => {
      expect(store.setOpen).toHaveBeenCalledTimes(1);
    });
    flush();

    expect(store.setOpen).toHaveBeenCalledWith(false, expect.objectContaining({ reason: 'none' }));
    expect(store.state.open).toBe(false);
    expect(store.state.activeTriggerId).toBe(null);
    expect(store.state.activeTriggerElement).toBe(null);
  });

  it('keeps the popup open when the active trigger is replaced with the same id', async () => {
    const store = createTestPopupStore();
    const first = document.createElement('button');
    const replacement = document.createElement('button');
    const second = document.createElement('button');

    store.update({
      open: true,
      activeTriggerId: 'first',
      activeTriggerElement: first,
    });

    const { setTriggers } = renderTriggers(
      [
        { key: 'first', id: 'first', element: first },
        { key: 'second', id: 'second', element: second },
      ],
      store,
      CloseOnActiveTriggerUnmountTest,
      true,
    );

    expect(store.state.triggerCount).toBe(2);
    expect(store.state.activeTriggerId).toBe('first');
    expect(store.state.activeTriggerElement).toBe(first);

    setTriggers([
      { key: 'replacement', id: 'first', element: replacement },
      { key: 'second', id: 'second', element: second },
    ]);

    await flushMicrotasks();

    expect(store.context.triggerElements.getById('first')).toBe(replacement);
    expect(store.context.triggerElements.getById('second')).toBe(second);
    expect(store.state.triggerCount).toBe(2);
    expect(store.state.activeTriggerId).toBe('first');
    expect(store.state.activeTriggerElement).toBe(replacement);
    expect(store.state.open).toBe(true);
    expect(store.setOpen).not.toHaveBeenCalled();
  });

  it('keeps the popup open when the active trigger element is registered with another id', async () => {
    const store = createTestPopupStore();
    const element = document.createElement('button');
    element.id = 'dom-id';

    store.update({
      open: true,
      activeTriggerId: 'dom-id',
      activeTriggerElement: element,
    });

    render(() => (
      <>
        <TestTrigger id="registered-id" store={store} element={element} />
        <CloseOnActiveTriggerUnmountTest store={store} />
      </>
    ));

    await flushMicrotasks();

    expect(store.state.triggerCount).toBe(1);
    expect(store.state.activeTriggerId).toBe('registered-id');
    expect(store.state.activeTriggerElement).toBe(element);
    expect(store.state.open).toBe(true);
    expect(store.setOpen).not.toHaveBeenCalled();
  });

  it('reassociates the active trigger when ownership moves to another rendered-id trigger while open', async () => {
    const store = createTestPopupStore();
    const first = document.createElement('button');
    const second = document.createElement('button');
    second.id = 'dom-id-2';

    store.update({
      open: true,
      activeTriggerId: 'registered-1',
      activeTriggerElement: first,
    });

    render(() => (
      <>
        <TestTrigger id="registered-1" store={store} element={first} />
        <TestTrigger id="registered-2" store={store} element={second} />
        <CloseOnActiveTriggerUnmountTest store={store} />
      </>
    ));

    await flushMicrotasks();

    expect(store.state.activeTriggerId).toBe('registered-1');

    // A handoff to the second trigger updates the active id from its DOM id (as
    // `getPopupOpenState` does), without changing `open` or `triggerCount`.
    store.update({ activeTriggerId: 'dom-id-2', activeTriggerElement: second });
    flush();

    await flushMicrotasks();

    expect(store.state.activeTriggerId).toBe('registered-2');
    expect(store.state.activeTriggerElement).toBe(second);
    expect(store.state.open).toBe(true);
    expect(store.setOpen).not.toHaveBeenCalled();
  });

  it('preserves active trigger ownership without closing by default', async () => {
    const store = createTestPopupStore();
    const first = document.createElement('button');
    const second = document.createElement('button');

    store.update({
      open: true,
      activeTriggerId: 'first',
      activeTriggerElement: first,
    });

    const { setTriggers } = renderTriggers(
      [
        { key: 'first', id: 'first', element: first },
        { key: 'second', id: 'second', element: second },
      ],
      store,
      ImplicitActiveTriggerTest,
    );

    expect(store.state.triggerCount).toBe(2);
    expect(store.state.activeTriggerId).toBe('first');
    expect(store.state.activeTriggerElement).toBe(first);

    setTriggers([{ key: 'second', id: 'second', element: second }]);

    // The close is queued in a microtask, so flush before asserting it never happened.
    await flushMicrotasks();

    expect(store.setOpen).not.toHaveBeenCalled();
    expect(store.state.open).toBe(true);
    expect(store.context.triggerElements.getById('first')).toBeUndefined();
    expect(store.context.triggerElements.getById('second')).toBe(second);
    expect(store.state.triggerCount).toBe(1);
    expect(store.state.activeTriggerId).toBe('first');
    expect(store.state.activeTriggerElement).toBe(first);
  });

  it('resets triggerCount when the popup closes', () => {
    const store = createTestPopupStore();
    const element = document.createElement('button');

    store.set('open', true);

    render(() => (
      <>
        <ImplicitActiveTriggerTest store={store} />
        <TestTrigger id="trigger" store={store} element={element} />
      </>
    ));

    expect(store.state.triggerCount).toBe(1);

    store.set('open', false);
    flush();

    expect(store.state.triggerCount).toBe(0);
  });
});

type RootTestState = PopupStoreState<unknown> & { openMethod: InteractionType | null };

class RootTestStore extends BasePopupStore<
  RootTestState,
  PopupStoreContext<PopupOpenChangeEventDetails>,
  typeof popupStoreSelectors,
  PopupOpenChangeEventDetails
> {
  constructor(initialState: Partial<RootTestState>, defaultPopupId: string | undefined) {
    super(
      { ...createInitialPopupStoreState(defaultPopupId), openMethod: null, ...initialState },
      createPopupStoreContext(),
      popupStoreSelectors,
    );
  }
}

describe('usePopupRoot', () => {
  function renderRoot(
    props: {
      open?: () => boolean | undefined;
      defaultOpen?: boolean;
      onOpenChange?: (open: boolean, details: PopupOpenChangeEventDetails) => void;
      onOpenChangeComplete?: (open: boolean) => void;
      actionsRef?: { current: PopupRootActions | null };
    } = {},
  ) {
    let root!: ReturnType<typeof usePopupRoot<RootTestStore>>;
    function Root() {
      root = usePopupRoot<RootTestStore>(
        {
          get open() {
            return props.open?.();
          },
          defaultOpen: props.defaultOpen,
          onOpenChange: props.onOpenChange,
          onOpenChangeComplete: props.onOpenChangeComplete,
          actionsRef: props.actionsRef,
        },
        (initialState, defaultPopupId) => new RootTestStore(initialState, defaultPopupId),
      );
      usePopupRootSync(root.store, root.open);
      return null;
    }
    const result = render(() => <Root />);
    // The close waits for the popup element's animations, so give the popup an element.
    root.store.context.popupRef.current = document.createElement('div');
    return { ...result, root };
  }

  it('creates the store from the props and a generated default popup id', () => {
    const { root } = renderRoot({ defaultOpen: true });

    expect(root.store.state.open).toBe(true);
    expect(root.store.state.mounted).toBe(true);
    expect(root.store.select('popupId')).toEqual(expect.any(String));
    expect(root.open()).toBe(true);
    expect(root.mounted()).toBe(true);
  });

  it('opens and closes through setOpen, syncing mounted and calling onOpenChangeComplete', () => {
    const onOpenChange = vi.fn();
    const onOpenChangeComplete = vi.fn();
    const { root } = renderRoot({ onOpenChange, onOpenChangeComplete });

    root.store.setOpen(true, createChangeEventDetails(REASONS.triggerPress));
    flush();

    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: 'trigger-press' }));
    expect(root.open()).toBe(true);
    expect(root.store.state.mounted).toBe(true);

    root.store.setOpen(false, createChangeEventDetails(REASONS.escapeKey));
    flush();

    expect(root.open()).toBe(false);
    // No popup element, so the close completes without waiting for animations.
    expect(root.store.state.mounted).toBe(false);
    expect(onOpenChangeComplete).toHaveBeenCalledWith(false);
  });

  it('follows the controlled open prop and starts a new open session when the prop opens', () => {
    const [open, setOpen] = signal<boolean | undefined>(false);
    const { root } = renderRoot({ open });

    expect(root.store.select('open')).toBe(false);

    setOpen(true);
    flush();

    expect(root.store.state.openProp).toBe(true);
    expect(root.store.select('open')).toBe(true);
    expect(root.store.state.mounted).toBe(true);

    // A close whose late `preventUnmountOnClose()` came before the prop reopened the popup is
    // ignored, which needs the open session the prop started.
    let closeDetails: PopupOpenChangeEventDetails | undefined;
    root.store.context.onOpenChange = (nextOpen, details) => {
      if (!nextOpen) {
        closeDetails = details;
      }
    };
    root.store.setOpen(false, createChangeEventDetails(REASONS.escapeKey));
    setOpen(false);
    flush();
    setOpen(true);
    flush();
    closeDetails!.preventUnmountOnClose();

    expect(root.store.state.preventUnmountingOnClose).toBe(false);
  });

  it('moves an anchor override that followed the trigger off once the popup unmounts', () => {
    const { root } = renderRoot();
    const trigger = document.createElement('button');
    trigger.id = 'trigger';

    root.store.setOpen(true, createChangeEventDetails(REASONS.triggerPress, undefined, trigger));
    flush();
    root.store.set('anchorOverride', trigger);
    expect(root.store.select('anchor')).toBe(trigger);

    root.store.setOpen(false, createChangeEventDetails(REASONS.escapeKey));
    flush();

    expect(root.store.state.mounted).toBe(false);
    expect(root.store.state.anchorOverride).toBe(null);
    expect(root.store.state.anchorElement).toBe(trigger);
  });

  it('exposes close and unmount through actionsRef', () => {
    const actionsRef: { current: PopupRootActions | null } = { current: null };
    const { root, unmount } = renderRoot({ defaultOpen: true, actionsRef });

    expect(actionsRef.current).not.toBe(null);
    actionsRef.current!.close();
    flush();
    expect(root.open()).toBe(false);

    unmount();
    expect(actionsRef.current).toBe(null);
  });

  it('resets the open method once closed (usePopupRootSync)', () => {
    const { root } = renderRoot({ defaultOpen: true });
    root.store.set('openMethod', 'mouse');

    root.store.setOpen(false, createChangeEventDetails(REASONS.escapeKey));
    flush();
    solidFlush();

    expect(root.store.state.openMethod).toBe(null);
  });
});
