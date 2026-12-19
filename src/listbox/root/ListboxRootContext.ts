// Port of packages/react/src/listbox/root/ListboxRootContext.ts
// Solid: contexts without a real default are `createContext<T | null>(null)` (see PORTING.md).
import { createContext, useContext } from 'solid-js';
import type { ListboxStore } from '../store';

export const ListboxRootContext = createContext<ListboxStore | null>(null);

export function useListboxRootContext() {
  const store = useContext(ListboxRootContext) ?? undefined;
  if (store === undefined) {
    throw new Error(
      'Base UI: ListboxRootContext is missing. Listbox parts must be placed within <Listbox.Root>.',
    );
  }
  return store;
}
