// Port of packages/react/src/utils/popups/NullStore.test.ts (verbatim but for the frozen-state check)
import { describe, expect, it, vi } from 'vitest';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { NullStore } from './NullStore';

describe('NullStore', () => {
  it('freezes state and context and leaves them unchanged on mutators', () => {
    const state = { open: false, count: 0 };
    const context = { label: 'detached' };
    const selectors = {
      open: (s: typeof state) => s.open,
    };
    const listener = vi.fn();

    const store = new NullStore<typeof state, typeof context, typeof selectors>(
      state,
      context,
      selectors,
    );
    const unsubscribe = store.subscribe(listener);

    // Solid: `store.state` is a read-only proxy over the stored object (see base-utils Store), so
    // the frozen object is the one passed in.
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(store.context)).toBe(true);

    (store.setOpen as (...args: unknown[]) => void)(
      true,
      createChangeEventDetails(REASONS.imperativeAction),
    );
    store.set('open', true);
    store.update({ count: 2 });
    store.setState({ open: true, count: 5 });
    store.notifyAll();

    expect(store.select('open')).toBe(false);
    expect(store.state).toEqual({ open: false, count: 0 });
    expect(listener).not.toHaveBeenCalled();

    unsubscribe();
  });
});
