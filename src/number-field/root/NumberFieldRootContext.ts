// Port of packages/react/src/number-field/root/NumberFieldRootContext.ts
// Solid: the context value is a static object; values that change (`id`, `form`, `name`,
// `nameProp`, `inputMode`, `allowNegative`, `min`, `max`, `minWithDefault`, `maxWithDefault`,
// `locale`, `state`) are getters, so parts read them lazily and never destructure them.
import { createContext, useContext } from 'solid-js';
import type { NumberFieldRoot, NumberFieldRootState } from './NumberFieldRoot';
import type {
  EventWithOptionalKeyState,
  IncrementValueParameters,
  ValueChangeResult,
} from '../utils/types';

type SetStateAction<T> = T | ((prev: T) => T);

export type InputMode = 'numeric' | 'decimal' | 'text';

export interface NumberFieldRootContext {
  minWithDefault: number;
  maxWithDefault: number;
  id: string | undefined;
  form: string | undefined;
  setValue: (
    value: number | null,
    details: NumberFieldRoot.ChangeEventDetails,
  ) => ValueChangeResult;
  getStepAmount: (event?: EventWithOptionalKeyState) => number;
  incrementValue: (params: IncrementValueParameters) => ValueChangeResult;
  inputRef: { current: HTMLInputElement | null };
  focusInput: () => void;
  allowInputSyncRef: { current: boolean | null };
  draftValueRef: { current: number | null };
  formatOptionsRef: { readonly current: Intl.NumberFormatOptions | undefined };
  valueRef: { current: number | null };
  hasPendingCommitRef: { current: boolean };
  name: string | undefined;
  nameProp: string | undefined;
  inputMode: InputMode;
  allowNegative: boolean;
  min: number | undefined;
  max: number | undefined;
  setInputValue: (value: SetStateAction<string>) => void;
  locale: Intl.LocalesArgument;
  setIsScrubbing: (value: SetStateAction<boolean>) => void;
  state: NumberFieldRootState;
  onValueCommitted: (
    value: number | null,
    eventDetails: NumberFieldRoot.CommitEventDetails,
  ) => void;
}

export const NumberFieldRootContext = createContext<NumberFieldRootContext | null>(null);

export function useNumberFieldRootContext() {
  const context = useContext(NumberFieldRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'NumberFieldRootContext is missing. NumberField parts must be placed within <NumberField.Root>.',
    );
  }

  return context;
}
