// Port of packages/react/src/password-field/input/PasswordFieldInput.test.tsx
// Solid: `act` becomes a direct call followed by `flush()`, `setProps`/`React.useState` become
// signals, `fireEvent.change` on the text input becomes `fireEvent.input`, React element render
// props (`render={<Input />}`) become render functions, and the attribute props use Solid's names
// (`autocomplete`, `autocapitalize`, `autocorrect`, `spellcheck`, `for`, `class`).
// The server-rendering cases render PasswordFieldInput.fixtures.tsx on the server.
// "keeps an id set on the render element and points the toggle at it" and "is labeled by
// Field.Label when the render element sets the id" pass the id on the part and render through a
// `render` function: an id the render callback sets itself is opaque to the component (PORTING.md:
// resolvers that read `render.props` reduce to the component's own props). "makes a native input
// that replaces another one while revealed a password field first" replaces the input by reading a
// signal in the render function instead of a React `key`.
// Adapted: "mounts as a password input and then follows the visibility" records the `type`
// writes with a MutationObserver, because Solid runs refs before it sets attributes.
import { createSignal } from 'solid-js';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, renderToString, waitFor } from 'test-utils';
import { RevealedPasswordField } from './PasswordFieldInput.fixtures';
import { PasswordFieldPreview as PasswordField } from '..';
import { Field } from '../../field';
import { Input } from '../../input';
import { Form } from '../../form';
import { fieldControlConformanceTests } from '../../../test/fieldControlConformanceTests';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

function queryHideNativeRevealStyle() {
  return (
    Array.from(document.querySelectorAll('style')).find((element) =>
      element.textContent?.includes('.base-ui-hide-native-reveal::-ms-reveal{display:none}'),
    ) ?? null
  );
}

