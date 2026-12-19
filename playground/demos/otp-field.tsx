import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Field } from '../../src/field';
import { Form } from '../../src/form';
import { OTPField } from '../../src/otp-field';
import './otp-field.css';

function Slots(props: { count: number }) {
  return Array.from({ length: props.count }, () => <OTPField.Input class="otp-input" />);
}

function OTPFieldDemo() {
  const [submitted, setSubmitted] = createSignal<string>();
  return (
    <Form class="otp-form" onFormSubmit={(values) => setSubmitted(JSON.stringify(values))}>
      <Field.Root name="code" class="otp-field">
        <Field.Label class="otp-label">Verification code</Field.Label>
        <OTPField.Root length={6} required autoSubmit class="otp-root">
          <Slots count={3} />
          <OTPField.Separator class="otp-separator">-</OTPField.Separator>
          <Slots count={3} />
        </OTPField.Root>
        <Field.Description class="otp-desc">
          Typing or pasting the last digit submits the form.
        </Field.Description>
        <Field.Error class="otp-error" />
      </Field.Root>
      <div class="otp-row">
        <button type="submit" class="otp-button">Verify</button>
        <button type="reset" class="otp-button otp-secondary">Reset</button>
      </div>
      {submitted() && <pre class="otp-desc">{submitted()}</pre>}
    </Form>
  );
}

function ControlledDemo() {
  const [value, setValue] = createSignal('');
  const [completed, setCompleted] = createSignal<string>();
  return (
    <div class="otp-form">
      <Field.Root class="otp-field">
        <Field.Label class="otp-label">Alphanumeric, masked, controlled</Field.Label>
        <OTPField.Root
          length={4}
          mask
          validationType="alphanumeric"
          normalizeValue={(next) => next.toUpperCase()}
          value={value()}
          onValueChange={(next) => setValue(next)}
          onValueComplete={(next) => setCompleted(next)}
          class="otp-root"
        >
          <Slots count={4} />
        </OTPField.Root>
        <Field.Description class="otp-desc">
          value: "{value()}"{completed() ? `, completed: ${completed()}` : ''}
        </Field.Description>
      </Field.Root>
      <button type="button" class="otp-button otp-secondary" onClick={() => setValue('')}>
        Clear
      </button>
      <Field.Root disabled class="otp-field">
        <Field.Label class="otp-label">Disabled</Field.Label>
        <OTPField.Root length={4} defaultValue="12" class="otp-root">
          <Slots count={4} />
        </OTPField.Root>
      </Field.Root>
    </div>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'OTPField', render: OTPFieldDemo },
  { title: 'OTPField (controlled, masked, disabled)', render: ControlledDemo },
];

export default demos;
