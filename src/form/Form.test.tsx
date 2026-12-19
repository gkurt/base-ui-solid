// Port of packages/react/src/form/Form.test.tsx
//
// Interactions use `fireEvent` from test-utils (it flushes after each event); React's
// `fireEvent.change` / `user.type` on text inputs become `fireEvent.input`, and `user.tab()`
// becomes `fireEvent.blur`. `user` comes from `userEvent.setup()`. Our Form focuses the first
// invalid field one microtask after an `errors` change (see Form.tsx), so those assertions wait.
// `ReactDOM.createPortal` becomes Solid `<Portal mount>`; keyed `names.map` becomes `<For>`.
// 'targets only the current Strict Mode registration after name, id, and control replacement' keeps
// its steps without StrictMode (no Solid counterpart); `key` remounts become `<Show keyed>`.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, For, Show } from 'solid-js';
import { Portal } from '@solidjs/web';
import { render, screen, fireEvent, flush, waitFor, within } from 'test-utils';
import userEvent from '@testing-library/user-event';
import { Form } from '.';
import { Checkbox } from '../checkbox';
import { Field } from '../field';
import { Fieldset } from '../fieldset';
import { NumberField } from '../number-field';
import { Switch } from '../switch';
import { describeConformance } from '../../test/describeConformance';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

// Like `user.click`: moves focus to the element before clicking it.
function click(element: HTMLElement) {
  element.focus();
  fireEvent.click(element);
}

function type(element: HTMLElement, value: string) {
  fireEvent.input(element, { target: { value } });
}

