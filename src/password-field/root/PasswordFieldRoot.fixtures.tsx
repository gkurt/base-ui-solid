// Solid-only: server-rendered components for PasswordFieldRoot.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { PasswordFieldPreview as PasswordField } from '..';
import { Field } from '../../field';

export function PasswordFieldWithToggle() {
  return (
    <PasswordField.Root>
      <PasswordField.Input />
      <PasswordField.Toggle />
    </PasswordField.Root>
  );
}

export function PasswordFieldInField() {
  return (
    <Field.Root>
      <Field.Label>Password</Field.Label>
      <PasswordField.Root>
        <PasswordField.Input />
        <PasswordField.Toggle />
      </PasswordField.Root>
    </Field.Root>
  );
}
