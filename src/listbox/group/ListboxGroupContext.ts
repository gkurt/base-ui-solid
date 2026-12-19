// Port of packages/react/src/listbox/group/ListboxGroupContext.ts
// Solid: contexts without a real default are `createContext<T | null>(null)` (see PORTING.md).
import { createContext, useContext } from 'solid-js';

type SetStateAction<T> = T | ((prev: T) => T);

export interface ListboxGroupContext {
  setLabelId: (action: SetStateAction<string | undefined>) => void;
}

export const ListboxGroupContext = createContext<ListboxGroupContext | null>(null);

export function useListboxGroupContext() {
  const context = useContext(ListboxGroupContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'Base UI: ListboxGroupContext is missing. ListboxGroup parts must be placed within <Listbox.Group>.',
    );
  }
  return context;
}
