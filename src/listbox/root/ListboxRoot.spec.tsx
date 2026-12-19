// Port of packages/react/src/listbox/root/ListboxRoot.spec.tsx (type test, checked by `tsc --noEmit`)
// Solid: `React.useState` becomes `createSignal`, whose setter is passed through an arrow (a Solid
// setter also takes an updater function, so it isn't a value callback). `expectType` is a local
// stand-in for the one in '#test-utils'.
import { createSignal } from 'solid-js';
import { ListboxPreview as Listbox } from '..';

function expectType<Expected, Actual extends Expected>(value: Actual): void {
  void value;
}

// Single selection takes and emits a single value.
<Listbox.Root
  defaultValue="a"
  onValueChange={(value) => {
    expectType<string | null, typeof value>(value);
  }}
/>;

// @ts-expect-error -- single selection doesn't accept an array
<Listbox.Root defaultValue={['a']} />;

// Multiple selection takes and emits an array.
<Listbox.Root
  multiple
  defaultValue={['a']}
  onValueChange={(value) => {
    expectType<string[], typeof value>(value);
  }}
/>;

// @ts-expect-error -- multiple selection doesn't accept a single value
<Listbox.Root multiple defaultValue="a" />;

function ControlledSingle() {
  const [value, setValue] = createSignal<string | null>('a');
  return <Listbox.Root value={value()} onValueChange={(next) => setValue(() => next)} />;
}

function ControlledMultiple() {
  const [value, setValue] = createSignal<string[]>([]);
  return <Listbox.Root multiple value={value()} onValueChange={(next) => setValue(next)} />;
}

// `multiple="opt-in"` also takes and emits an array.
<Listbox.Root
  multiple="opt-in"
  defaultValue={['a']}
  onValueChange={(value) => {
    expectType<string[], typeof value>(value);
  }}
/>;

// @ts-expect-error -- `multiple="opt-in"` doesn't accept a single value
<Listbox.Root multiple="opt-in" defaultValue="a" />;
<Listbox.Root<string>
  onItemHighlighted={(itemValue, eventDetails) => {
    expectType<string | null | undefined, typeof itemValue>(itemValue);
    expectType<number, typeof eventDetails.index>(eventDetails.index);
    if (eventDetails.reason === 'keyboard') {
      expectType<KeyboardEvent, typeof eventDetails.event>(eventDetails.event);
    }
  }}
/>;

// @ts-expect-error -- Listbox doesn't take part in form submission
<Listbox.Root name="fruit" />;

// @ts-expect-error -- focus doesn't wrap, following the APG listbox pattern
<Listbox.Root loopFocus />;

// @ts-expect-error -- use the Item's `label` prop to override the typeahead text
<Listbox.ItemText />;

// @ts-expect-error -- set the id on `Listbox.List`, which renders the listbox element
<Listbox.Root id="artists" />;

// @ts-expect-error -- every item is rendered as a `Listbox.Item`
<Listbox.Root items={['a', 'b']} />;

// @ts-expect-error -- the list takes elements, not a function
<Listbox.List>{(item: string) => <Listbox.Item value={item} />}</Listbox.List>;

// A state setter of the value type fits.
// An item needs a value.
// @ts-expect-error -- `value` is required
<Listbox.Item />;
<Listbox.Item value={null} />;
