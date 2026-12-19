// Port of packages/react/src/field/item/FieldItemContext.ts
// Solid: `disabled` changes over time, so `<Field.Item>` provides it as a getter (read it lazily).
// The context keeps upstream's default value.
import { createContext, useContext } from 'solid-js';

export interface FieldItemContext {
  disabled: boolean;
}

export const FieldItemContext = createContext<FieldItemContext>({ disabled: false });

export function useFieldItemContext() {
  const context = useContext(FieldItemContext);

  return context;
}
