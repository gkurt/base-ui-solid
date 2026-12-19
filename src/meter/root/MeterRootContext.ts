// Port of packages/react/src/meter/root/MeterRootContext.ts
// Solid: the context value is a static object with getters (see PORTING.md).
import { createContext, useContext } from 'solid-js';

export type MeterRootContext = {
  /**
   * The value clamped to the range.
   */
  clampedValue: number;
  format: Intl.NumberFormatOptions | undefined;
  locale: Intl.LocalesArgument | undefined;
  /**
   * The value normalized to a `0`–`100` percentage of the range, clamped to those bounds.
   */
  percentageValue: number;
  setLabelId: (value: string | undefined | ((prev: string | undefined) => string | undefined)) => void;
  value: number;
};

export const MeterRootContext = createContext<MeterRootContext | null>(null);

export function useMeterRootContext() {
  const context = useContext(MeterRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error('MeterRootContext is missing. Meter parts must be placed within <Meter.Root>.');
  }

  return context;
}
