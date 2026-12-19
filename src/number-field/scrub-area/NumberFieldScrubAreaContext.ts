// Port of packages/react/src/number-field/scrub-area/NumberFieldScrubAreaContext.ts
// Solid: the context value is a static object; `isScrubbing`, `isTouchInput` and
// `isPointerLockDenied` are getters.
import { createContext, useContext } from 'solid-js';

export interface NumberFieldScrubAreaContext {
  isScrubbing: boolean;
  isTouchInput: boolean;
  isPointerLockDenied: boolean;
  scrubAreaCursorRef: { current: HTMLSpanElement | null };
}

export const NumberFieldScrubAreaContext = createContext<NumberFieldScrubAreaContext | null>(null);

export function useNumberFieldScrubAreaContext() {
  const context = useContext(NumberFieldScrubAreaContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'NumberFieldScrubAreaContext is missing. NumberFieldScrubArea parts must be placed within <NumberField.ScrubArea>.',
    );
  }
  return context;
}
