// Port of packages/react/src/accordion/root/AccordionRootContext.ts
// Solid: the context value is a static object with getters (PORTING.md).
import { createContext, useContext } from 'solid-js';
import type { AccordionRoot } from './AccordionRoot';

export interface AccordionRootContext<Value = any> {
  disabled: boolean;
  handleValueChange: (
    newValue: AccordionRoot.Value<Value>[number],
    nextOpen: boolean,
    eventDetails: AccordionRoot.ChangeEventDetails,
  ) => void;
  hiddenUntilFound: boolean;
  keepMounted: boolean;
  state: AccordionRoot.State<Value>;
  value: AccordionRoot.Value<Value>;
}

export const AccordionRootContext = createContext<AccordionRootContext<any> | null>(null);

export function useAccordionRootContext<Value = any>() {
  const context = (useContext(AccordionRootContext) ?? undefined) as
    | AccordionRootContext<Value>
    | undefined;
  if (context === undefined) {
    throw new Error(
      'AccordionRootContext is missing. Accordion parts must be placed within <Accordion.Root>.',
    );
  }
  return context;
}
