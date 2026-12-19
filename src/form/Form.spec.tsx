// Port of packages/react/src/form/Form.spec.tsx (type test, checked by `tsc --noEmit`)
import { Form } from '.';

// Solid: local stand-in for `expectType` from '#test-utils'.
function expectType<Expected, Actual extends Expected>(value: Actual): void {
  void value;
}

interface Values {
  name: string;
  age: number;
}

<Form<Values>
  onFormSubmit={(values) => {
    expectType<string, typeof values.name>(values.name);
    expectType<number, typeof values.age>(values.age);
    // @ts-expect-error The inferred form values contain name and age, not email.
    values.email.startsWith('a');
  }}
/>;

// `Form` exposes the native `<form>` props in its `render` callback.
// Solid: the attribute is `novalidate`.
<Form
  render={(props) => {
    expectType<boolean | '' | undefined, typeof props.novalidate>(props.novalidate);
    return <form {...props} />;
  }}
/>;
