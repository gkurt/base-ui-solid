// Port of packages/react/src/select/item/SelectItemContext.ts
// Solid: the context value is a static object; `selected` and `index` are getters.
import { createContext, useContext } from 'solid-js';

export interface SelectItemContext {
  readonly selected: boolean;
  readonly index: number;
  textRef: { current: HTMLElement | null };
}

export const SelectItemContext = createContext<SelectItemContext | null>(null);

export function useSelectItemContext() {
  const context = useContext(SelectItemContext);
  if (!context) {
    throw new Error(
      'SelectItemContext is missing. SelectItem parts must be placed within <Select.Item>.',
    );
  }
  return context;
}
