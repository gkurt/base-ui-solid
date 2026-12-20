import * as React from 'react';
import { Form } from '@base-ui/react/form';
import { Field } from '@base-ui/react/field';
import { Fieldset } from '@base-ui/react/fieldset';
import { Input } from '@base-ui/react/input';
import { NumberField } from '@base-ui/react/number-field';
import { RadioGroup } from '@base-ui/react/radio-group';
import { Radio } from '@base-ui/react/radio';
import { CheckboxGroup } from '@base-ui/react/checkbox-group';
import { Checkbox } from '@base-ui/react/checkbox';
import { Switch } from '@base-ui/react/switch';
import { Slider } from '@base-ui/react/slider';
import { Tabs } from '@base-ui/react/tabs';
import { FEATURES, makeSections, PLANS, type SectionValues } from '../../shared/data';

type Update = (index: number, patch: Partial<SectionValues>) => void;

// Optimized React: form state lives at the top (so the summary can read it), sections are memoized
// and get a stable updater, so a keystroke re-renders the form shell, the summary and one section.
const Section = React.memo(function Section({ index, v, update }: { index: number; v: SectionValues; update: Update }) {
  return (
    <Fieldset.Root className="section" data-section={index}>
      <Fieldset.Legend className="legend">Section {index + 1}</Fieldset.Legend>
      <Field.Root name={`name-${index}`} className="field">
        <Field.Label className="label">Name</Field.Label>
        <Input className="input" required value={v.name} onValueChange={(name) => update(index, { name })} />
        <Field.Error className="error" match="valueMissing">
          Name is required
        </Field.Error>
      </Field.Root>
      <Field.Root name={`qty-${index}`} className="field">
        <Field.Label className="label">Quantity</Field.Label>
        <NumberField.Root value={v.quantity} onValueChange={(quantity) => update(index, { quantity })} min={0}>
          <NumberField.Group className="num-group">
            <NumberField.Decrement className="num-btn">−</NumberField.Decrement>
            <NumberField.Input className="num-input" />
            <NumberField.Increment className="num-btn">+</NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
      </Field.Root>
      <RadioGroup className="hrow" value={v.plan} onValueChange={(plan) => update(index, { plan: plan as string })} aria-label="Plan">
        {PLANS.map((p) => (
          <label key={p} className="hrow">
            <Radio.Root value={p} className="radio" data-plan={p}>
              <Radio.Indicator className="radio-dot" />
            </Radio.Root>
            {p}
          </label>
        ))}
      </RadioGroup>
      <CheckboxGroup className="hrow" value={v.features} onValueChange={(features) => update(index, { features })} aria-label="Features">
        {FEATURES.map((f) => (
          <label key={f} className="hrow">
            <Checkbox.Root value={f} className="cb">
              <Checkbox.Indicator className="cb-ind">✓</Checkbox.Indicator>
            </Checkbox.Root>
            {f}
          </label>
        ))}
      </CheckboxGroup>
      <label className="hrow">
        <Switch.Root className="switch" checked={v.notify} onCheckedChange={(notify) => update(index, { notify })}>
          <Switch.Thumb className="thumb" />
        </Switch.Root>
        Notify
      </label>
      <Slider.Root className="slider" value={v.level} onValueChange={(level) => update(index, { level: level as number })}>
        <Slider.Value className="label slider-value" />
        <Slider.Control className="slider-control">
          <Slider.Track className="slider-track">
            <Slider.Indicator className="slider-indicator" />
            <Slider.Thumb className="slider-thumb" aria-label="Level" />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    </Fieldset.Root>
  );
});

const TABS = ['general', 'billing', 'advanced'];

export function FormScenario({ n = 12 }: { n?: number }) {
  const [values, setValues] = React.useState(() => makeSections(n * TABS.length));
  const [last, setLast] = React.useState(0);
  const update = React.useCallback<Update>((index, patch) => {
    setValues((vs) => vs.map((v, i) => (i === index ? { ...v, ...patch } : v)));
    setLast(index);
  }, []);

  const filled = values.filter((v) => v.name !== '').length;
  const total = values.reduce((s, v) => s + (v.quantity ?? 0), 0);
  const avgLevel = Math.round(values.reduce((s, v) => s + v.level, 0) / values.length);
  return (
    <Form className="form" onFormSubmit={() => {}}>
      <div className="summary">
        Filled {filled}/{values.length} · Total quantity {total} · Avg level <span id="avg-level">{avgLevel}</span> · Last edit:{' '}
        <span id="last-name">{values[last].name}</span> / <span id="last-level">{values[last].level}</span> /{' '}
        <span id="last-plan">{values[last].plan}</span>
      </div>
      <Tabs.Root defaultValue="general">
        <Tabs.List className="tabs-list">
          {TABS.map((t) => (
            <Tabs.Tab key={t} value={t} className="tab">
              {t}
            </Tabs.Tab>
          ))}
          <Tabs.Indicator className="tab-indicator" />
        </Tabs.List>
        {TABS.map((t, ti) => (
          <Tabs.Panel key={t} value={t} className="panel" data-panel={t}>
            {values.slice(ti * n, ti * n + n).map((v, i) => (
              <Section key={ti * n + i} index={ti * n + i} v={v} update={update} />
            ))}
          </Tabs.Panel>
        ))}
      </Tabs.Root>
      <button type="submit" className="btn submit">
        Save
      </button>
    </Form>
  );
}
