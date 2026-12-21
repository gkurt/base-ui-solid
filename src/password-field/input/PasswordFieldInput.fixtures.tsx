// Solid-only: server-rendered components for PasswordFieldInput.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { PasswordFieldPreview as PasswordField } from '..';

export function RevealedPasswordField() {
  return (
    <PasswordField.Root defaultRevealed>
      <PasswordField.Input />
    </PasswordField.Root>
  );
}
