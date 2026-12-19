// Port of packages/react/src/select/group/SelectGroupContext.ts
// Solid: the context value is a static object; `labelId` is a getter.
import { createContext, useContext } from 'solid-js';

type SetStateAction<T> = T | ((prev: T) => T);

export interface SelectGroupContext {
  readonly labelId: string | undefined;
  setLabelId: (action: SetStateAction<string | undefined>) => void;
}

export const SelectGroupContext = createContext<SelectGroupContext | null>(null);

export function useSelectGroupContext() {
  const context = useContext(SelectGroupContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'SelectGroupContext is missing. SelectGroup parts must be placed within <Select.Group>.',
    );
  }
  return context;
}