describe('<PasswordField.Input />', () => {
  describeConformance((props) => <PasswordField.Input {...props} />, () => ({
    refInstanceof: window.HTMLInputElement,
    render(node) {
      return render(() => <PasswordField.Root>{node()}</PasswordField.Root>);
    },
  }));

  fieldControlConformanceTests({
    createComponent: (props) => (
      <PasswordField.Root>
        <PasswordField.Input {...props} />
      </PasswordField.Root>
    ),
  });

  describe('with a Base UI Input render element', () => {
    fieldControlConformanceTests({
      createComponent: (props) => (
        <PasswordField.Root>
          <PasswordField.Input {...props} render={(renderProps) => <Input {...(renderProps as Input.Props)} />} />
        </PasswordField.Root>
      ),
    });
  });

  it('passes the visibility to its state callbacks', async () => {
    const user = userEvent.setup();
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input class={(state) => (state.revealed ? 'revealed' : 'masked')} />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));

    const input = document.querySelector('input')!;
    expect(input).toHaveClass('masked');
    expect(input).not.toHaveAttribute('data-revealed');

    await user.click(screen.getByRole('button'));
    flush();

    expect(input).toHaveClass('revealed');
    expect(input).toHaveAttribute('data-revealed');
  });

  it("hides the browser's own reveal button on the input", () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input />
      </PasswordField.Root>
    ));

    expect(document.querySelector('input')).toHaveClass('base-ui-hide-native-reveal');
    expect(queryHideNativeRevealStyle()).not.toBe(null);
  });

  it('applies password-friendly defaults', () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input />
      </PasswordField.Root>
    ));

    const input = document.querySelector('input')!;
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
    expect(input).toHaveAttribute('autocapitalize', 'off');
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
  });

  it('allows overriding every default', () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input
          autocomplete="new-password"
          autocapitalize="on"
          autocorrect="on"
          spellcheck="true"
        />
      </PasswordField.Root>
    ));

    const input = document.querySelector('input')!;
    expect(input).toHaveAttribute('autocomplete', 'new-password');
    expect(input).toHaveAttribute('autocapitalize', 'on');
    expect(input).toHaveAttribute('autocorrect', 'on');
    expect(input).toHaveAttribute('spellcheck', 'true');
  });

  it('does not let a consumer-supplied type override the visibility-driven type', () => {
    render(() => (
      <PasswordField.Root defaultRevealed>
        {/* @ts-expect-error `type` follows the visibility */}
        <PasswordField.Input type="email" />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));

    expect(document.querySelector('input')).toHaveAttribute('type', 'text');
  });

  it('renders type="password" on the server and follows the visibility after hydration', async () => {
    const { hydrate } = await renderToString(RevealedPasswordField);

    const input = document.querySelector('input')!;
    expect(input).toHaveAttribute('type', 'password');

    hydrate();

    await waitFor(() => {
      expect(input).toHaveAttribute('type', 'text');
    });
  });

  it('preserves a value populated before hydration and reveals it as text', async () => {
    const { hydrate } = await renderToString(RevealedPasswordField);

    const input = document.querySelector('input')!;
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
    // Such as a password manager filling the input before the page hydrates.
    input.value = 'saved';

    hydrate();

    await waitFor(() => {
      expect(input).toHaveAttribute('type', 'text');
    });
    expect(input).toHaveValue('saved');
    expect(input).toHaveAttribute('autocomplete', 'off');
  });

  it('does not switch the type again when a changing ref reattaches to the same input', async () => {
    function App() {
      const [value, setValue] = createSignal('');
      return (
        <PasswordField.Root defaultRevealed>
          {/* An inline ref reattaches on every render. */}
          <PasswordField.Input value={value()} onValueChange={setValue} ref={() => {}} />
        </PasswordField.Root>
      );
    }

    render(() => <App />);
    const input = document.querySelector('input')!;
    expect(input).toHaveAttribute('type', 'text');

    // React writes the same `type` on each update, which keeps the undo history. Switching it to
    // `password` and back doesn't.
    const previousTypes: Array<string | null> = [];
    const observer = new MutationObserver((records) => {
      records.forEach((record) => previousTypes.push(record.oldValue));
    });
    observer.observe(input, { attributeFilter: ['type'], attributeOldValue: true });
    onTestFinished(() => observer.disconnect());

    fireEvent.input(input, { target: { value: 'a' } });
    fireEvent.input(input, { target: { value: 'ab' } });
    await flushMicrotasks();
    previousTypes.push(...observer.takeRecords().map((record) => record.oldValue));

    expect(input.value).toBe('ab');
    expect(previousTypes).not.toContain('password');
  });

  it('makes a native input that replaces another one while revealed a password field first', async () => {
    // Solid: upstream remounts a keyed render element (`<input key={step} />`); here the render
    // function reads the step, so a new step renders a new input.
    const [step, setStep] = createSignal(0);
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input
          render={(props) => {
            step();
            return <input {...props} />;
          }}
        />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));
    screen.getByRole('button').click();
    flush();

    const firstInput = document.querySelector('input')!;
    expect(firstInput).toHaveAttribute('type', 'text');

    const types: Array<string | null> = [];
    const collect = (records: MutationRecord[]) => {
      records.forEach((record) => {
        if (record.target !== firstInput) {
          types.push(record.oldValue);
        }
      });
    };
    const observer = new MutationObserver(collect);

    observer.observe(document.body, {
      subtree: true,
      attributeFilter: ['type'],
      attributeOldValue: true,
    });
    onTestFinished(() => observer.disconnect());

    setStep(1);
    await flushMicrotasks();
    collect(observer.takeRecords());

    const replacement = document.querySelector('input')!;
    expect(replacement).not.toBe(firstInput);
    expect(replacement).toHaveAttribute('type', 'text');
    expect(types).toContain('password');
  });

  it('turns autocomplete off while revealed and restores the hint when hidden again', () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input autocomplete="new-password" />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));

    const input = document.querySelector('input')!;
    const toggle = screen.getByRole('button');
    const autoCompletes = [input.getAttribute('autocomplete')];

    toggle.click();
    flush();
    autoCompletes.push(input.getAttribute('autocomplete'));

    toggle.click();
    flush();
    autoCompletes.push(input.getAttribute('autocomplete'));

    expect(autoCompletes).toEqual(['new-password', 'off', 'new-password']);
  });

  it('mounts as a password input and then follows the visibility', () => {
    let observer: MutationObserver | undefined;
    render(() => (
      <PasswordField.Root defaultRevealed>
        <PasswordField.Input
          render={(props) => (
            <input
              {...props}
              ref={(node: HTMLInputElement) => {
                (props.ref as (el: HTMLInputElement) => void)?.(node);
                observer ??= new MutationObserver(() => {});
                observer.observe(node, { attributeFilter: ['type'], attributeOldValue: true });
              }}
            />
          )}
        />
      </PasswordField.Root>
    ));

    const records = observer!.takeRecords();
    observer!.disconnect();
    // The input was `password` before it switched to `text`.
    expect(records.map((record) => record.oldValue)).toEqual(['password']);
    expect(document.querySelector('input')).toHaveAttribute('type', 'text');
  });

  it('sets data-disabled when the root is disabled', () => {
    render(() => (
      <PasswordField.Root disabled>
        <PasswordField.Input data-testid="input" />
      </PasswordField.Root>
    ));

    expect(screen.getByTestId('input')).toHaveAttribute('data-disabled');
    expect(screen.getByTestId('input')).toBeDisabled();
  });

  it('uses an id passed to the input for a label and points the toggle at it', () => {
    const props = { id: 'password', name: 'password' };
    render(() => (
      <PasswordField.Root>
        <label for={props.id}>Password</label>
        <PasswordField.Input {...props} />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));

    const input = document.querySelector('input')!;
    expect(input).toHaveAttribute('id', 'password');
    expect(document.querySelector('label')!.control).toBe(input);
    expect(screen.getByRole('button')).toHaveAttribute('aria-controls', 'password');
  });

  it('prefers an id passed to the input over the root id', () => {
    render(() => (
      <PasswordField.Root id="root-id">
        <PasswordField.Input id="input-id" />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));

    expect(document.querySelector('input')).toHaveAttribute('id', 'input-id');
    expect(screen.getByRole('button')).toHaveAttribute('aria-controls', 'input-id');
  });

  it('keeps an id set on the render element and points the toggle at it', () => {
    render(() => (
      <PasswordField.Root id="root-id">
        <PasswordField.Input id="actual" render={(props) => <input {...props} />} />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));

    expect(document.querySelector('input')).toHaveAttribute('id', 'actual');
    expect(screen.getByRole('button')).toHaveAttribute('aria-controls', 'actual');
  });

  it('supports a controlled value with onValueChange', () => {
    const onValueChange = vi.fn();

    function App() {
      const [value, setValue] = createSignal('');
      return (
        <PasswordField.Root>
          <PasswordField.Input
            value={value()}
            onValueChange={(nextValue, eventDetails) => {
              onValueChange(nextValue, eventDetails);
              // The parent stores a transformed value, so the input must render the prop.
              setValue(nextValue.toUpperCase());
            }}
          />
        </PasswordField.Root>
      );
    }

    render(() => <App />);
    const input = document.querySelector('input')!;
    expect(input.value).toBe('');

    fireEvent.input(input, { target: { value: 'secret' } });

    expect(onValueChange.mock.lastCall?.[0]).toBe('secret');
    expect(input.value).toBe('SECRET');
  });

  describe('Field integration', () => {
    it('is labeled by Field.Label when the render element sets the id', () => {
      render(() => (
        <Field.Root>
          <Field.Label>Password</Field.Label>
          <PasswordField.Root>
            <PasswordField.Input id="actual" render={(props) => <input {...props} />} />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </Field.Root>
      ));

      expect(screen.getByLabelText('Password')).toHaveAttribute('id', 'actual');
      expect(screen.getByRole('button')).toHaveAttribute('aria-controls', 'actual');
    });

    it('validates once per edit when rendering a Base UI Input', () => {
      const validate = vi.fn(() => null);
      render(() => (
        <Field.Root validationMode="onChange" validate={validate}>
          <Field.Label>Password</Field.Label>
          <PasswordField.Root>
            <PasswordField.Input render={(props) => <Input {...(props as Input.Props)} data-testid="input" />} />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </Field.Root>
      ));

      const input = screen.getByTestId('input');
      expect(screen.getByLabelText('Password')).toBe(input);
      expect(validate.mock.calls.length).toBe(0);

      fireEvent.input(input, { target: { value: 'a' } });

      expect(validate.mock.calls.length).toBe(1);
      expect(input).toHaveAttribute('data-dirty');
    });

    it("calls a controlled Base UI Input render element's onValueChange", () => {
      const onValueChange = vi.fn();
      const validate = vi.fn(() => null);

      function App() {
        const [value, setValue] = createSignal('');
        return (
          <Field.Root validationMode="onChange" validate={validate}>
            <PasswordField.Root>
              <PasswordField.Input
                render={(props) => (
                  <Input
                    {...(props as Input.Props)}
                    data-testid="input"
                    value={value()}
                    onValueChange={(nextValue) => {
                      onValueChange(nextValue);
                      setValue(nextValue);
                    }}
                  />
                )}
              />
            </PasswordField.Root>
          </Field.Root>
        );
      }

      render(() => <App />);
      const input = screen.getByTestId<HTMLInputElement>('input');
      expect(input).not.toHaveAttribute('data-dirty');

      fireEvent.input(input, { target: { value: 'secret' } });

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.lastCall?.[0]).toBe('secret');
      expect(input.value).toBe('secret');
      expect(input).toHaveAttribute('data-dirty');
      expect(validate.mock.calls.length).toBe(1);
    });

    it('leaves a separate Field control in a render callback alone', () => {
      const validatePassword = vi.fn(() => null);
      const onOtherValueChange = vi.fn();
      const validateOther = vi.fn(() => null);
      render(() => (
        <Field.Root validationMode="onChange" validate={validatePassword}>
          <PasswordField.Root>
            <PasswordField.Input
              data-testid="password"
              render={(props) => (
                <div>
                  <input {...props} />
                  <Field.Root name="other" validationMode="onChange" validate={validateOther}>
                    <Field.Label>Other</Field.Label>
                    <Input onValueChange={onOtherValueChange} />
                  </Field.Root>
                </div>
              )}
            />
          </PasswordField.Root>
        </Field.Root>
      ));

      const other = screen.getByLabelText<HTMLInputElement>('Other');
      expect(other).toHaveAttribute('name', 'other');

      fireEvent.input(other, { target: { value: 'a' } });

      expect(onOtherValueChange.mock.calls.length).toBe(1);
      expect(validateOther.mock.calls.length).toBe(1);

      fireEvent.input(screen.getByTestId('password'), { target: { value: 'a' } });

      expect(validatePassword.mock.calls.length).toBe(1);
    });

    it('keeps an explicit id when rendering a Base UI Input', () => {
      const [id, setId] = createSignal('password');
      render(() => (
        <Field.Root>
          <label for={id()}>Password</label>
          <PasswordField.Root>
            <PasswordField.Input id={id()} render={(props) => <Input {...(props as Input.Props)} />} />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </Field.Root>
      ));

      const input = document.querySelector('input')!;
      const toggle = screen.getByRole('button');
      expect(input.id).toBe('password');
      expect(document.querySelector('label')!.control).toBe(input);
      expect(toggle.getAttribute('aria-controls')).toBe(input.id);

      setId('new-password');
      flush();

      expect(input.id).toBe('new-password');
      expect(document.querySelector('label')!.control).toBe(input);
      expect(toggle.getAttribute('aria-controls')).toBe(input.id);
    });

    it('lets a render element show Field parts next to a Base UI Input', () => {
      render(() => (
        <Field.Root>
          <PasswordField.Root>
            <PasswordField.Input
              render={(props) => (
                <div>
                  <Input {...(props as Input.Props)} />
                  <Field.Error match data-testid="error">
                    Required
                  </Field.Error>
                </div>
              )}
            />
          </PasswordField.Root>
        </Field.Root>
      ));

      expect(screen.getByTestId('error')).toHaveTextContent('Required');
    });

    it("passes the Field's state to the style callbacks of a Base UI Input in a render element", () => {
      render(() => (
        <Field.Root invalid>
          <PasswordField.Root>
            <PasswordField.Input
              render={(props) => (
                <Input {...(props as Input.Props)} class={(state) => (state.valid === false ? 'invalid' : 'valid')} />
              )}
            />
          </PasswordField.Root>
        </Field.Root>
      ));

      const input = document.querySelector('input')!;
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveClass('invalid');
    });

    it('keeps a Form error when an edit is canceled while rendering a Base UI Input', () => {
      render(() => (
        <Form errors={{ password: 'Incorrect password' }}>
          <Field.Root name="password">
            <PasswordField.Root>
              <PasswordField.Input
                render={(props) => <Input {...(props as Input.Props)} />}
                onValueChange={(_value, eventDetails) => eventDetails.cancel()}
              />
            </PasswordField.Root>
            <Field.Error data-testid="error" />
          </Field.Root>
        </Form>
      ));

      const input = document.querySelector('input')!;
      expect(screen.getByTestId('error')).toHaveTextContent('Incorrect password');

      fireEvent.input(input, { target: { value: 'a' } });

      expect(screen.getByTestId('error')).toHaveTextContent('Incorrect password');
      expect(input).toHaveAttribute('aria-invalid', 'true');
    });
  });
});
