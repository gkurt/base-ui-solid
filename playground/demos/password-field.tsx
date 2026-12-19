import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Field } from '../../src/field';
import { Form } from '../../src/form';
import { PasswordFieldPreview as PasswordField } from '../../src/password-field';
import './password-field.css';

const Eye = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5">
    <path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5Z" />
    <circle cx="8" cy="8" r="2" />
  </svg>
);
const EyeOff = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5">
    <path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5Z" />
    <path d="M2 2l12 12" />
  </svg>
);

function PasswordInput(props: { autocomplete?: string }) {
  return (
    <PasswordField.Group class="pf-group">
      <PasswordField.Input class="pf-input" autocomplete={props.autocomplete} />
      <PasswordField.Toggle class="pf-toggle" aria-label="Show password">
        <PasswordField.ToggleIndicator match="off" class="pf-indicator">
          <Eye />
        </PasswordField.ToggleIndicator>
        <PasswordField.ToggleIndicator match="on" class="pf-indicator">
          <EyeOff />
        </PasswordField.ToggleIndicator>
      </PasswordField.Toggle>
    </PasswordField.Group>
  );
}

function PasswordFieldDemo() {
  const [submitted, setSubmitted] = createSignal<string>();
  return (
    <Form class="pf-form" onFormSubmit={(values) => setSubmitted(JSON.stringify(values))}>
      <Field.Root name="password" class="pf-field">
        <Field.Label class="pf-label">Password</Field.Label>
        <PasswordField.Root>
          <PasswordInput />
        </PasswordField.Root>
        <Field.Description class="pf-desc">Submitting or resetting the form hides it again.</Field.Description>
      </Field.Root>
      <div class="pf-row">
        <button type="submit" class="pf-button">Sign in</button>
        <button type="reset" class="pf-button pf-secondary">Reset</button>
      </div>
      {submitted() && <pre class="pf-desc">{submitted()}</pre>}
    </Form>
  );
}

function ControlledDemo() {
  const [revealed, setRevealed] = createSignal(true);
  return (
    <div class="pf-form">
      <Field.Root name="new-password" class="pf-field">
        <Field.Label class="pf-label">New password (controlled, starts revealed)</Field.Label>
        <PasswordField.Root revealed={revealed()} onRevealedChange={(next) => setRevealed(next)}>
          <PasswordInput autocomplete="new-password" />
        </PasswordField.Root>
        <Field.Description class="pf-desc">revealed: {String(revealed())}</Field.Description>
      </Field.Root>
      <Field.Root disabled class="pf-field">
        <Field.Label class="pf-label">Disabled</Field.Label>
        <PasswordField.Root>
          <PasswordInput />
        </PasswordField.Root>
      </Field.Root>
    </div>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'PasswordField', render: PasswordFieldDemo },
  { title: 'PasswordField (controlled, disabled)', render: ControlledDemo },
];

export default demos;
