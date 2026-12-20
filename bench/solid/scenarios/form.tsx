import { For, createMemo, createSignal, createStore } from 'solid-js';
import { Form } from '../../../src/form';
import { Field } from '../../../src/field';
import { Fieldset } from '../../../src/fieldset';
import { Input } from '../../../src/input';
import { NumberField } from '../../../src/number-field';
import { RadioGroup } from '../../../src/radio-group';
import { Radio } from '../../../src/radio';
import { CheckboxGroup } from '../../../src/checkbox-group';
import { Checkbox } from '../../../src/checkbox';
import { Switch } from '../../../src/switch';
import { Slider } from '../../../src/slider';
import { Tabs } from '../../../src/tabs';
import { FEATURES, makeSections, PLANS, type SectionValues } from '../../shared/data';

type Update = (index: number, patch: Partial<SectionValues>) => void;

function Section(props: { index: number; v: SectionValues; update: Update }) {
  const index = props.index;
  const v = props.v;
  return (
    <Fieldset.Root class="section" data-section={index}>
      <Fieldset.Legend class="legend">Section {index + 1}</Fieldset.Legend>
      <Field.Root name={`name-${index}`} class="field">
        <Field.Label class="label">Name</Field.Label>
        <Input class="input" required value={v.name} onValueChange={(name) => props.update(index, { name })} />
        <Field.Error class="error" match="valueMissing">
          Name is required
        </Field.Error>
      </Field.Root>
      <Field.Root name={`qty-${index}`} class="field">
        <Field.Label class="label">Quantity</Field.Label>
        <NumberField.Root value={v.quantity} onValueChange={(quantity) => props.update(index, { quantity })} min={0}>
          <NumberField.Group class="num-group">
            <NumberField.Decrement class="num-btn">−</NumberField.Decrement>
            <NumberField.Input class="num-input" />
            <NumberField.Increment class="num-btn">+</NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
      </Field.Root>
      <RadioGroup class="hrow" value={v.plan} onValueChange={(plan) => props.update(index, { plan: plan as string })} aria-label="Plan">
        <For each={PLANS}>
          {(p) => (
            <label class="hrow">
              <Radio.Root value={p} class="radio" data-plan={p}>
                <Radio.Indicator class="radio-dot" />
              </Radio.Root>
              {p}
            </label>
          )}
        </For>
      </RadioGroup>
      <CheckboxGroup class="hrow" value={v.features} onValueChange={(features) => props.update(index, { features })} aria-label="Features">
        <For each={FEATURES}>
          {(f) => (
            <label class="hrow">
              <Checkbox.Root value={f} class="cb">
                <Checkbox.Indicator class="cb-ind">✓</Checkbox.Indicator>
              </Checkbox.Root>
              {f}
            </label>
          )}
        </For>
      </CheckboxGroup>
      <label class="hrow">
        <Switch.Root class="switch" checked={v.notify} onCheckedChange={(notify) => props.update(index, { notify })}>
          <Switch.Thumb class="thumb" />
        </Switch.Root>
        Notify
      </label>
      <Slider.Root class="slider" value={v.level} onValueChange={(level) => props.update(index, { level: level as number })}>
        <Slider.Value class="label slider-value" />
        <Slider.Control class="slider-control">
          <Slider.Track class="slider-track">
            <Slider.Indicator class="slider-indicator" />
            <Slider.Thumb class="slider-thumb" aria-label="Level" />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    </Fieldset.Root>
  );
}

const TABS = ['general', 'billing', 'advanced'];

export function FormScenario(props: { n?: number }) {
  const n = props.n ?? 12;
  const [state, setState] = createStore({ values: makeSections(n * TABS.length) });
  const [last, setLast] = createSignal(0);
  const update: Update = (index, patch) => {
    setState((s) => {
      Object.assign(s.values[index], patch);
    });
    setLast(index);
  };

  const filled = createMemo(() => state.values.filter((v) => v.name !== '').length);
  const total = createMemo(() => state.values.reduce((s, v) => s + (v.quantity ?? 0), 0));
  const avgLevel = createMemo(() => Math.round(state.values.reduce((s, v) => s + v.level, 0) / state.values.length));
  return (
    <Form class="form" onFormSubmit={() => {}}>
      <div class="summary">
        Filled {filled()}/{state.values.length} · Total quantity {total()} · Avg level <span id="avg-level">{avgLevel()}</span> · Last edit:{' '}
        <span id="last-name">{state.values[last()].name}</span> / <span id="last-level">{state.values[last()].level}</span> /{' '}
        <span id="last-plan">{state.values[last()].plan}</span>
      </div>
      <Tabs.Root defaultValue="general">
        <Tabs.List class="tabs-list">
          <For each={TABS}>
            {(t) => (
              <Tabs.Tab value={t} class="tab">
                {t}
              </Tabs.Tab>
            )}
          </For>
          <Tabs.Indicator class="tab-indicator" />
        </Tabs.List>
        <For each={TABS}>
          {(t, ti) => (
            <Tabs.Panel value={t} class="panel" data-panel={t}>
              <For each={state.values.slice(ti() * n, ti() * n + n)}>
                {(v, i) => <Section index={ti() * n + i()} v={v} update={update} />}
              </For>
            </Tabs.Panel>
          )}
        </For>
      </Tabs.Root>
      <button type="submit" class="btn submit">
        Save
      </button>
    </Form>
  );
}
