import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Field } from '../../src/field';
import { Input } from '../../src/input';
import { Fieldset } from '../../src/fieldset';
import { Form } from '../../src/form';
import { Checkbox } from '../../src/checkbox';
import { CheckboxGroup } from '../../src/checkbox-group';
import { Radio } from '../../src/radio';
import { RadioGroup } from '../../src/radio-group';
import { ToggleGroup } from '../../src/toggle-group';
import { Toggle } from '../../src/toggle';
import { Slider } from '../../src/slider';
import { NumberField } from '../../src/number-field';
import './forms.css';

const Check = () => (
  <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M2.5 6.5 5 9l4.5-6" />
  </svg>
);
const Dash = () => (
  <svg viewBox="0 0 12 12" width="12" height="12" stroke="currentColor" stroke-width="2">
    <path d="M3 6h6" />
  </svg>
);

function FieldDemo() {
  const [submitted, setSubmitted] = createSignal<string>();
  return (
    <Form
      class="f-form"
      onFormSubmit={(values) => setSubmitted(JSON.stringify(values))}
    >
      <Field.Root name="username" class="f-field" validate={(v) => (String(v).includes(' ') ? 'No spaces allowed' : null)}>
        <Field.Label class="f-label">Username</Field.Label>
        <Input required minlength={3} class="f-input" placeholder="ada" />
        <Field.Description class="f-desc">At least 3 characters, no spaces.</Field.Description>
        <Field.Error class="f-error" match="valueMissing">Please pick a username.</Field.Error>
        <Field.Error class="f-error" match="tooShort">That's too short.</Field.Error>
        <Field.Error class="f-error" match="customError" />
      </Field.Root>
      <Field.Root name="email" class="f-field" validationMode="onBlur">
        <Field.Label class="f-label">Email (validated on blur)</Field.Label>
        <Field.Control type="email" required class="f-input" placeholder="ada@example.com" />
        <Field.Error class="f-error" />
      </Field.Root>
      <button type="submit" class="f-button">Submit</button>
      {submitted() && <pre class="f-desc">{submitted()}</pre>}
    </Form>
  );
}

function CheckboxDemo() {
  const fruits = ['fuji', 'gala', 'granny-smith'];
  const [value, setValue] = createSignal<string[]>(['fuji']);
  return (
    <div class="f-stack">
      <label class="f-row">
        <Checkbox.Root class="f-checkbox" defaultChecked>
          <Checkbox.Indicator class="f-indicator">
            <Check />
          </Checkbox.Indicator>
        </Checkbox.Root>
        Accept terms
      </label>
      <Field.Root class="f-field">
        <Field.Label class="f-label">Apples</Field.Label>
        <CheckboxGroup class="f-stack" value={value()} onValueChange={setValue} allValues={fruits}>
          <label class="f-row">
            <Checkbox.Root parent class="f-checkbox">
              <Checkbox.Indicator class="f-indicator" render={(p, s) => <span {...p}>{s.indeterminate ? <Dash /> : <Check />}</span>} />
            </Checkbox.Root>
            All apples
          </label>
          {fruits.map((f) => (
            <label class="f-row f-indent">
              <Checkbox.Root value={f} class="f-checkbox">
                <Checkbox.Indicator class="f-indicator">
                  <Check />
                </Checkbox.Indicator>
              </Checkbox.Root>
              {f}
            </label>
          ))}
        </CheckboxGroup>
        <Field.Description class="f-desc">Selected: {value().join(', ') || 'none'}</Field.Description>
      </Field.Root>
    </div>
  );
}

function RadioDemo() {
  const [value, setValue] = createSignal<unknown>('standard');
  return (
    <Fieldset.Root class="f-fieldset">
      <Fieldset.Legend class="f-label">Shipping</Fieldset.Legend>
      <RadioGroup class="f-stack" value={value()} onValueChange={setValue} name="shipping">
        {['standard', 'express', 'overnight'].map((v) => (
          <label class="f-row">
            <Radio.Root value={v} class="f-radio" disabled={v === 'overnight'}>
              <Radio.Indicator class="f-radio-dot" />
            </Radio.Root>
            {v}
            {v === 'overnight' ? ' (unavailable)' : ''}
          </label>
        ))}
      </RadioGroup>
    </Fieldset.Root>
  );
}

