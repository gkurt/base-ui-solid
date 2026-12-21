// Solid-only: server-rendered components for createItems.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Combobox } from '..';

interface Person {
  id: string;
  name: string;
}

// Created once and reused by more than one root, the way a module-scope collection is.
const sharedPersonItems = Combobox.createItems([] as Person[], {
  getValue: (person: Person) => person.id,
  getLabel: (person: Person) => person.name,
});

export function ExternalWindowCombobox() {
  return (
    <Combobox.Root
      items={sharedPersonItems}
      filteredItems={[{ id: 'user-1', name: 'Alice' }]}
      defaultValue="user-1"
    >
      <Combobox.Input data-testid="input" />
    </Combobox.Root>
  );
}
