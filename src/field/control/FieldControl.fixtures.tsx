// Solid-only: server-rendered components for FieldControl.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Field } from '..';

export function AutoFocusField() {
  return (
    <Field.Root data-testid="root">
      <Field.Label data-testid="label">Name</Field.Label>
      <Field.Control autofocus />
    </Field.Root>
  );
}
