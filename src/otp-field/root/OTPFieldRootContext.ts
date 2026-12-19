// Port of packages/react/src/otp-field/root/OTPFieldRootContext.ts
// Solid: `createContext<T | null>(null)`, read with `?? undefined`. Values that change over time
// are getters on the context value that `<OTPField.Root>` provides (read them lazily). React's
// synthetic focus events become native `FocusEvent`s.
import { createContext, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { OTPFieldRoot, OTPFieldRootState } from './OTPFieldRoot';

export interface OTPFieldRootContext {
  activeIndex: number;
  autoComplete: string | undefined;
  form: string | undefined;
  focusInput: (index: number) => void;
  handleInputBlur: (event: FocusEvent & { currentTarget: HTMLInputElement }) => void;
  handleInputFocus: (
    index: number,
    event: FocusEvent & { currentTarget: HTMLInputElement },
  ) => void;
  id: string | undefined;
  inputMode: JSX.HTMLAttributes<HTMLInputElement>['inputmode'];
  inputAriaLabelledBy: string | undefined;
  invalid: boolean | undefined;
  mask: boolean;
  pattern: string | undefined;
  normalizeInput: (value: string, reason: OTPFieldRoot.InvalidEventReason, event: Event) => string;
  normalizeValue: ((value: string) => string) | undefined;
  setFocused: (focused: boolean) => void;
  setValue: (
    value: string,
    reason: OTPFieldRoot.ChangeEventReason,
    event: Event,
    focusIndex?: number,
  ) => string | null;
  state: OTPFieldRootState;
  validationType: OTPFieldRoot.ValidationType;
}

export const OTPFieldRootContext = createContext<OTPFieldRootContext | null>(null);

export function useOTPFieldRootContext() {
  const context = useContext(OTPFieldRootContext) ?? undefined;

  if (context === undefined) {
    throw new Error(
      'OTPFieldRootContext is missing. OTPField parts must be placed within <OTPField.Root>.',
    );
  }

  return context;
}
