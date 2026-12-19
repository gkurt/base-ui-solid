// Port of packages/react/src/fieldset/root/FieldsetRootContext.ts
// Solid: `createContext<T | null>(null)`, read with `?? undefined`. `legendId` and `disabled`
// change over time, so `<Fieldset.Root>` provides them as getters (read them lazily).
import { createContext, useContext } from 'solid-js';

type SetStateAction<T> = T | ((prev: T) => T);
type Dispatch<A> = (value: A) => void;

export interface FieldsetRootContext {
  legendId: string | undefined;
  setLegendId: Dispatch<SetStateAction<string | undefined>>;
  disabled: boolean;
}

export const FieldsetRootContext = createContext<FieldsetRootContext | null>(null);

export function useFieldsetRootContext(optional: true): FieldsetRootContext | undefined;
export function useFieldsetRootContext(optional?: false): FieldsetRootContext;
export function useFieldsetRootContext(optional = false) {
  const context = useContext(FieldsetRootContext) ?? undefined;
  if (!context && !optional) {
    throw new Error(
      'FieldsetRootContext is missing. Fieldset parts must be placed within <Fieldset.Root>.',
    );
  }
  return context;
}
