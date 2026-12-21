// Solid-only: server-rendered components for ComboboxRoot.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Combobox } from '..';

export function ComboboxWithLabel() {
  return (
    <Combobox.Root inline>
      <Combobox.Label data-testid="label">Food</Combobox.Label>
      <Combobox.Trigger data-testid="trigger">Open</Combobox.Trigger>
      <Combobox.Input data-testid="input" />
    </Combobox.Root>
  );
}

export function ComboboxInputOutsidePopup() {
  return (
    <Combobox.Root>
      <Combobox.Input data-testid="input" />
      <Combobox.Portal>
        <Combobox.Positioner />
      </Combobox.Portal>
    </Combobox.Root>
  );
}

export function ComboboxTriggerOnly() {
  return (
    <Combobox.Root>
      <Combobox.Trigger data-testid="trigger" />
      <Combobox.Portal>
        <Combobox.Positioner />
      </Combobox.Portal>
    </Combobox.Root>
  );
}
