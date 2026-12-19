// Solid-only: no upstream counterpart.
//
// WORKAROUND(shared bug): `useClick` and `useTriggerFocusGuards` take their store as a plain value,
// and `useClick` keeps `store.context` from setup. Upstream re-reads the store on every render, so
// a detached `Menu.Trigger` follows its handle from the fallback store to the Root's store once the
// Root attaches. This view forwards every read, write and call to the store `store()` returns when
// it happens, so those hooks follow the current store too.
//
// Reads of the current store are untracked (except through `useState`): a plain store's `select`,
// `context`, `set` and `setOpen` don't subscribe, and hooks such as `useFocus` call them from effect
// callbacks and setup, where a tracked read is flagged (STRICT_READ_UNTRACKED).
import { untrack, type Accessor } from 'solid-js';
import type { PopupInteractionStore } from '../../utils/popups/types';
import type { MenuHandleStore } from '../store/MenuStore';

export function createMenuStoreView<Payload>(trackedStore: Accessor<MenuHandleStore<Payload>>) {
  const store = () => untrack(trackedStore);
  const context = new Proxy({} as MenuHandleStore<Payload>['context'], {
    get(_, key) {
      return (store().context as any)[key];
    },
    set(_, key, value) {
      (store().context as any)[key] = value;
      return true;
    },
    has(_, key) {
      return key in store().context;
    },
  });

  return {
    select: ((key: string, ...args: unknown[]) =>
      (store().select as any)(key, ...args)) as MenuHandleStore<Payload>['select'],
    useState: ((key: string, ...args: unknown[]) => () =>
      (trackedStore().select as any)(key, ...args)) as MenuHandleStore<Payload>['useState'],
    set: ((key: string, value: unknown) =>
      (store().set as any)(key, value)) as MenuHandleStore<Payload>['set'],
    setOpen: ((open: boolean, eventDetails: any) =>
      store().setOpen(open, eventDetails)) as MenuHandleStore<Payload>['setOpen'],
    context,
  } as unknown as PopupInteractionStore & MenuHandleStore<Payload>;
}
