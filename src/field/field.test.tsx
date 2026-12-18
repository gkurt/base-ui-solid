import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it, vi } from 'vitest';
import { Field } from './index';
import { Form } from '../form';
import { Fieldset } from '../fieldset';
import { Input } from '../input';
import { Switch } from '../switch';

describe('Field', () => {
  it('wires label, description and control ids', () => {
    const { getByText, getByRole } = render(() => (
      <Field.Root name="email">
        <Field.Label>Email</Field.Label>
        <Field.Control />
        <Field.Description>We never share it</Field.Description>
      </Field.Root>
    ));
    const input = getByRole('textbox');
    expect(getByText('Email')).toHaveAttribute('for', input.id);
    expect(input).toHaveAttribute('aria-describedby', getByText('We never share it').id);
    expect(input).toHaveAttribute('name', 'email');
  });

  it('validates on blur with custom validate and shows Field.Error', async () => {
    const { getByRole, queryByText } = render(() => (
      <Field.Root validationMode="onBlur" validate={(v) => (String(v).length < 3 ? 'Too short' : null)}>
        <Field.Control defaultValue="ab" />
        <Field.Error />
      </Field.Root>
    ));
    const input = getByRole('textbox');
    expect(queryByText('Too short')).toBeNull();
    fireEvent.blur(input);
    const error = queryByText('Too short')!;
    expect(error).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('data-invalid');
    expect(input).toHaveAttribute('data-touched');
    expect(input.getAttribute('aria-describedby')).toContain(error.id);
    // Revalidates on change once invalid
    fireEvent.input(input, { target: { value: 'abcd' } });
    await Promise.resolve();
    expect(queryByText('Too short')).toBeNull();
    expect(input).toHaveAttribute('data-valid');
    expect(input).toHaveAttribute('data-dirty');
  });

  it('native constraint validation with match', () => {
    const { getByRole, queryByText } = render(() => (
      <Field.Root validationMode="onBlur">
        <Field.Control required />
        <Field.Error match="valueMissing">Required!</Field.Error>
        <Field.Error match="tooShort">Short!</Field.Error>
      </Field.Root>
    ));
    fireEvent.blur(getByRole('textbox'));
    expect(queryByText('Required!')).toBeInTheDocument();
    expect(queryByText('Short!')).toBeNull();
  });

  it('disabled field and fieldset propagate', () => {
    const { getByRole, getByText } = render(() => (
      <Fieldset.Root disabled>
        <Fieldset.Legend>Legend</Fieldset.Legend>
        <Field.Root>
          <Field.Label>Name</Field.Label>
          <Input />
        </Field.Root>
      </Fieldset.Root>
    ));
    expect(getByRole('textbox')).toBeDisabled();
    expect(getByText('Name')).toHaveAttribute('data-disabled');
    expect(getByRole('group')).toHaveAttribute('aria-labelledby', getByText('Legend').id);
  });

  it('label click activates non-native controls', () => {
    const { getByText, getByRole } = render(() => (
      <Field.Root>
        <Field.Label>Notifications</Field.Label>
        <Switch.Root />
      </Field.Root>
    ));
    fireEvent.click(getByText('Notifications'));
    expect(getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    expect(getByRole('switch')).toHaveAttribute('aria-labelledby', getByText('Notifications').id);
  });
});

describe('Form', () => {
  it('blocks submit when invalid, focuses the first invalid field, then submits values', async () => {
    const onFormSubmit = vi.fn();
    const { getByRole, getAllByRole, queryByText, container } = render(() => (
      <Form onFormSubmit={onFormSubmit}>
        <Field.Root name="a">
          <Field.Control required />
          <Field.Error>A required</Field.Error>
        </Field.Root>
        <Field.Root name="b">
          <Field.Control defaultValue="x" />
        </Field.Root>
        <button type="submit">Go</button>
      </Form>
    ));
    const form = container.querySelector('form')!;
    fireEvent.submit(form);
    expect(onFormSubmit).not.toHaveBeenCalled();
    expect(queryByText('A required')).toBeInTheDocument();
    const [a] = getAllByRole('textbox');
    expect(document.activeElement).toBe(a);
    fireEvent.input(a, { target: { value: 'hello' } });
    await Promise.resolve();
    expect(queryByText('A required')).toBeNull();
    fireEvent.submit(form);
    expect(onFormSubmit).toHaveBeenCalledWith({ a: 'hello', b: 'x' }, expect.anything());
    void getByRole;
  });

  it('shows server errors until the field changes', () => {
    const { getByRole, queryByText } = render(() => (
      <Form errors={{ user: 'Taken' }}>
        <Field.Root name="user">
          <Field.Control defaultValue="bob" />
          <Field.Error />
        </Field.Root>
      </Form>
    ));
    expect(queryByText('Taken')).toBeInTheDocument();
    fireEvent.input(getByRole('textbox'), { target: { value: 'bobby' } });
    expect(queryByText('Taken')).toBeNull();
  });
});