function ToggleGroupDemo() {
  const [align, setAlign] = createSignal<string[]>(['left']);
  return (
    <div class="f-stack">
      <ToggleGroup class="f-toggle-group" value={align()} onValueChange={setAlign} aria-label="Alignment">
        <Toggle value="left" class="f-toggle">Left</Toggle>
        <Toggle value="center" class="f-toggle">Center</Toggle>
        <Toggle value="right" class="f-toggle">Right</Toggle>
      </ToggleGroup>
      <ToggleGroup class="f-toggle-group" multiple defaultValue={['bold']} aria-label="Formatting">
        <Toggle value="bold" class="f-toggle"><b>B</b></Toggle>
        <Toggle value="italic" class="f-toggle"><i>I</i></Toggle>
        <Toggle value="underline" class="f-toggle"><u>U</u></Toggle>
      </ToggleGroup>
      <p class="f-desc">Use arrow keys to move between toggles. Alignment: {align().join(', ') || 'none'}</p>
    </div>
  );
}

function SliderDemo() {
  return (
    <div class="f-stack">
      <Slider.Root defaultValue={40} class="f-slider">
        <div class="f-row f-between">
          <Slider.Label class="f-label">Volume</Slider.Label>
          <Slider.Value class="f-desc" />
        </div>
        <Slider.Control class="f-slider-control">
          <Slider.Track class="f-slider-track">
            <Slider.Indicator class="f-slider-indicator" />
            <Slider.Thumb class="f-slider-thumb" />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
      <Slider.Root defaultValue={[200, 800]} min={0} max={1000} step={10} minStepsBetweenValues={5} format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }} class="f-slider">
        <div class="f-row f-between">
          <Slider.Label class="f-label">Price range</Slider.Label>
          <Slider.Value class="f-desc" />
        </div>
        <Slider.Control class="f-slider-control">
          <Slider.Track class="f-slider-track">
            <Slider.Indicator class="f-slider-indicator" />
            <Slider.Thumb class="f-slider-thumb" getAriaLabel={() => 'Minimum price'} />
            <Slider.Thumb class="f-slider-thumb" getAriaLabel={() => 'Maximum price'} />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    </div>
  );
}

function NumberFieldDemo() {
  return (
    <div class="f-stack">
      <Field.Root class="f-field">
        <NumberField.Root defaultValue={100} min={0} max={1000} class="f-stack">
          <NumberField.ScrubArea class="f-label">
            <Field.Label class="f-label" style={{ cursor: 'ew-resize' }}>Amount (drag me)</Field.Label>
          </NumberField.ScrubArea>
          <NumberField.Group class="f-numgroup">
            <NumberField.Decrement class="f-numbtn">−</NumberField.Decrement>
            <NumberField.Input class="f-input f-numinput" />
            <NumberField.Increment class="f-numbtn">+</NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
      </Field.Root>
      <Field.Root class="f-field">
        <Field.Label class="f-label">Price (EUR, de-DE)</Field.Label>
        <NumberField.Root defaultValue={1234.5} locale="de-DE" format={{ style: 'currency', currency: 'EUR' }} step={0.5}>
          <NumberField.Group class="f-numgroup">
            <NumberField.Decrement class="f-numbtn">−</NumberField.Decrement>
            <NumberField.Input class="f-input f-numinput" />
            <NumberField.Increment class="f-numbtn">+</NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
        <Field.Description class="f-desc">Shift = ×10, Alt = ×0.1, hold buttons to repeat.</Field.Description>
      </Field.Root>
    </div>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'Field + Form', render: FieldDemo },
  { title: 'Checkbox + CheckboxGroup', render: CheckboxDemo },
  { title: 'RadioGroup + Fieldset', render: RadioDemo },
  { title: 'ToggleGroup', render: ToggleGroupDemo },
  { title: 'Slider', render: SliderDemo },
  { title: 'NumberField', render: NumberFieldDemo },
];

export default demos;
