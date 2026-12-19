// Port of packages/react/src/listbox/item/ListboxItemContext.ts
// Solid: the context value is fixed for a provider's lifetime, so it holds an accessor of whether
// the item is selected (upstream: the boolean itself).
import { createContext, useContext, type Accessor } from 'solid-js';

/** Whether the item is selected. */
export const ListboxItemContext = createContext<Accessor<boolean> | null>(null);

export function useListboxItemContext() {
  const selected = useContext(ListboxItemContext) ?? undefined;
  if (selected === undefined) {
    throw new Error(
      'Base UI: ListboxItemContext is missing. ListboxItem parts must be placed within <Listbox.Item>.',
    );
  }
  return selected;
}
