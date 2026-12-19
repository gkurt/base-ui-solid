// Port of packages/react/src/radio-group/RadioGroup.spec.tsx (type test, checked by `tsc --noEmit`)
import { RadioGroup } from '.';

// Solid: local stand-in for `expectType` from '#test-utils'.
function expectType<Expected, Actual extends Expected>(value: Actual): void {
  void value;
}

const values = ['a', 'b', 'c'];

<RadioGroup
  value={values[0]}
  onValueChange={(value) => {
    expectType<string, typeof value>(value);
  }}
/>;

const narrowedValues = ['a', 'b', 'c'] as const;
type NarrowedValue = (typeof narrowedValues)[number];
const narrowedIndex: number = 0;
const narrowedValue = narrowedValues[narrowedIndex];

<RadioGroup
  value={narrowedValue}
  onValueChange={(value) => {
    expectType<NarrowedValue, typeof value>(value);
  }}
/>;

<RadioGroup
  defaultValue={narrowedValue}
  onValueChange={(value) => {
    expectType<NarrowedValue, typeof value>(value);
  }}
/>;

<RadioGroup<NarrowedValue>
  value={narrowedValue}
  onValueChange={(value) => {
    expectType<NarrowedValue, typeof value>(value);
  }}
/>;

<RadioGroup<string | null>
  onValueChange={(value) => {
    expectType<string | null, typeof value>(value);
  }}
/>;

<RadioGroup
  value={null}
  onValueChange={(value) => {
    expectType<null, typeof value>(value);
  }}
/>;

<RadioGroup
  defaultValue={null}
  onValueChange={(value) => {
    expectType<null, typeof value>(value);
  }}
/>;
