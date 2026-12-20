// Solid-only test: upstream covers `usePopupHandleStore` through the detached-trigger tests of each
// component. Here it is checked against a bare `BasePopupHandle`.
import { describe, expect, it } from 'vitest';
import { createEffect } from 'solid-js';
import { render, flush } from 'test-utils';
import { BasePopupHandle } from './popupHandle';
import { PopupTriggerMap } from './popupTriggerMap';
import { usePopupHandleStore } from './usePopupHandleStore';

interface FakeStore {
  name: string;
  context: { triggerElements: PopupTriggerMap };
  select: (key: 'open') => boolean;
  setOpen: () => void;
}

function createStore(name: string): FakeStore {
  return {
    name,
    context: { triggerElements: new PopupTriggerMap() },
    select: () => false,
    setOpen: () => {},
  };
}

describe('usePopupHandleStore', () => {
  it('follows the store a handle exposes as roots attach and detach', () => {
    const handle = new BasePopupHandle<FakeStore, FakeStore>(createStore('fallback'), 'Test');
    const rootStore = createStore('root');
    const seen: Array<string | undefined> = [];

    function Trigger() {
      const store = usePopupHandleStore({
        get handle() {
          return handle;
        },
      });
      createEffect(
        () => store()?.name,
        (name) => {
          seen.push(name);
        },
      );
      return null;
    }

    render(() => <Trigger />);
    expect(seen).toEqual(['fallback']);

    const detach = handle.attachStore(rootStore);
    flush();
    expect(seen).toEqual(['fallback', 'root']);

    detach();
    flush();
    expect(seen).toEqual(['fallback', 'root', 'fallback']);
  });

  it('returns undefined without a handle', () => {
    let store: (() => unknown) | undefined;
    function Trigger() {
      store = usePopupHandleStore({});
      return null;
    }

    render(() => <Trigger />);

    expect(store!()).toBe(undefined);
  });
});
