import { createContext, useContext, type Accessor } from 'solid-js';

export interface FieldsetContextValue {
  disabled: Accessor<boolean>;
  legendId: Accessor<string | undefined>;
  setLegendId(id: string | undefined): void;
}
export const FieldsetContext = createContext<FieldsetContextValue | null>(null);
export const useFieldsetContext = () => useContext(FieldsetContext) ?? undefined;
