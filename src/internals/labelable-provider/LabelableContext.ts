// Port of packages/react/src/internals/labelable-provider/LabelableContext.ts
// Solid: `controlId`, `labelId` and `messageIds` change over time, so `LabelableProvider` passes
// them as getters on the context value (read them lazily). The context keeps upstream's default
// value, so controls outside a provider read it as upstream.
import { createContext, useContext } from 'solid-js';
import { NOOP } from '../noop';
import type { HTMLProps } from '../types';

type SetStateAction<T> = T | ((prev: T) => T);
type Dispatch<A> = (value: A) => void;

export interface LabelableContext {
  /**
   * The `id` of the labelable element.
   * When `null` the label omits `htmlFor`, either because the association is implicit or
   * because the control takes its name from `aria-labelledby`.
   */
  controlId: string | null | undefined;
  registerControlId: (source: symbol, id: string | null | undefined) => void;
  resetControlId: () => void;
  /**
   * The `id` of the label.
   */
  labelId: string | undefined;
  setLabelId: Dispatch<SetStateAction<string | undefined>>;
  /**
   * An array of `id`s of elements that provide an accessible description.
   */
  messageIds: string[];
  setMessageIds: Dispatch<SetStateAction<string[]>>;
  getDescriptionProps: (externalProps: HTMLProps) => HTMLProps;
}

/**
 * A context for providing [labelable elements](https://html.spec.whatwg.org/multipage/forms.html#category-label)\
 * with an accessible name (label) and description.
 */
export const LabelableContext = createContext<LabelableContext>({
  controlId: undefined,
  registerControlId: NOOP,
  resetControlId: NOOP,
  labelId: undefined,
  setLabelId: NOOP,
  messageIds: [],
  setMessageIds: NOOP,
  getDescriptionProps: (externalProps: HTMLProps) => externalProps,
});

export function useLabelableContext() {
  return useContext(LabelableContext);
}
