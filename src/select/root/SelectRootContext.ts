// Port of packages/react/src/select/root/SelectRootContext.ts
// Solid: contexts without a real default are `createContext<T | null>(null)` (see PORTING.md).
// The selection context value is a static object with getters, and the disabled context holds an
// accessor, since context values are fixed for a provider's lifetime.
import { createContext, useContext, type Accessor } from 'solid-js';
import type { SelectStore } from '../store';

export const SelectRootContext = createContext<SelectStore | null>(null);
// When options and a controlled value change together, item reconciliation can run before
// the store syncs and clear the new selection using stale inputs. React context provides
// the current render's value and selection mode. https://github.com/mui/base-ui/issues/5875
// Solid: the store reads the synced value in the same flush, but the context is kept so the
// positioner reads the Root's value directly, as upstream.
export const SelectSelectionContext = createContext<{
  readonly value: any;
  readonly multiple: boolean;
} | null>(null);

// The store syncs `disabled` in a layout effect, so the trigger would keep the previous value for
// one commit and stay disabled while effects in the same commit try to focus it.
// https://github.com/mui/base-ui/issues/6464
// Solid: an accessor, read lazily by the parts.
export const SelectDisabledContext = createContext<Accessor<boolean>>(() => false);

export function useSelectRootContext() {
  const store = useContext(SelectRootContext) ?? undefined;
  if (store === undefined) {
    throw new Error(
      'SelectRootContext is missing. Select parts must be placed within <Select.Root>.',
    );
  }
  return store;
}

export function useSelectSelectionContext() {
  const selection = useContext(SelectSelectionContext);
  if (selection === null) {
    throw new Error(
      'SelectRootContext is missing. Select parts must be placed within <Select.Root>.',
    );
  }
  return selection;
}

export function useSelectDisabledContext() {
  return useContext(SelectDisabledContext);
}