describe('<Form />', () => {
  describeConformance((props) => <Form {...props} />, () => ({
    refInstanceof: window.HTMLFormElement,
    render,
  }));

  it('does not submit if there are errors', async () => {
    const onSubmit = vi.fn();

    render(() => (
      <Form onSubmit={onSubmit}>
        <Field.Root>
          <Field.Control required />
          <Field.Error data-testid="error" />
        </Field.Root>
        <button>Submit</button>
      </Form>
    ));

    fireEvent.click(screen.getByRole('button'));

    expect(screen.getByTestId('error')).toBeInTheDocument();
    expect(onSubmit.mock.calls.length > 0).toBe(false);
  });

  it('blocks submit and focuses the first invalid field across custom and native validation', async () => {
    const onFormSubmit = vi.fn();
    const select = vi.spyOn(HTMLInputElement.prototype, 'select');

    try {
      render(() => (
        <Form onFormSubmit={onFormSubmit}>
          <Field.Root name="custom" validate={() => 'custom error'}>
            <Field.Control data-testid="custom" />
          </Field.Root>
          <Field.Root name="native">
            <Field.Control data-testid="native" required />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(onFormSubmit).not.toHaveBeenCalled();
      expect(screen.getByTestId('custom')).toHaveFocus();
      expect(select).toHaveBeenCalledTimes(1);
    } finally {
      select.mockRestore();
    }
  });

  it('keeps focusing the first invalid field after a control value changes', async () => {
    const user = userEvent.setup();
    render(() => (
      <Form>
        <Field.Root name="a">
          <Checkbox.Root required data-testid="a" />
        </Field.Root>
        <Field.Root name="b">
          <Checkbox.Root required data-testid="b" />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    const checkboxA = screen.getByTestId('a');
    const submit = screen.getByRole('button', { name: 'Submit' });

    await user.click(submit);
    expect(checkboxA).toHaveFocus();

    // Toggling the checkbox updates its field control registration.
    await user.click(checkboxA);
    await user.click(checkboxA);

    await user.click(submit);
    expect(checkboxA).toHaveFocus();
  });

  it('keeps the registration-order focus fallback stable across disconnected trees', async () => {
    const firstHost = document.createElement('div');
    const secondHost = document.createElement('div');
    const firstContainer = document.createElement('div');
    const secondContainer = document.createElement('div');
    const firstRoot = firstHost.attachShadow({ mode: 'open' });
    const secondRoot = secondHost.attachShadow({ mode: 'open' });
    firstRoot.append(firstContainer);
    secondRoot.append(secondContainer);
    document.body.append(firstHost, secondHost);

    try {
      const { unmount } = render(() => (
        <Form>
          <Portal mount={firstContainer}>
            <Field.Root name="a">
              <Checkbox.Root required data-testid="a" />
            </Field.Root>
          </Portal>
          <Portal mount={secondContainer}>
            <Field.Root name="b">
              <Checkbox.Root required data-testid="b" />
            </Field.Root>
          </Portal>
          <button type="submit">Submit</button>
        </Form>
      ));

      try {
        const checkboxA = within(firstContainer).getByTestId('a');
        const submit = screen.getByRole('button', { name: 'Submit' });
        const form = submit.closest('form');
        if (!form) {
          throw new Error('Expected submit button to be inside a form');
        }

        fireEvent.submit(form);
        expect(firstRoot.activeElement).toBe(checkboxA);

        fireEvent.click(checkboxA);
        fireEvent.click(checkboxA);
        fireEvent.submit(form);

        expect(firstRoot.activeElement).toBe(checkboxA);
      } finally {
        unmount();
      }
    } finally {
      firstHost.remove();
      secondHost.remove();
    }
  });

  it('focuses the first invalid field in document order when keyed fields are reordered', async () => {
    function App() {
      const [names, setNames] = createSignal(['a', 'b']);
      return (
        <>
          <button type="button" onClick={() => setNames(['b', 'a'])}>
            Reorder
          </button>
          <Form>
            <For each={names()}>
              {(name) => (
                <Field.Root name={name}>
                  <Checkbox.Root required data-testid={name} />
                </Field.Root>
              )}
            </For>
            <button type="submit">Submit</button>
          </Form>
        </>
      );
    }

    const user = userEvent.setup();
    render(() => <App />);

    // Keyed reorder moves the DOM nodes without remounting, so the internal
    // registration Map keeps the original order while the DOM order flips.
    await user.click(screen.getByRole('button', { name: 'Reorder' }));

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByTestId('b')).toHaveFocus();
  });

  it('submits when a valid async validator is pending', async () => {
    const onSubmit = vi.fn((event: SubmitEvent) => {
      event.preventDefault();
    });
    const validate = vi.fn(() => new Promise<null>(() => {}));

    render(() => (
      <Form onSubmit={onSubmit}>
        <Field.Root validate={validate}>
          <Field.Control />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(validate).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('re-runs an onBlur cross-field validator on submit', async () => {
    const onFormSubmit = vi.fn();
    const validate = vi.fn((value: unknown, formValues: Form.Values) =>
      value !== formValues.password ? 'Passwords do not match' : null,
    );

    render(() => (
      <Form onFormSubmit={onFormSubmit}>
        <Field.Root name="password" validationMode="onBlur">
          <Field.Control data-testid="password" />
        </Field.Root>
        <Field.Root name="confirmPassword" validationMode="onBlur" validate={validate}>
          <Field.Control data-testid="confirm" />
          <Field.Error data-testid="confirm-error" />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    const password = screen.getByTestId('password');
    const confirm = screen.getByTestId('confirm');

    type(password, 'secret');
    type(confirm, 'typo');
    fireEvent.blur(confirm);

    expect(validate).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('confirm-error')).toHaveTextContent('Passwords do not match');

    type(password, 'typo');
    fireEvent.blur(password);

    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(validate).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('confirm-error')).toBe(null);
    expect(onFormSubmit).toHaveBeenCalledTimes(1);
  });

  it('retires a stale async validation result on the next submit', async () => {
    const onFormSubmit = vi.fn();
    const validate = vi.fn((value: unknown) =>
      Promise.resolve(value === 'bad' ? 'async error' : null),
    );

    render(() => (
      <Form onFormSubmit={onFormSubmit}>
        <Field.Root name="field" validationMode="onSubmit" validate={validate}>
          <Field.Control data-testid="control" defaultValue="bad" />
          <Field.Error data-testid="error" />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    const control = screen.getByTestId('control');
    const submit = screen.getByRole('button', { name: 'Submit' });

    fireEvent.click(submit);

    expect(onFormSubmit).toHaveBeenCalledTimes(1);

    await flushMicrotasks();

    await waitFor(() => {
      expect(screen.getByTestId('error')).toHaveTextContent('async error');
    });

    type(control, 'good');
    fireEvent.click(submit);

    expect(onFormSubmit).toHaveBeenCalledTimes(2);

    expect(screen.queryByTestId('error')).toBe(null);

    await flushMicrotasks();
  });

  it.each([{ validationMode: 'onBlur' as const }, { validationMode: 'onChange' as const }])(
    'blocks submission on a resolved async error in $validationMode mode',
    async ({ validationMode }) => {
      const onFormSubmit = vi.fn();
      const validate = vi.fn((value: unknown) =>
        Promise.resolve(value === 'taken' ? 'Username is taken' : null),
      );

      render(() => (
        <Form onFormSubmit={onFormSubmit}>
          <Field.Root name="username" validationMode={validationMode} validate={validate}>
            <Field.Control data-testid="control" />
            <Field.Error data-testid="error" />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const control = screen.getByTestId('control');

      type(control, 'taken');
      fireEvent.blur(control);
      await flushMicrotasks();

      await waitFor(() => {
        expect(screen.getByTestId('error')).toHaveTextContent('Username is taken');
      });

      fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(onFormSubmit).not.toHaveBeenCalled();
      expect(screen.getByTestId('error')).toHaveTextContent('Username is taken');

      await flushMicrotasks();
    },
  );

  it('does not submit if an unnamed registered field control is invalid', async () => {
    const onSubmit = vi.fn((event: SubmitEvent) => {
      event.preventDefault();
    });

    const user = userEvent.setup();
    render(() => (
      <Form onSubmit={onSubmit}>
        <Field.Root>
          <Switch.Root required />
          <Field.Error data-testid="error" />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    await user.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('switch')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('error')).toBeInTheDocument();
  });

  it('clears invalid state for an unnamed registered field control on change', async () => {
    const onSubmit = vi.fn((event: SubmitEvent) => {
      event.preventDefault();
    });

    const user = userEvent.setup();
    render(() => (
      <Form onSubmit={onSubmit}>
        <Field.Root>
          <Switch.Root required />
          <Field.Error data-testid="error" />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    const submit = screen.getByRole('button', { name: 'Submit' });
    const switchControl = screen.getByRole('switch');

    await user.click(submit);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(switchControl).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('error')).toBeInTheDocument();

    await user.click(switchControl);

    expect(switchControl).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByTestId('error')).toBe(null);

    await user.click(submit);

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('keeps same-name field validity scoped on submit', async () => {
    const onSubmit = vi.fn((event: SubmitEvent) => {
      event.preventDefault();
    });

    const user = userEvent.setup();
    render(() => (
      <Form onSubmit={onSubmit}>
        <Field.Root name="shared">
          <Switch.Root required data-testid="first" />
          <Field.Error data-testid="first-error" />
        </Field.Root>
        <Field.Root name="shared">
          <Switch.Root required defaultChecked data-testid="second" />
          <Field.Error data-testid="second-error" />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    await user.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId('first')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('first-error')).toBeInTheDocument();
    expect(screen.getByTestId('second')).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByTestId('second-error')).toBe(null);
  });

  it('removes the previous registered field id when another control takes over', async () => {
    const onSubmit = vi.fn((event: SubmitEvent) => {
      event.preventDefault();
    });

    const user = userEvent.setup();
    render(() => (
      <Form onSubmit={onSubmit}>
        <Field.Root>
          <Switch.Root required data-testid="first" />
          <Switch.Root required defaultChecked data-testid="second" />
          <Field.Error data-testid="error" />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    const submit = screen.getByRole('button', { name: 'Submit' });

    await user.click(submit);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('error')).toBe(null);
    expect(screen.getByTestId('first')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByTestId('second')).not.toHaveAttribute('aria-invalid');
  });

  it('unmounted fields should be removed from the form', async () => {
    const submitSpy = vi.fn((event: SubmitEvent) => event.preventDefault());
    function App() {
      const [checked, setChecked] = createSignal(true);

      return (
        <Form onSubmit={submitSpy}>
          <Field.Root name="name">
            <Field.Control defaultValue="Alice" />
          </Field.Root>

          <input type="checkbox" checked={checked()} onChange={() => setChecked(!checked())} />

          <Show when={checked()}>
            <Field.Root name="email">
              <Field.Control defaultValue="" required data-testid="email" />
            </Field.Root>
          </Show>

          <button>Submit</button>
        </Form>
      );
    }

    render(() => <App />);

    const submit = screen.getByText('Submit');

    fireEvent.click(submit);
    expect(submitSpy.mock.calls.length).toBe(0);
    expect(screen.getByTestId('email')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(submit);
    expect(submitSpy.mock.calls.length).toBe(1);
  });

  it('excludes disabled fieldset fields from validation and onFormSubmit values', async () => {
    const handleSubmit = vi.fn();

    render(() => (
      <Form onFormSubmit={handleSubmit}>
        <Fieldset.Root disabled>
          <Field.Root name="disabled">
            <Field.Control required data-testid="disabled" />
          </Field.Root>
        </Fieldset.Root>
        <Field.Root name="enabled">
          <Field.Control defaultValue="sent" />
        </Field.Root>
        <button type="submit">Submit</button>
      </Form>
    ));

    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    expect(handleSubmit.mock.lastCall?.[0]).toEqual({ enabled: 'sent' });
    expect(screen.getByTestId('disabled')).not.toHaveAttribute('aria-invalid');
  });

  it('clears invalid UI when a fieldset field becomes disabled', async () => {
    const handleSubmit = vi.fn();

    function App() {
      const [disabled, setDisabled] = createSignal(false);

      return (
        <Form onFormSubmit={handleSubmit}>
          <Fieldset.Root disabled={disabled()}>
            <Field.Root name="disabled">
              <Field.Control required data-testid="control" />
              <Field.Error data-testid="error" />
            </Field.Root>
          </Fieldset.Root>
          <button type="button" onClick={() => setDisabled(true)}>
            Disable
          </button>
          <button type="button" onClick={() => setDisabled(false)}>
            Enable
          </button>
          <button type="submit">Submit</button>
        </Form>
      );
    }

    render(() => <App />);

    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(handleSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId('control')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('error')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Disable' }));

    expect(screen.getByTestId('control')).toBeDisabled();
    expect(screen.getByTestId('control')).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByTestId('error')).toBe(null);

    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    expect(handleSubmit.mock.lastCall?.[0]).toEqual({});

    fireEvent.click(screen.getByRole('button', { name: 'Enable' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('control')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('error')).toBeInTheDocument();
  });

  it('clears invalid attributes when a field control becomes disabled', async () => {
    const handleSubmit = vi.fn();

    function App() {
      const [disabled, setDisabled] = createSignal(false);

      return (
        <Form onFormSubmit={handleSubmit}>
          <Field.Root name="disabled">
            <Field.Control disabled={disabled()} required data-testid="control" />
          </Field.Root>
          <button type="button" onClick={() => setDisabled(true)}>
            Disable
          </button>
          <button type="submit">Submit</button>
        </Form>
      );
    }

    render(() => <App />);

    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(screen.getByTestId('control')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Disable' }));

    expect(screen.getByTestId('control')).toBeDisabled();
    expect(screen.getByTestId('control')).not.toHaveAttribute('aria-invalid');

    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    expect(handleSubmit.mock.lastCall?.[0]).toEqual({});
  });

  it('re-registers field controls when they become enabled again', async () => {
    const handleSubmit = vi.fn();

    function App() {
      const [disabled, setDisabled] = createSignal(false);

      return (
        <Form onFormSubmit={handleSubmit}>
          <Field.Root name="control">
            <Field.Control disabled={disabled()} required data-testid="control" />
          </Field.Root>
          <button type="button" onClick={() => setDisabled(true)}>
            Disable
          </button>
          <button type="button" onClick={() => setDisabled(false)}>
            Enable
          </button>
          <button type="submit">Submit</button>
        </Form>
      );
    }

    render(() => <App />);
    const submit = screen.getByRole('button', { name: 'Submit' });

    fireEvent.click(submit);

    expect(handleSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId('control')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Disable' }));
    fireEvent.click(submit);

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    expect(handleSubmit.mock.lastCall?.[0]).toEqual({});

    fireEvent.click(screen.getByRole('button', { name: 'Enable' }));
    fireEvent.click(submit);

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('control')).toHaveAttribute('aria-invalid', 'true');

    type(screen.getByTestId('control'), 'sent');
    fireEvent.click(submit);

    expect(handleSubmit).toHaveBeenCalledTimes(2);
    expect(handleSubmit.mock.lastCall?.[0]).toEqual({ control: 'sent' });
  });

  describe('prop: errors', () => {
    it('should mark <Field.Control> as invalid and populate <Field.Error>', async () => {
      render(() => (
        <Form errors={{ foo: 'bar' }}>
          <Field.Root name="foo">
            <Field.Control />
            <Field.Error data-testid="error" />
          </Field.Root>
        </Form>
      ));

      expect(screen.getByTestId('error')).toHaveTextContent('bar');
      expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    });

    it('should not mark <Field.Control> as invalid if no error is provided', async () => {
      render(() => (
        <Form>
          <Field.Root name="foo">
            <Field.Control />
            <Field.Error data-testid="error" />
          </Field.Root>
        </Form>
      ));

      expect(screen.queryByTestId('error')).toBe(null);
      expect(screen.getByRole('textbox')).not.toHaveAttribute('aria-invalid');
    });

    it('focuses asynchronously replaced external errors and clears only the changed own property', async () => {
      function App() {
        const [errors, setErrors] = createSignal<Form.Props['errors']>();

        return (
          <Form
            errors={errors()}
            onFormSubmit={() => {
              const nextErrors = Object.create(null) as Record<string, string>;
              nextErrors.first = 'First error';
              nextErrors.second = 'Second error';
              Promise.resolve().then(() => setErrors(nextErrors));
            }}
          >
            <Field.Root name="first">
              <Field.Control data-testid="first" />
              <Field.Error data-testid="first-error" />
            </Field.Root>
            <Field.Root name="second">
              <Field.Control data-testid="second" />
              <Field.Error data-testid="second-error" />
            </Field.Root>
            <button type="submit">Submit</button>
          </Form>
        );
      }

      render(() => <App />);

      fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());
      expect(screen.getByTestId('first-error')).toHaveTextContent('First error');
      expect(screen.getByTestId('second-error')).toHaveTextContent('Second error');

      type(screen.getByTestId('first'), 'a');

      expect(screen.queryByTestId('first-error')).toBe(null);
      expect(screen.getByTestId('second-error')).toHaveTextContent('Second error');
    });

    function App() {
      const [errors, setErrors] = createSignal<Form.Props['errors']>({});

      return (
        <Form
          errors={errors()}
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            const name = formData.get('name') as string;
            const age = formData.get('age') as string;

            setErrors({
              ...(name === '' && { name: 'Name is required' }),
              ...(age === '' && { age: 'Age is required' }),
            });
          }}
        >
          <Field.Root name="name">
            <Field.Control data-testid="name" />
            <Field.Error data-testid="name-error" />
          </Field.Root>
          <Field.Root name="age">
            <Field.Control data-testid="age" />
            <Field.Error data-testid="age-error" />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      );
    }

    it('focuses the first invalid field only on submit', async () => {
      render(() => <App />);

      const submit = screen.getByRole('button');
      const name = screen.getByTestId('name');
      const age = screen.getByTestId('age');

      click(submit);
      await flushMicrotasks();

      expect(name).toHaveFocus();

      type(name, 'John');
      await flushMicrotasks();

      expect(age).not.toHaveFocus();

      click(submit);
      await flushMicrotasks();

      expect(age).toHaveFocus();

      type(age, '42');

      click(submit);
      await flushMicrotasks();

      expect(age).not.toHaveFocus();
    });

    it('does not swap focus immediately on change after two submissions', async () => {
      render(() => <App />);

      const submit = screen.getByRole('button');
      const name = screen.getByTestId('name');
      const age = screen.getByTestId('age');

      click(submit);
      await flushMicrotasks();

      expect(name).toHaveFocus();

      click(submit);
      await flushMicrotasks();

      type(name, 'John');
      await flushMicrotasks();

      expect(age).not.toHaveFocus();
    });

    it('removes errors upon change', async () => {
      render(() => <App />);

      const name = screen.getByTestId('name');
      const age = screen.getByTestId('age');

      fireEvent.click(screen.getByText('Submit'));

      expect(screen.queryByTestId('name-error')).not.toBe(null);
      expect(screen.queryByTestId('age-error')).not.toBe(null);

      type(name, 'John');
      type(age, '42');
      expect(screen.queryByTestId('name-error')).toBe(null);
      expect(screen.queryByTestId('age-error')).toBe(null);
    });

    it('runs field validation on first change after Form error is set', async () => {
      const validateSpy = vi.fn((value: unknown) => {
        if (value === 'abcd') {
          return 'field error';
        }
        return null;
      });

      function Test() {
        const [errors, setErrors] = createSignal<Form.Props['errors']>({});

        return (
          <Form
            errors={errors()}
            onSubmit={(event) => {
              event.preventDefault();
              const formData = new FormData(event.currentTarget);
              const name = formData.get('name') as string;

              if (name === 'abcde') {
                setErrors({ name: 'submit error' });
              } else {
                setErrors({});
              }
            }}
          >
            <Field.Root name="name" validate={validateSpy}>
              <Field.Control data-testid="name" />
              <Field.Error data-testid="name-error" />
            </Field.Root>
            <button type="submit">Submit</button>
          </Form>
        );
      }

      render(() => <Test />);

      const input = screen.getByTestId('name');
      fireEvent.focus(input);
      type(input, 'abcde');
      fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
      expect(screen.queryByTestId('name-error')).not.toBe(null);
      expect(screen.getByTestId('name-error')).toHaveTextContent('submit error');

      validateSpy.mockClear();

      // value changes from 'abcde' to 'abcd'
      type(input, 'abcd');
      expect(validateSpy.mock.calls.length).toBe(1);
      expect(screen.queryByTestId('name-error')).not.toBe(null);
      expect(screen.getByTestId('name-error')).toHaveTextContent('field error');
    });

    it('runs field validation on change when invalid prop is true and validationMode is onChange', async () => {
      const validateSpy = vi.fn(() => 'field error');

      render(() => (
        <Form errors={{ name: 'server error' }}>
          <Field.Root name="name" invalid validate={validateSpy} validationMode="onChange">
            <Field.Control data-testid="name" />
            <Field.Error data-testid="name-error" />
          </Field.Root>
        </Form>
      ));

      const input = screen.getByTestId('name');
      expect(screen.getByTestId('name-error')).toHaveTextContent('server error');

      fireEvent.focus(input);
      type(input, 'a');

      expect(validateSpy.mock.calls.length).toBe(1);
      expect(screen.getByTestId('name-error')).toHaveTextContent('field error');
      expect(input).toHaveAttribute('aria-invalid', 'true');
    });

    it('does not run field validation on change for onBlur mode when invalid prop is true', async () => {
      const validateSpy = vi.fn(() => 'field error');

      render(() => (
        <Form errors={{ name: 'server error' }}>
          <Field.Root name="name" invalid validate={validateSpy} validationMode="onBlur">
            <Field.Control data-testid="name" />
            <Field.Error data-testid="name-error" />
          </Field.Root>
        </Form>
      ));

      const input = screen.getByTestId('name');
      expect(screen.getByTestId('name-error')).toHaveTextContent('server error');

      fireEvent.focus(input);
      type(input, 'a');
      expect(validateSpy.mock.calls.length).toBe(0);
      expect(screen.queryByTestId('name-error')).toBe(null);

      fireEvent.blur(input);
      expect(validateSpy.mock.calls.length).toBe(1);
      expect(screen.getByTestId('name-error')).toHaveTextContent('field error');
    });

      it('removes errors for every field that changes within a single commit', async () => {
        const errors = { a: 'A error', b: 'B error', c: 'C error' };

        function MultiChangeApp() {
          const [a, setA] = createSignal(false);
          const [b, setB] = createSignal(false);
          const [c, setC] = createSignal(false);

          return (
            <Form errors={errors}>
              <Field.Root name="a">
                <Switch.Root checked={a()} onCheckedChange={setA} />
                <Field.Error data-testid="a-error" />
              </Field.Root>
              <Field.Root name="b">
                <Switch.Root checked={b()} onCheckedChange={setB} />
                <Field.Error data-testid="b-error" />
              </Field.Root>
              <Field.Root name="c">
                <Switch.Root checked={c()} onCheckedChange={setC} />
                <Field.Error data-testid="c-error" />
              </Field.Root>
              <button
                type="button"
                onClick={() => {
                  setA(true);
                  setB(true);
                }}
              >
                Change both
              </button>
            </Form>
          );
        }

        render(() => <MultiChangeApp />);

        expect(screen.queryByTestId('a-error')).not.toBe(null);
        expect(screen.queryByTestId('b-error')).not.toBe(null);
        expect(screen.queryByTestId('c-error')).not.toBe(null);

        fireEvent.click(screen.getByText('Change both'));

        expect(screen.queryByTestId('a-error')).toBe(null);
        expect(screen.queryByTestId('b-error')).toBe(null);
        expect(screen.queryByTestId('c-error')).not.toBe(null);
      });
  });

  describe('prop: onFormSubmit', () => {
    it('runs when the form is submitted', async () => {
      const submitSpy = vi.fn((formValues, eventDetails) => ({ formValues, eventDetails }));

      render(() => (
        <Form onFormSubmit={submitSpy}>
          <Field.Root name="username">
            <Field.Control defaultValue="alice132" />
          </Field.Root>
          <Field.Root name="quantity">
            <NumberField.Root defaultValue={5}>
              <NumberField.Input />
            </NumberField.Root>
          </Field.Root>
          <button type="submit">submit</button>
        </Form>
      ));

      fireEvent.click(screen.getByText('submit'));

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value.formValues).toEqual({
        username: 'alice132',
        quantity: 5,
      });
      expect(submitSpy.mock.results.at(-1)?.value.eventDetails.event.defaultPrevented).toBe(true);
    });

    it('does not run when the form is invalid', async () => {
      const submitSpy = vi.fn();

      render(() => (
        <Form onFormSubmit={submitSpy}>
          <Field.Root name="username">
            <Field.Control defaultValue="" required />
            <Field.Error data-testid="error" />
          </Field.Root>
          <button type="submit">submit</button>
        </Form>
      ));
      expect(screen.queryByTestId('error')).toBe(null);
      fireEvent.click(screen.getByText('submit'));
      expect(submitSpy.mock.calls.length).toBe(0);
      expect(screen.queryByTestId('error')).not.toBe(null);
    });
  });

  it('does not submit when invalid prop remains true even if validate returns null', async () => {
    const submitSpy = vi.fn();
    const validateSpy = vi.fn(() => null);

    render(() => (
      <Form onSubmit={submitSpy}>
        <Field.Root name="name" invalid validate={validateSpy} validationMode="onChange">
          <Field.Control data-testid="name" />
          <Field.Error data-testid="name-error" />
        </Field.Root>
        <button type="submit">submit</button>
      </Form>
    ));

    const input = screen.getByTestId('name');
    fireEvent.focus(input);
    type(input, 'o');

    expect(validateSpy.mock.calls.length).toBe(1);

    fireEvent.click(screen.getByText('submit'));

    expect(submitSpy.mock.calls.length).toBe(0);
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  // Solid: the attribute is `novalidate`.
  describe('prop: noValidate', () => {
    it('should disable native validation if set to true (default)', async () => {
      render(() => <Form data-testid="form" />);
      expect(screen.getByTestId('form')).toHaveAttribute('novalidate');
    });

    it('should enable native validation if set to false', async () => {
      render(() => <Form novalidate={false} data-testid="form" />);
      expect(screen.getByTestId('form')).not.toHaveAttribute('novalidate');
    });
  });

  describe('prop: actionsRef', () => {
    it('validates the form when the `validate` method is called', async () => {
      const actionsRef: { current: Form.Actions | null } = { current: null };
      render(() => (
        <div>
          <Form actionsRef={actionsRef}>
            <Field.Root name="username">
              <Field.Control defaultValue="" required />
              <Field.Error data-testid="error" />
            </Field.Root>
            <Field.Root name="quantity" validate={() => 'error'}>
              <NumberField.Root defaultValue={5}>
                <NumberField.Input />
              </NumberField.Root>
              <Field.Error data-testid="error" />
            </Field.Root>
            <button type="submit">submit</button>
          </Form>
          <button type="button" onClick={() => actionsRef.current?.validate()}>
            validate
          </button>
        </div>
      ));

      expect(screen.queryByTestId('error')).toBe(null);

      fireEvent.click(screen.getByText('validate'));

      expect(screen.queryAllByTestId('error').length).toBe(2);
    });

    it('validates a field when the `validate` method is called with the field name', async () => {
      const actionsRef: { current: Form.Actions | null } = { current: null };
      render(() => (
        <div>
          <Form actionsRef={actionsRef}>
            <Field.Root name="username">
              <Field.Control defaultValue="" required />
              <Field.Error data-testid="error" />
            </Field.Root>
            <Field.Root name="quantity" validate={() => 'number field error'}>
              <NumberField.Root defaultValue={5}>
                <NumberField.Input />
              </NumberField.Root>
              <Field.Error data-testid="error" />
            </Field.Root>
            <button type="submit">submit</button>
          </Form>
          <button type="button" onClick={() => actionsRef.current?.validate('quantity')}>
            validate
          </button>
        </div>
      ));

      expect(screen.queryByTestId('error')).toBe(null);

      fireEvent.click(screen.getByText('validate'));

      expect(screen.queryByTestId('error')).toHaveTextContent('number field error');
    });

    // Solid: there is no StrictMode double-mount; the case runs once with the same steps.
    it('targets only the current Strict Mode registration after name, id, and control replacement', async () => {
      const initialValidate = vi.fn(() => null);
      const renamedValidate = vi.fn(() => null);
      const replacementValidate = vi.fn(() => null);

      function App() {
        const actionsRef: { current: Form.Actions | null } = { current: null };
        const [step, setStep] = createSignal(0);
        const visible = () => step() !== 2;
        const name = () => (step() === 0 ? 'initial' : 'current');
        const validate = () => {
          if (step() === 1) {
            return renamedValidate;
          }
          if (step() > 1) {
            return replacementValidate;
          }
          return initialValidate;
        };

        return (
          <>
            <Form actionsRef={actionsRef}>
              {/* Solid: `key={step}` remount becomes a keyed Show. */}
              <Show when={visible() ? { step: step() } : false} keyed>
                {(current) => (
                  <Field.Root name={name()} validate={validate()}>
                    <Field.Control id={`control-${current.step}`} />
                  </Field.Root>
                )}
              </Show>
            </Form>
            <button type="button" onClick={() => setStep(1)}>
              Rename
            </button>
            <button type="button" onClick={() => setStep(2)}>
              Unmount
            </button>
            <button type="button" onClick={() => setStep(3)}>
              Replace
            </button>
            <button type="button" onClick={() => actionsRef.current?.validate('initial')}>
              Validate initial
            </button>
            <button type="button" onClick={() => actionsRef.current?.validate('current')}>
              Validate current
            </button>
          </>
        );
      }

      render(() => <App />);

      fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
      fireEvent.click(screen.getByRole('button', { name: 'Validate initial' }));
      fireEvent.click(screen.getByRole('button', { name: 'Validate current' }));

      expect(initialValidate).not.toHaveBeenCalled();
      expect(renamedValidate).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Unmount' }));
      fireEvent.click(screen.getByRole('button', { name: 'Validate current' }));
      expect(renamedValidate).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
      fireEvent.click(screen.getByRole('button', { name: 'Validate current' }));

      expect(replacementValidate).toHaveBeenCalledTimes(1);
    });
  });
});
