// Port of packages/react/src/combobox/chip/ComboboxChipContext.ts
// Solid: the context holds an accessor of the chip's index, which changes after setup.
import { createContext, useContext, type Accessor } from 'solid-js';

export const ComboboxChipContext = createContext<Accessor<number> | null>(null);

export function useComboboxChipContext() {
  const context = useContext(ComboboxChipContext);
  if (context === null) {
    throw new Error(
      'ComboboxChipContext is missing. ComboboxChip parts must be placed within <Combobox.Chip>.',
    );
  }
  return context;
}
