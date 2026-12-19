// Port of packages/react/src/accordion/item/AccordionItemContext.ts
// Solid: the context value is a static object with getters (PORTING.md).
import { createContext, useContext } from 'solid-js';
import type { AccordionItemState } from './AccordionItem';

type SetStateAction<T> = T | ((prev: T) => T);

export interface AccordionItemContext {
  defaultTriggerId?: string | undefined;
  open: boolean;
  state: AccordionItemState;
  setTriggerId: (value: SetStateAction<string | null | undefined>) => void;
  triggerId?: string | undefined;
}

export const AccordionItemContext = createContext<AccordionItemContext | null>(null);

export function useAccordionItemContext() {
  const context = useContext(AccordionItemContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'AccordionItemContext is missing. Accordion parts must be placed within <Accordion.Item>.',
    );
  }
  return context;
}
