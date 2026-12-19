// Port of packages/react/src/progress/root/ProgressRootContext.tsx
// Solid: the context value is a static object with getters (see PORTING.md).
import { createContext, useContext } from 'solid-js';
import type { ProgressRootState } from './ProgressRoot';

export type ProgressRootContext = {
  /**
   * The value clamped to the range. `null` while the progress is indeterminate.
   */
  clampedValue: number | null;
  format: Intl.NumberFormatOptions | undefined;
  locale: Intl.LocalesArgument | undefined;
  /**
   * The value normalized to a `0`–`100` percentage of the range, clamped to those bounds.
   * `null` while the progress is indeterminate.
   */
  percentageValue: number | null;
  /**
   * Value of the component.
   */
  value: number | null;
  setLabelId: (value: string | undefined | ((prev: string | undefined) => string | undefined)) => void;
  state: ProgressRootState;
};

/**
 * @internal
 */
export const ProgressRootContext = createContext<ProgressRootContext | null>(null);

export function useProgressRootContext() {
  const context = useContext(ProgressRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'ProgressRootContext is missing. Progress parts must be placed within <Progress.Root>.',
    );
  }

  return context;
}
