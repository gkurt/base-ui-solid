// Port of packages/react/src/combobox/root/ComboboxRootContext.tsx
// Solid: contexts without a real default are `createContext<T | null>(null)` (see PORTING.md).
// Context values are fixed for a provider's lifetime, so the derived items context is a static
// object with getters, and the `hasItems`, `inputValue` and `disabled` contexts hold accessors.
import { createContext, useContext, type Accessor } from 'solid-js';
import type { ComboboxStore } from '../store';

export interface ComboboxDerivedItemsContext {
  hasItems: boolean;
  filteredItems: any[];
  /**
   * `filteredItems` flattened across groups and projected to selection values. Identical to the
   * items themselves unless `items` is a `createItems()` collection.
   */
  flatFilteredValues: any[];
}

export const ComboboxRootContext = createContext<ComboboxStore | null>(null);
export const ComboboxDerivedItemsContext = createContext<ComboboxDerivedItemsContext | null>(null);
export const ComboboxHasItemsContext = createContext<Accessor<boolean>>(() => false);
// `inputValue` can't be placed in the store.
// https://github.com/mui/base-ui/issues/2703
export const ComboboxInputValueContext = createContext<Accessor<string | number | readonly string[]>>(
  () => '',
);

// The store syncs `disabled` in a layout effect, so the input and trigger would keep the previous
// value for one commit and stay disabled while effects in the same commit try to focus them.
// https://github.com/mui/base-ui/issues/6464
// Solid: the store reads the synced value in the same flush; the context is kept as upstream.
export const ComboboxDisabledContext = createContext<Accessor<boolean>>(() => false);

export function useComboboxRootContext() {
  const context = useContext(ComboboxRootContext) ?? undefined;
  if (!context) {
    throw new Error(
      'ComboboxRootContext is missing. Combobox parts must be placed within <Combobox.Root>.',
    );
  }
  return context;
}

export function useComboboxDerivedItemsContext() {
  const context = useContext(ComboboxDerivedItemsContext);
  if (!context) {
    throw new Error(
      'ComboboxItemsContext is missing. Combobox parts must be placed within <Combobox.Root>.',
    );
  }
  return context;
}

export function useComboboxInputValueContext() {
  return useContext(ComboboxInputValueContext);
}

export function useComboboxHasItemsContext() {
  return useContext(ComboboxHasItemsContext);
}

export function useComboboxDisabledContext() {
  return useContext(ComboboxDisabledContext);
}
