// Solid-only: server-rendered components for store.test.tsx (see test/ssr/ssrFixturesPlugin.ts).
import { Autocomplete } from '../autocomplete';

export function OutsidePopupAutocomplete() {
  return (
    <Autocomplete.Root items={['alpha', 'beta']} name="search">
      <Autocomplete.Input data-testid="input" />
      <Autocomplete.Portal>
        <Autocomplete.Positioner />
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
