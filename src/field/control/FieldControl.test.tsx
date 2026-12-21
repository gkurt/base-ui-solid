// Port of packages/react/src/field/control/FieldControl.test.tsx
//
// React `fireEvent.change` on a text input becomes `fireEvent.input` (Solid binds native events).
// `setProps({ children })` becomes a signal on the changed prop.
//
// Dropped:
// - React render-count cases (Solid components run once, there is nothing to count):
//   'avoids rerendering for uncontrolled input changes',
//   'renders once per keystroke for controlled input changes'.
// 'should sync focused state when autoFocus is used with SSR' renders FieldControl.fixtures.tsx on
// the server.
// FieldControl.spec.tsx (type test for `ref` with a `<textarea>` render element) is not ported:
// `render` takes a tag name or a function here, and `ref` typing follows the JSX props.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { render, renderToString, screen, fireEvent, flush, waitFor } from 'test-utils';
import { AutoFocusField } from './FieldControl.fixtures';
import { Field } from '..';
import { Form } from '../../form';
import { isJSDOM } from '../../base-utils/testUtils';
import { fieldControlConformanceTests } from '../../../test/fieldControlConformanceTests';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

describe('<Field.Control />', () => {
  describeConformance((props) => <Field.Control {...props} />, () => ({
    refInstanceof: window.HTMLInputElement,
    render(node) {
      return render(() => <Field.Root>{node()}</Field.Root>);
    },
  }));

  fieldControlConformanceTests({ createComponent: (props) => <Field.Control {...props} /> });

  it('validates once when changed by the user', () => {
    const validate = vi.fn();

    render(() => (
      <Field.Root validationMode="onChange" validate={validate}>
        <Field.Control />
      </Field.Root>
    ));

    fireEvent.input(screen.getByRole('textbox'), { target: { value: 'a' } });

    expect(validate).toHaveBeenCalledTimes(1);
    expect(validate.mock.lastCall?.[0]).toBe('a');
  });

  it('validates once when a controlled value is changed by the user', () => {
    const validate = vi.fn(() => null);

    function App() {
      const [value, setValue] = createSignal('');
      return (
        <Field.Root validationMode="onChange" validate={validate}>
          <Field.Control value={value()} onValueChange={(v) => setValue(v)} />
        </Field.Root>
      );
    }

    render(() => <App />);

    fireEvent.input(screen.getByRole('textbox'), { target: { value: 'a' } });

    expect(validate).toHaveBeenCalledTimes(1);
  });

  it('clears dirty state when a numeric controlled value returns to its initial value', () => {
    function App() {
      const [value, setValue] = createSignal(5);
      return (
        <Field.Root data-testid="root">
          <Field.Control value={value()} onValueChange={(nextValue) => setValue(Number(nextValue))} />
        </Field.Root>
      );
    }

    render(() => <App />);

    const root = screen.getByTestId('root');
    const control = screen.getByRole('textbox');

    expect(root).not.toHaveAttribute('data-dirty');

    fireEvent.input(control, { target: { value: '56' } });

    expect(root).toHaveAttribute('data-dirty', '');

    fireEvent.input(control, { target: { value: '5' } });

    expect(root).not.toHaveAttribute('data-dirty');
  });

  it('syncs state and validates when the controlled value changes programmatically', () => {
    const validate = vi.fn((_value: unknown) => null);

    function App() {
      const [value, setValue] = createSignal('');
      return (
        <Field.Root data-testid="root" validationMode="onChange" validate={validate}>
          <Field.Control value={value()} onValueChange={(v) => setValue(v)} />
          <button type="button" onClick={() => setValue('external')}>
            set
          </button>
        </Field.Root>
      );
    }

    render(() => <App />);

    fireEvent.click(screen.getByRole('button'));

    const root = screen.getByTestId('root');

    expect(root).toHaveAttribute('data-filled', '');
    expect(root).toHaveAttribute('data-dirty', '');
    expect(validate).toHaveBeenCalledTimes(1);
    expect(validate.mock.lastCall?.[0]).toBe('external');
  });

  it('validates the final controlled value when it is normalized on blur', async () => {
    const validate = vi.fn((value) => (String(value).includes('@') ? null : 'Invalid email'));

    function App() {
      const [value, setValue] = createSignal('');
      return (
        <Field.Root validationMode="onBlur" validate={validate}>
          <Field.Control
            value={value()}
            onValueChange={(v) => setValue(v)}
            onBlur={() => setValue((currentValue) => currentValue.trim())}
          />
          <Field.Error />
        </Field.Root>
      );
    }

    render(() => <App />);

    const control = screen.getByRole('textbox');
    fireEvent.input(control, { target: { value: 'foo ' } });
    fireEvent.blur(control);

    await flushMicrotasks();

    expect(validate.mock.lastCall?.[0]).toBe('foo');
    expect(screen.getByText('Invalid email')).toBeInTheDocument();
  });

  it('keeps the final async validation when a controlled value is normalized on blur', async () => {
    const resolvers: Record<string, (value: string | null) => void> = {};
    const validate = vi.fn(
      (value) =>
        new Promise<string | null>((resolve) => {
          resolvers[String(value)] = resolve;
        }),
    );

    function App() {
      const [value, setValue] = createSignal('');
      return (
        <Field.Root validationMode="onBlur" validate={validate}>
          <Field.Control
            value={value()}
            onValueChange={(v) => setValue(v)}
            onBlur={() => setValue((currentValue) => currentValue.trim())}
          />
          <Field.Error />
        </Field.Root>
      );
    }

    render(() => <App />);

    const control = screen.getByRole('textbox');
    fireEvent.input(control, { target: { value: 'foo ' } });
    fireEvent.blur(control);

    await flushMicrotasks();

    expect(validate).toHaveBeenCalledTimes(2);
    expect(validate.mock.lastCall?.[0]).toBe('foo');

    resolvers.foo('Invalid email');
    await flushMicrotasks();

    expect(screen.getByText('Invalid email')).toBeInTheDocument();

    resolvers['foo ']('Stale error');
    await flushMicrotasks();

    expect(screen.getByText('Invalid email')).toBeInTheDocument();
  });

  it('does not validate when a controlled value is reset to the initial value on blur', async () => {
    function App() {
      const [value, setValue] = createSignal('');
      return (
        <Field.Root validationMode="onBlur">
          <Field.Control
            required
            value={value()}
            onValueChange={(v) => setValue(v)}
            onBlur={() => setValue('')}
          />
          <Field.Error match="valueMissing">Required</Field.Error>
        </Field.Root>
      );
    }

    render(() => <App />);

    const control = screen.getByRole('textbox');
    fireEvent.input(control, { target: { value: 'foo' } });
    fireEvent.blur(control);

    await flushMicrotasks();

    expect(screen.queryByText('Required')).toBe(null);
  });

  it('sets filled state on mount when the control is prefilled', () => {
    render(() => (
      <Field.Root data-testid="root">
        <Field.Control defaultValue="foo" />
      </Field.Root>
    ));

    expect(screen.getByTestId('root')).toHaveAttribute('data-filled', '');
  });

  it('does not set filled state on mount for an empty controlled value', () => {
    render(() => (
      <Field.Root data-testid="root">
        <Field.Control value="" onValueChange={() => {}} />
      </Field.Root>
    ));

    expect(screen.getByTestId('root')).not.toHaveAttribute('data-filled');
  });

  it('clears filled state when a controlled control remounts empty', () => {
    function App() {
      const [empty, setEmpty] = createSignal(false);
      return (
        <Field.Root data-testid="root">
          <Show when={String(empty())} keyed>
            {(_key) => <Field.Control value={empty() ? '' : 'value'} onValueChange={() => {}} />}
          </Show>
          <button type="button" onClick={() => setEmpty(true)}>
            clear
          </button>
        </Field.Root>
      );
    }

    render(() => <App />);

    const root = screen.getByTestId('root');
    expect(root).toHaveAttribute('data-filled', '');

    fireEvent.click(screen.getByRole('button'));

    expect(root).not.toHaveAttribute('data-filled');
  });

  it('clears filled state when an uncontrolled control remounts empty', () => {
    function App() {
      const [empty, setEmpty] = createSignal(false);
      return (
        <Field.Root data-testid="root">
          <Show when={String(empty())} keyed>
            {(_key) => <Field.Control defaultValue={empty() ? '' : 'value'} />}
          </Show>
          <button type="button" onClick={() => setEmpty(true)}>
            clear
          </button>
        </Field.Root>
      );
    }

    render(() => <App />);

    const root = screen.getByTestId('root');
    expect(root).toHaveAttribute('data-filled', '');

    fireEvent.click(screen.getByRole('button'));

    expect(root).not.toHaveAttribute('data-filled');
  });

  it('forwards a changing defaultValue without warning', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const [defaultValue, setDefaultValue] = createSignal('');
      render(() => (
        <Field.Root data-testid="root">
          <Field.Control defaultValue={defaultValue()} />
        </Field.Root>
      ));

      const root = screen.getByTestId('root');
      expect(root).not.toHaveAttribute('data-filled');

      setDefaultValue('value');
      flush();

      expect(screen.getByRole('textbox')).toHaveValue('value');
      expect(root).toHaveAttribute('data-filled', '');
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('keeps filled state from the edited value when defaultValue changes', () => {
    const [defaultValue, setDefaultValue] = createSignal('');
    render(() => (
      <Field.Root data-testid="root">
        <Field.Control defaultValue={defaultValue()} />
      </Field.Root>
    ));

    const root = screen.getByTestId('root');
    const input = screen.getByRole('textbox');
    fireEvent.input(input, { target: { value: 'typed' } });
    expect(root).toHaveAttribute('data-filled', '');

    setDefaultValue('next');
    flush();
    setDefaultValue('');
    flush();

    expect(input).toHaveValue('typed');
    expect(root).toHaveAttribute('data-filled', '');
  });

  it('sets filled state from a controlled value on a custom element', () => {
    render(() => (
      <Field.Root data-testid="root">
        <Field.Control value="value" onValueChange={() => {}} render="div" />
      </Field.Root>
    ));

    expect(screen.getByTestId('root')).toHaveAttribute('data-filled', '');
  });

  it('does not validate when the change is canceled', () => {
    const validate = vi.fn(() => null);

    render(() => (
      <Field.Root validationMode="onChange" validate={validate}>
        <Field.Control onValueChange={(value, details) => details.cancel()} />
      </Field.Root>
    ));

    fireEvent.input(screen.getByRole('textbox'), { target: { value: 'a' } });

    expect(validate).not.toHaveBeenCalled();
  });

  it('does not clear errors or validate when change is prevented', () => {
    const validate = vi.fn();
    const handleValueChange = vi.fn();

    render(() => (
      <Form errors={{ message: 'Server error' }}>
        <Field.Root name="message" validationMode="onChange" validate={validate}>
          <Field.Control onValueChange={handleValueChange} />
          <Field.Error />
        </Field.Root>
      </Form>
    ));

    const control = screen.getByRole<HTMLInputElement>('textbox');
    control.addEventListener('input', (event) => event.preventDefault(), {
      capture: true,
      once: true,
    });
    fireEvent.input(control, { cancelable: true, target: { value: 'a' } });

    expect(handleValueChange).toHaveBeenCalledTimes(1);
    expect(validate).not.toHaveBeenCalled();
    expect(screen.getByText('Server error')).toBeInTheDocument();
  });

  it.skipIf(isJSDOM)('validates once when Enter implicitly submits a form', async () => {
    // Real browser input is needed: implicit form submission on Enter is browser behavior.
    const { userEvent: user } = await import('vitest/browser');
    const validate = vi.fn(() => null);
    const handleSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());

    render(() => (
      <Form onSubmit={handleSubmit}>
        <Field.Root validate={validate}>
          <Field.Control defaultValue="a" />
        </Field.Root>
        <button type="submit">submit</button>
      </Form>
    ));

    const control = screen.getByRole<HTMLInputElement>('textbox');

    await user.type(control, '[Enter]');
    flush();

    expect(validate).toHaveBeenCalledTimes(1);
    expect(handleSubmit).toHaveBeenCalledTimes(1);
  });

  it.skipIf(isJSDOM)('validates when Enter does not implicitly submit the form', async () => {
    // Real browser input is needed: implicit form submission on Enter is browser behavior.
    const { userEvent: user } = await import('vitest/browser');
    const validate = vi.fn(() => null);
    const handleSubmit = vi.fn();

    render(() => (
      <Form onSubmit={handleSubmit}>
        <Field.Root validate={validate}>
          <Field.Control defaultValue="a" />
        </Field.Root>
        <input />
      </Form>
    ));

    const control = screen.getByDisplayValue<HTMLInputElement>('a');

    await user.type(control, '[Enter]');
    flush();

    expect(validate).toHaveBeenCalledTimes(1);
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it.skipIf(isJSDOM)(
    'validates when a disabled submit button blocks implicit submission',
    async () => {
      // Real browser input is needed: implicit form submission on Enter is browser behavior.
      const { userEvent: user } = await import('vitest/browser');
      const validate = vi.fn(() => null);
      const handleSubmit = vi.fn();

      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root validate={validate}>
            <Field.Control defaultValue="a" />
          </Field.Root>
          <button type="submit" disabled>
            submit
          </button>
        </Form>
      ));

      const control = screen.getByRole<HTMLInputElement>('textbox');

      await user.type(control, '[Enter]');
      flush();

      expect(validate).toHaveBeenCalledTimes(1);
      expect(handleSubmit).not.toHaveBeenCalled();
    },
  );

  it('validates the latest value when Enter does not submit the form', async () => {
    const validate = vi.fn((_value: unknown) => null);

    function App() {
      const [value, setValue] = createSignal('a');
      return (
        <Form onKeyDown={() => setValue('')}>
          <Field.Root validate={validate}>
            <Field.Control value={value()} onValueChange={(v) => setValue(v)} />
          </Field.Root>
          <input />
        </Form>
      );
    }

    render(() => <App />);

    const control = screen.getByDisplayValue<HTMLInputElement>('a');
    control.focus();
    flush();
    fireEvent.keyDown(control, { key: 'Enter' });

    await waitFor(() => {
      expect(validate).toHaveBeenCalledTimes(1);
    });

    expect(validate.mock.lastCall?.[0]).toBe('');
  });

  it('validates when Enter is pressed outside a form', () => {
    const validate = vi.fn(() => null);

    render(() => (
      <Field.Root validate={validate}>
        <Field.Control defaultValue="a" />
      </Field.Root>
    ));

    const control = screen.getByRole('textbox');
    control.focus();
    flush();
    fireEvent.keyDown(control, { key: 'Enter' });

    expect(validate).toHaveBeenCalledTimes(1);
  });

  it('shows a required error when a prefilled value is cleared', () => {
    render(() => (
      <Field.Root validationMode="onChange">
        <Field.Control data-testid="control" defaultValue="value" required />
        <Field.Error match="valueMissing">Required</Field.Error>
      </Field.Root>
    ));

    const control = screen.getByTestId('control');

    fireEvent.input(control, { target: { value: '' } });

    expect(control).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Required')).toBeInTheDocument();
  });

  describe('[data-focused]', () => {
    function setup() {
      const [firstMounted, setFirstMounted] = createSignal(true);
      const [firstDisabled, setFirstDisabled] = createSignal(false);
      render(() => (
        <>
          <Field.Root data-testid="root">
            <Field.Label data-testid="label">Name</Field.Label>
            <Show when={firstMounted()}>
              <Field.Control data-testid="first" disabled={firstDisabled()} />
            </Show>
          </Field.Root>
          <button type="button" data-testid="outside" />
        </>
      ));
      return { setFirstMounted, setFirstDisabled };
    }

    it('is removed when the focused control becomes disabled', () => {
      const { setFirstDisabled } = setup();

      const control = screen.getByTestId('first');
      control.focus();
      flush();

      expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');
      expect(control).toHaveAttribute('data-focused', '');

      setFirstDisabled(true);
      flush();

      expect(screen.getByTestId('root')).not.toHaveAttribute('data-focused');
      expect(control).not.toHaveAttribute('data-focused');
      expect(screen.getByTestId('label')).not.toHaveAttribute('data-focused');
    });

    it('is removed when the field root becomes disabled', () => {
      const [disabled, setDisabled] = createSignal(false);
      render(() => (
        <Field.Root data-testid="root" disabled={disabled()}>
          <Field.Control data-testid="control" />
        </Field.Root>
      ));

      screen.getByTestId('control').focus();
      flush();
      expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');

      setDisabled(true);
      flush();

      expect(screen.getByTestId('root')).not.toHaveAttribute('data-focused');
    });

    it('can be re-acquired after the control is re-enabled', () => {
      const { setFirstDisabled } = setup();

      const control = screen.getByTestId('first');
      control.focus();
      flush();
      expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');

      setFirstDisabled(true);
      flush();
      expect(screen.getByTestId('root')).not.toHaveAttribute('data-focused');

      // Browsers move focus off a disabled control; jsdom leaves it as the active element.
      screen.getByTestId('outside').focus();
      flush();

      setFirstDisabled(false);
      flush();
      expect(screen.getByTestId('root')).not.toHaveAttribute('data-focused');

      control.focus();
      flush();
      expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');
    });

    it('is removed when the focused control unmounts', () => {
      const { setFirstMounted } = setup();

      screen.getByTestId('first').focus();
      flush();

      expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');

      setFirstMounted(false);
      flush();

      expect(screen.getByTestId('root')).not.toHaveAttribute('data-focused');
      expect(screen.getByTestId('label')).not.toHaveAttribute('data-focused');
    });
  });

  it.skipIf(isJSDOM)('should sync focused state when autoFocus is used with SSR', async () => {
    const { hydrate } = await renderToString(AutoFocusField);

    const control = screen.getByRole('textbox');
    expect(control).toHaveAttribute('autofocus');

    // Simulate focused by browser before hydration
    control.focus();
    expect(control).toBe(document.activeElement);

    hydrate();

    expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');
    expect(control).toHaveAttribute('data-focused', '');
    expect(screen.getByText('Name')).toHaveAttribute('data-focused', '');
  });

  describe('id', () => {
    it('updates the label association when the control is swapped', () => {
      function App() {
        const [controlKey, setControlKey] = createSignal('a');
        return (
          <>
            <Field.Root>
              <Field.Label data-testid="label">Label</Field.Label>
              <Show when={controlKey()} keyed>
                {(key) => <Field.Control id={key} />}
              </Show>
            </Field.Root>
            <button onClick={() => setControlKey('b')}>swap</button>
          </>
        );
      }

      render(() => <App />);

      expect(screen.getByRole('textbox')).toHaveAttribute('id', 'a');
      expect(screen.getByTestId('label')).toHaveAttribute('for', 'a');

      fireEvent.click(screen.getByRole('button'));

      expect(screen.getByRole('textbox')).toHaveAttribute('id', 'b');
      expect(screen.getByTestId('label')).toHaveAttribute('for', 'b');
    });
  });
});
