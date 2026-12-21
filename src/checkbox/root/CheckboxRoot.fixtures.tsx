// Solid-only: server-rendered components for CheckboxRoot.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Checkbox } from '..';
import { Field } from '../../field';

export function CheckboxIdCase(props: { checkboxId?: string; nativeButton: boolean }) {
  return (
    <Field.Root>
      <Field.Label data-testid="label">Label</Field.Label>
      <Checkbox.Root
        id={props.checkboxId}
        nativeButton={props.nativeButton}
        render={props.nativeButton ? 'button' : undefined}
      />
    </Field.Root>
  );
}
