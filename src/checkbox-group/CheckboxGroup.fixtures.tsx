// Solid-only: server-rendered components for CheckboxGroup.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { CheckboxGroup } from '.';
import { Checkbox } from '../checkbox';
import { Field } from '../field';

function checkboxProps(nativeButton: boolean) {
  return { nativeButton, render: nativeButton ? ('button' as const) : undefined };
}

export function SharedFieldRootGroup(props: { nativeButton: boolean }) {
  return (
    <Field.Root name="apples">
      <Field.Label>Apples</Field.Label>
      <CheckboxGroup allValues={['fuji', 'gala']}>
        <Checkbox.Root parent data-testid="parent" {...checkboxProps(props.nativeButton)} />
        <Checkbox.Root value="fuji" data-testid="fuji" {...checkboxProps(props.nativeButton)} />
        <Checkbox.Root value="gala" data-testid="gala" {...checkboxProps(props.nativeButton)} />
      </CheckboxGroup>
    </Field.Root>
  );
}

export function GroupedFieldItem(props: { nativeButton: boolean; parent: boolean }) {
  return (
    <Field.Root name="apple">
      <CheckboxGroup allValues={['fuji']}>
        <Field.Item>
          <Field.Label data-testid="label">Fuji</Field.Label>
          <Checkbox.Root
            parent={props.parent}
            value={props.parent ? undefined : 'fuji'}
            {...checkboxProps(props.nativeButton)}
          />
        </Field.Item>
      </CheckboxGroup>
    </Field.Root>
  );
}

export function ParentAndChildItems(props: { nativeButton: boolean }) {
  return (
    <Field.Root name="apple">
      <CheckboxGroup allValues={['fuji']}>
        <Field.Item>
          <Field.Label data-testid="label">All</Field.Label>
          <Checkbox.Root parent data-testid="parent" {...checkboxProps(props.nativeButton)} />
        </Field.Item>
        <Field.Item>
          <Field.Label data-testid="label">Fuji</Field.Label>
          <Checkbox.Root value="fuji" data-testid="fuji" {...checkboxProps(props.nativeButton)} />
        </Field.Item>
      </CheckboxGroup>
    </Field.Root>
  );
}
