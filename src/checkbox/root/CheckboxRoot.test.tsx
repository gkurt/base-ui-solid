// Port of packages/react/src/checkbox/root/CheckboxRoot.test.tsx
// Solid: rendered with `test-utils`; `setProps`/`rerender` become signals, `key` remounts become
// `<Show keyed>`, `act` becomes `flush()`, `render={<button />}` becomes `render="button"`, and
// `onSubmit` handlers read the native `SubmitEvent`. The upstream `skipIf(isJSDOM)` form cases are
// ported: jsdom submits forms and builds `FormData`. The ref and render-function cases stay
// alongside `describeConformance`.
// Dropped (React-only):
// - 'defers an explicit id until hydration but keeps Field.Label associated during SSR'
//   (`renderToString`/hydration).
// - "prefers a render element's `aria-label` over an associated label": `render` is never an
//   element whose props could be read (see `internals/resolveRenderedAriaLabel.ts`).
// - `renderNonStrict` / StrictMode: Solid has no StrictMode, so those cases use `render`; the
//   StrictMode focus-on-mount case is kept as a plain focus-on-mount case.
// - `CheckboxRoot.react17.test.tsx` (React 17 only).
import { expect, vi, describe, it } from 'vitest';
import { createSignal, For, onSettled, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Checkbox } from '..';
import { CheckboxGroup } from '../../checkbox-group';
import { Field } from '../../field';
import { Form } from '../../form';
import { describeConformance } from '../../../test/describeConformance';
import { hiddenInputSizeTests } from '../../../test/hiddenInputSizeTests';

function createFormDataSpy(name: string) {
  return vi.fn((event: SubmitEvent) => {
    event.preventDefault();
    return new FormData(event.currentTarget as HTMLFormElement).get(name);
  });
}

function setup(ui: () => JSX.Element) {
  const user = userEvent.setup();
  const result = render(ui);
  const wrap =
    <A extends unknown[]>(fn: (...args: A) => Promise<void>) =>
    async (...args: A) => {
      await fn(...args);
      flush();
    };
  return {
    ...result,
    user: {
      click: wrap((element: Element) => user.click(element)),
      keyboard: wrap((text: string) => user.keyboard(text)),
    },
  };
}

type User = ReturnType<typeof setup>['user'];

describe('<Checkbox.Root />', () => {
  describeConformance((props) => <Checkbox.Root {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    testRenderPropWith: 'span',
    button: true,
    render,
  }));

  describe('conformance', () => {
    it('renders a span and forwards the ref', () => {
      let element: HTMLElement | undefined;
      render(() => <Checkbox.Root data-testid="root" ref={(el) => (element = el)} />);
      const root = screen.getByTestId('root');
      expect(root.tagName).toBe('SPAN');
      expect(element).toBe(root);
    });

    it('supports a render function and class callback', () => {
      render(() => (
        <Checkbox.Root
          data-testid="root"
          class={(state) => (state.checked ? 'checked' : 'unchecked')}
          render={(props) => <em {...props} />}
        />
      ));
      const root = screen.getByTestId('root');
      expect(root.tagName).toBe('EM');
      expect(root).toHaveClass('unchecked');
    });
  });

  describe('ARIA attributes', () => {
    it('sets the correct aria attributes', () => {
      const [required, setRequired] = createSignal(false);
      render(() => <Checkbox.Root data-testid="test" required={required()} />);

      expect(screen.getByRole('checkbox')).toBe(screen.getByTestId('test'));
      expect(screen.getByRole('checkbox')).toHaveAttribute('aria-checked');
      setRequired(true);
      flush();
      expect(screen.getByRole('checkbox')).toHaveAttribute('aria-required', 'true');
    });
  });

  describe('extra props', () => {
    it('can override the built-in attributes', () => {
      const { container } = render(() => <Checkbox.Root role="switch" />);
      expect(container.firstElementChild as HTMLElement).toHaveAttribute('role', 'switch');
    });
  });

  describe('id', () => {
    function TestCase(props: {
      checkboxId?: string | undefined;
      checkboxKey?: string | undefined;
      nativeButton: boolean;
    }) {
      const checkbox = () => (
        <Checkbox.Root
          id={props.checkboxId}
          nativeButton={props.nativeButton}
          render={props.nativeButton ? 'button' : undefined}
        />
      );
      return (
        <Field.Root>
          <Field.Label data-testid="label">Label</Field.Label>
          <Show when={props.checkboxKey ?? 'default'} keyed>
            {(_key) => checkbox()}
          </Show>
        </Field.Root>
      );
    }

    function getLabelControl(nativeButton: boolean) {
      return nativeButton
        ? screen.getByRole('checkbox')
        : document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    }

    it.each([false, true])(
      'drops an explicit id when the prop is removed (nativeButton=%s)',
      (nativeButton) => {
        const [checkboxId, setCheckboxId] = createSignal<string | undefined>('explicit');
        render(() => <TestCase checkboxId={checkboxId()} nativeButton={nativeButton} />);

        const label = screen.getByTestId('label');
        expect(getLabelControl(nativeButton)).toHaveAttribute('id', 'explicit');
        expect(label).toHaveAttribute('for', 'explicit');

        setCheckboxId(undefined);
        flush();

        const control = getLabelControl(nativeButton);
        expect(control.id).not.toBe('');
        expect(control).not.toHaveAttribute('id', 'explicit');
        expect(label).toHaveAttribute('for', control.id);
      },
    );

    it.each([false, true])(
      'does not reuse an unmounted Checkbox id for a keyed id-less Checkbox (nativeButton=%s)',
      (nativeButton) => {
        const [props, setProps] = createSignal<{ checkboxKey: string; checkboxId?: string }>({
          checkboxKey: 'explicit',
          checkboxId: 'explicit',
        });
        render(() => (
          <TestCase
            checkboxKey={props().checkboxKey}
            checkboxId={props().checkboxId}
            nativeButton={nativeButton}
          />
        ));

        const label = screen.getByTestId('label');
        expect(getLabelControl(nativeButton)).toHaveAttribute('id', 'explicit');
        expect(label).toHaveAttribute('for', 'explicit');

        setProps({ checkboxKey: 'generated' });
        flush();

        const control = getLabelControl(nativeButton);
        expect(control.id).not.toBe('');
        expect(control).not.toHaveAttribute('id', 'explicit');
        expect(label).toHaveAttribute('for', control.id);
      },
    );
  });

  describe('prop: onClick', () => {
    it.each([false, true])(
      'propagates a single click event to ancestors per user click (nativeButton=%s)',
      (nativeButton) => {
        const handleParentClick = vi.fn();
        render(() => (
          <div onClick={handleParentClick}>
            <Checkbox.Root
              nativeButton={nativeButton}
              render={nativeButton ? 'button' : undefined}
              data-testid="checkbox"
            />
          </div>
        ));

        fireEvent.click(screen.getByTestId('checkbox'));

        expect(handleParentClick).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('checkbox')).toHaveAttribute('aria-checked', 'true');
      },
    );

    it.each([false, true])(
      'does not propagate to ancestors when stopPropagation() is called (nativeButton=%s)',
      (nativeButton) => {
        const handleParentClick = vi.fn();
        render(() => (
          <div onClick={handleParentClick}>
            <Checkbox.Root
              nativeButton={nativeButton}
              render={nativeButton ? 'button' : undefined}
              data-testid="checkbox"
              onClick={(event) => event.stopPropagation()}
            />
          </div>
        ));

        fireEvent.click(screen.getByTestId('checkbox'));

        expect(handleParentClick).toHaveBeenCalledTimes(0);
        expect(screen.getByTestId('checkbox')).toHaveAttribute('aria-checked', 'true');
      },
    );
  });

  describe('interactions', () => {
    it('tolerates imperative interaction in its ref callback before the hidden input mounts', () => {
      render(() => (
        <Checkbox.Root
          ref={(element) => {
            if (element) {
              element.focus();
              element.blur();
              element.click();
            }
          }}
        />
      ));

      expect(screen.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    });

    it('should change its state when clicked', () => {
      render(() => <Checkbox.Root />);
      const [checkbox] = screen.getAllByRole('checkbox');
      // querying it separately since hidden true returns both button and input.
      // without hidden it only returns the button (in the above query)
      const [, input] = screen.getAllByRole<HTMLInputElement>('checkbox', {
        hidden: true,
      });

      expect(checkbox).toHaveAttribute('aria-checked', 'false');
      expect(input.checked).toBe(false);

      checkbox.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'true');
      expect(input.checked).toBe(true);

      checkbox.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'false');
      expect(input.checked).toBe(false);
    });

    it('should update its state when changed from outside', () => {
      function Test() {
        const [checked, setChecked] = createSignal(false);
        return (
          <div>
            <button onClick={() => setChecked((c) => !c)}>Toggle</button>
            <Checkbox.Root checked={checked()} />;
          </div>
        );
      }

      render(() => <Test />);
      const [checkbox] = screen.getAllByRole('checkbox');
      const button = screen.getByText('Toggle');

      expect(checkbox).toHaveAttribute('aria-checked', 'false');
      button.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'true');

      button.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('should call onCheckedChange when clicked', () => {
      const handleChange = vi.fn();
      render(() => <Checkbox.Root onCheckedChange={handleChange} />);
      const [checkbox] = screen.getAllByRole('checkbox');

      checkbox.click();
      flush();

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(true);
    });

    it('does not update its state when onCheckedChange cancels the event', () => {
      const handleChange = vi.fn((_: boolean, eventDetails: Checkbox.Root.ChangeEventDetails) => {
        eventDetails.cancel();
      });

      render(() => <Checkbox.Root onCheckedChange={handleChange} />);
      const checkbox = screen.getByRole('checkbox');
      const [, input] = screen.getAllByRole<HTMLInputElement>('checkbox', {
        hidden: true,
      });

      fireEvent.click(checkbox);

      expect(handleChange.mock.calls.length).toBe(1);
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
      expect(input.checked).toBe(false);
    });

    it('should report keyboard modifier event properties when calling onCheckedChange', async () => {
      const handleChange = vi.fn(
        (_checked: boolean, eventDetails: Checkbox.Root.ChangeEventDetails) => eventDetails,
      );
      const { user } = setup(() => <Checkbox.Root onCheckedChange={handleChange} />);
      const [checkbox] = screen.getAllByRole('checkbox');

      await user.keyboard('{Shift>}');
      await user.click(checkbox);
      await user.keyboard('{/Shift}');

      expect(handleChange.mock.calls.length).toBe(1);
      expect((handleChange.mock.results[0]?.value.event as MouseEvent).shiftKey).toBe(true);
    });

    it('should update its state if the underlying input is toggled', () => {
      render(() => <Checkbox.Root />);
      const checkbox = screen.getByRole('checkbox');
      const internalInput = document.querySelector<HTMLInputElement>('input[type="checkbox"]');

      internalInput?.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'true');
    });

    it('ignores a hidden input click canceled before React handles it', () => {
      const handleCheckedChange = vi.fn();
      render(() => <Checkbox.Root onCheckedChange={handleCheckedChange} />);

      const checkbox = screen.getByRole('checkbox');
      const input = screen.getAllByRole<HTMLInputElement>('checkbox', { hidden: true })[1];
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      event.preventDefault();

      fireEvent(input, event);

      expect(handleCheckedChange).not.toHaveBeenCalled();
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('can be activated with Space key', async () => {
      const { user } = setup(() => <Checkbox.Root />);

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).toHaveAttribute('aria-checked', 'false');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Space]');
      expect(checkbox).toHaveAttribute('aria-checked', 'true');
    });

    it('does not activate with Enter key', async () => {
      const { user } = setup(() => <Checkbox.Root />);

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).toHaveAttribute('aria-checked', 'false');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });
  });

  describe('prop: disabled', () => {
    it('uses aria-disabled instead of HTML disabled', () => {
      render(() => <Checkbox.Root disabled />);
      expect(screen.getByRole('checkbox')).not.toHaveAttribute('disabled');
      expect(screen.getByRole('checkbox')).toHaveAttribute('aria-disabled', 'true');
    });

    it('should not change its state when clicked', () => {
      render(() => <Checkbox.Root disabled />);
      const [checkbox] = screen.getAllByRole('checkbox');

      expect(checkbox).toHaveAttribute('aria-checked', 'false');

      checkbox.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });
  });

  describe('prop: readOnly', () => {
    it('should have the `aria-readonly` attribute', () => {
      render(() => <Checkbox.Root readOnly />);
      expect(screen.getAllByRole('checkbox')[0]).toHaveAttribute('aria-readonly', 'true');
    });

    it('should not have the aria attribute when `readOnly` is not set', () => {
      render(() => <Checkbox.Root />);
      expect(screen.getAllByRole('checkbox')[0]).not.toHaveAttribute('aria-readonly');
    });

    it('should not change its state when clicked', () => {
      render(() => <Checkbox.Root readOnly />);
      const [checkbox] = screen.getAllByRole('checkbox');

      expect(checkbox).toHaveAttribute('aria-checked', 'false');

      checkbox.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('should not change its state when its label is clicked', () => {
      render(() => (
        <label data-testid="label">
          <Checkbox.Root readOnly />
        </label>
      ));
      const [checkbox] = screen.getAllByRole('checkbox');

      expect(checkbox).toHaveAttribute('aria-checked', 'false');

      const labelElement = screen.getByTestId('label');

      labelElement.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });
  });

  describe('prop: indeterminate', () => {
    it('should set the `aria-checked` attribute as "mixed"', () => {
      render(() => <Checkbox.Root indeterminate />);
      expect(screen.getAllByRole('checkbox')[0]).toHaveAttribute('aria-checked', 'mixed');
    });

    it('should not change its state when clicked', () => {
      render(() => <Checkbox.Root indeterminate />);
      const [checkbox] = screen.getAllByRole('checkbox');

      expect(checkbox).toHaveAttribute('aria-checked', 'mixed');

      checkbox.click();
      flush();

      expect(checkbox).toHaveAttribute('aria-checked', 'mixed');
    });

    it('should not have the aria attribute when `indeterminate` is not set', () => {
      render(() => <Checkbox.Root />);
      expect(screen.getAllByRole('checkbox')[0]).not.toHaveAttribute('aria-checked', 'mixed');
    });

    it('should not be overridden by `checked` prop', () => {
      render(() => <Checkbox.Root indeterminate checked />);
      expect(screen.getAllByRole('checkbox')[0]).toHaveAttribute('aria-checked', 'mixed');
    });

    it('sets the native input state when indeterminate', () => {
      render(() => <Checkbox.Root indeterminate />);

      const [, input] = screen.getAllByRole<HTMLInputElement>('checkbox', {
        hidden: true,
      });
      expect(input.indeterminate).toBe(true);
    });

    it('keeps the native input state when checked changes while indeterminate remains', () => {
      function App() {
        const [checked, setChecked] = createSignal(false);
        return (
          <Checkbox.Root
            data-testid="button"
            indeterminate
            checked={checked()}
            onCheckedChange={setChecked}
          />
        );
      }

      render(() => <App />);

      // Clicking the hidden input natively clears `indeterminate` before toggling.
      fireEvent.click(screen.getByTestId('button'));

      const [, input] = screen.getAllByRole<HTMLInputElement>('checkbox', {
        hidden: true,
      });
      expect(input.checked).toBe(true);
      expect(input.indeterminate).toBe(true);
    });

    it('sets indeterminate style hooks on the root and indicator', () => {
      render(() => (
        <Checkbox.Root indeterminate>
          <Checkbox.Indicator data-testid="indicator" />
        </Checkbox.Root>
      ));

      expect(screen.getByRole('checkbox')).toHaveAttribute('data-indeterminate', '');
      expect(screen.getByTestId('indicator')).toHaveAttribute('data-indeterminate', '');
    });

    it('sets grouped parent aria when manually indeterminate', () => {
      render(() => (
        <CheckboxGroup value={[]} allValues={['one']}>
          <Checkbox.Root parent indeterminate data-testid="parent" />
          <Checkbox.Root value="one" />
        </CheckboxGroup>
      ));

      expect(screen.getByTestId('parent')).toHaveAttribute('aria-checked', 'mixed');
    });

    it('sets grouped parent native input state when manually indeterminate', () => {
      render(() => (
        <CheckboxGroup value={[]} allValues={['one']}>
          <Checkbox.Root parent indeterminate data-testid="parent" />
          <Checkbox.Root value="one" />
        </CheckboxGroup>
      ));

      const [, input] = screen.getAllByRole<HTMLInputElement>('checkbox', {
        hidden: true,
      });
      expect(input.indeterminate).toBe(true);
    });

    describe('grouped parent', () => {
      const allValues = ['a', 'b', 'c'];

      function getCheckedValues() {
        return allValues.filter(
          (value) => screen.getByTestId(value).getAttribute('aria-checked') === 'true',
        );
      }

      function App(props: { disabledValue?: string }) {
        const [value, setValue] = createSignal<string[]>([]);
        const [indeterminate, setIndeterminate] = createSignal(false);
        return (
          <div>
            <button onClick={() => setIndeterminate(true)}>force</button>
            <button onClick={() => setIndeterminate(false)}>unforce</button>
            <CheckboxGroup value={value()} onValueChange={setValue} allValues={allValues}>
              <Checkbox.Root parent indeterminate={indeterminate()} data-testid="parent" />
              <For each={allValues}>
                {(v) => (
                  <Checkbox.Root value={v} disabled={v === props.disabledValue} data-testid={v} />
                )}
              </For>
            </CheckboxGroup>
          </div>
        );
      }

      async function cycleToNone(user: User) {
        const parent = screen.getByTestId('parent');

        await user.click(screen.getByTestId('a'));
        await user.click(parent);
        expect(getCheckedValues()).toEqual(allValues);

        await user.click(parent);
        expect(getCheckedValues()).toEqual([]);

        await user.click(screen.getByRole('button', { name: 'force' }));
        expect(parent).toHaveAttribute('aria-checked', 'mixed');

        return parent;
      }

      it('returns to the mixed value once no longer forced after a full cycle', async () => {
        const { user } = setup(() => <App />);
        const parent = await cycleToNone(user);

        await user.click(screen.getByRole('button', { name: 'unforce' }));
        expect(parent).toHaveAttribute('aria-checked', 'false');

        await user.click(parent);
        expect(getCheckedValues()).toEqual(['a']);
      });

      it('checks every child while forced indeterminate after a full cycle', async () => {
        const { user } = setup(() => <App />);
        const parent = await cycleToNone(user);

        await user.click(parent);
        expect(getCheckedValues()).toEqual(allValues);
      });

      it('keeps the cycle when forced indeterminate while already mixed', async () => {
        // An unchecked disabled child keeps the group mixed once all others are checked.
        const { user } = setup(() => <App disabledValue="a" />);

        const parent = screen.getByTestId('parent');

        await user.click(screen.getByTestId('b'));
        await user.click(parent);
        expect(parent).toHaveAttribute('aria-checked', 'mixed');
        expect(getCheckedValues()).toEqual(['b', 'c']);

        await user.click(screen.getByRole('button', { name: 'force' }));
        await user.click(parent);
        expect(getCheckedValues()).toEqual([]);

        await user.click(screen.getByRole('button', { name: 'unforce' }));
        await user.click(parent);
        expect(getCheckedValues()).toEqual(['b']);
      });
    });
  });

  it('should update its state if the underlying input is toggled', () => {
    render(() => <Checkbox.Root />);
    const [checkbox] = screen.getAllByRole('checkbox');
    const [, input] = screen.getAllByRole<HTMLInputElement>('checkbox', {
      hidden: true,
    });

    input.click();
    flush();

    expect(checkbox).toHaveAttribute('aria-checked', 'true');
  });

  it('should place the style hooks on the root and the indicator', () => {
    const [interactive, setInteractive] = createSignal(false);
    render(() => (
      <Checkbox.Root defaultChecked disabled={!interactive()} readOnly={!interactive()} required>
        <Checkbox.Indicator />
      </Checkbox.Root>
    ));

    const [checkbox] = screen.getAllByRole('checkbox');
    const indicator = checkbox.querySelector('span');

    expect(checkbox).toHaveAttribute('data-checked', '');
    expect(checkbox).not.toHaveAttribute('data-unchecked');

    expect(checkbox).toHaveAttribute('data-disabled', '');
    expect(checkbox).toHaveAttribute('data-readonly', '');
    expect(checkbox).toHaveAttribute('data-required', '');

    expect(indicator).toHaveAttribute('data-checked', '');
    expect(indicator).not.toHaveAttribute('data-unchecked');

    expect(indicator).toHaveAttribute('data-disabled', '');
    expect(indicator).toHaveAttribute('data-readonly', '');
    expect(indicator).toHaveAttribute('data-required', '');

    setInteractive(true);
    flush();
    fireEvent.click(checkbox);

    expect(checkbox).toHaveAttribute('data-unchecked', '');
    expect(checkbox).not.toHaveAttribute('data-checked');
  });

  it('should set the name attribute only on the input', () => {
    render(() => <Checkbox.Root name="checkbox-name" />);

    const [, input] = screen.getAllByRole<HTMLInputElement>('checkbox', {
      hidden: true,
    });
    expect(input).toHaveAttribute('name', 'checkbox-name');
    expect(screen.getByRole('checkbox')).not.toHaveAttribute('name');
  });

  // flaky with user.click
  describe('with native <label>', () => {
    it('should toggle the checkbox when a wrapping <label> is clicked', () => {
      render(() => (
        <label data-testid="label">
          <Checkbox.Root />
          Toggle
        </label>
      ));

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).toHaveAttribute('aria-checked', 'false');

      fireEvent.click(screen.getByTestId('label'));
      expect(checkbox).toHaveAttribute('aria-checked', 'true');
    });

    it('should toggle the checkbox when a explicitly linked <label> is clicked', () => {
      render(() => (
        <div>
          <label data-testid="label" for="myCheckbox">
            Toggle
          </label>

          <Checkbox.Root id="myCheckbox" />
        </div>
      ));

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).toHaveAttribute('aria-checked', 'false');

      fireEvent.click(screen.getByTestId('label'));
      expect(checkbox).toHaveAttribute('aria-checked', 'true');
    });

    it('should associate `id` with the native button when `nativeButton=true`', () => {
      render(() => (
        <div>
          <label data-testid="label" for="myCheckbox">
            Toggle
          </label>

          <Checkbox.Root id="myCheckbox" nativeButton render="button" />
        </div>
      ));

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).toHaveAttribute('id', 'myCheckbox');

      const hiddenInputs = screen.getAllByRole<HTMLInputElement>('checkbox', { hidden: true });
      const hiddenInput = hiddenInputs.find((input) => input !== checkbox);
      expect(hiddenInput).not.toBe(undefined);
      expect(hiddenInput).not.toHaveAttribute('id', 'myCheckbox');

      expect(checkbox).toHaveAttribute('aria-checked', 'false');
      fireEvent.click(screen.getByTestId('label'));
      expect(checkbox).toHaveAttribute('aria-checked', 'true');
    });

    it('falls back to the Field control id when id is empty', () => {
      render(() => (
        <Field.Root>
          <Field.Label>Label</Field.Label>
          <Checkbox.Root id="" />
        </Field.Root>
      ));

      const label = screen.getByText('Label');
      const input = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      const checkbox = screen.getByRole('checkbox');

      expect(input.id).not.toBe('');
      expect(label).toHaveAttribute('for', input.id);

      fireEvent.click(label);
      expect(checkbox).toHaveAttribute('aria-checked', 'true');
    });

    it('assigns an input id to a valueless child in a parent checkbox group', () => {
      render(() => (
        <CheckboxGroup allValues={['one']}>
          <Checkbox.Root />
        </CheckboxGroup>
      ));

      const input = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      expect(input.id).not.toBe('');
    });

    it('assigns a root id to a valueless native button in a parent checkbox group', () => {
      render(() => (
        <CheckboxGroup allValues={['one']}>
          <Checkbox.Root nativeButton render="button" />
        </CheckboxGroup>
      ));

      expect(screen.getByRole('checkbox').id).not.toBe('');
    });
  });

  describe('Form', () => {
    it('triggers native HTML validation on submit', async () => {
      const { user } = setup(() => (
        <Form>
          <Field.Root name="test" data-testid="field">
            <Checkbox.Root required />
            <Field.Error match="valueMissing" data-testid="error">
              required
            </Field.Error>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const submit = screen.getByText('Submit');

      expect(screen.queryByTestId('error')).toBe(null);

      await user.click(submit);

      const error = screen.getByTestId('error');
      expect(error).toHaveTextContent('required');
    });

    it('clears external errors on change', () => {
      render(() => (
        <Form
          errors={{
            test: 'test',
          }}
        >
          <Field.Root name="test" data-testid="field">
            <Checkbox.Root data-testid="checkbox" />
            <Field.Error data-testid="error" />
          </Field.Root>
        </Form>
      ));

      const checkbox = screen.getByTestId('checkbox');

      expect(checkbox).toHaveAttribute('aria-invalid', 'true');
      expect(screen.queryByTestId('error')).toHaveTextContent('test');

      fireEvent.click(checkbox);

      expect(checkbox).not.toHaveAttribute('aria-invalid');
      expect(screen.queryByTestId('error')).toBe(null);
    });

    it('should include the checkbox value in form submission, matching native checkbox behavior', () => {
      const submitSpy = createFormDataSpy('test-checkbox');

      render(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');
      const submitButton = screen.getByRole('button')!;

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe(null);

      checkbox.click();
      flush();

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(2);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('on');
    });

    it('submits the form when Enter is pressed while focused', async () => {
      const submitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget as HTMLFormElement);
        return {
          value: formData.get('test-checkbox'),
          submitter: event.submitter,
        };
      });
      const submitClickSpy = vi.fn();

      const { user } = setup(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root />
          </Field.Root>
          <button id="submit-button" type="submit" onClick={submitClickSpy}>
            Submit
          </button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value.value).toBe(null);
      expect(submitSpy.mock.results.at(-1)?.value.submitter).toBe(
        screen.getByRole('button', { name: 'Submit' }),
      );
      expect(submitClickSpy.mock.calls.length).toBe(1);
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('does not submit the form with Enter when the consumer prevents default', async () => {
      const submitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
      });

      const { user } = setup(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root onKeyDown={(event) => event.preventDefault()} />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');

      expect(submitSpy.mock.calls.length).toBe(0);
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    // Solid: there is no synthetic event whose `defaultPrevented` stays unset, so the ancestor
    // sees the native event as prevented (upstream expects `false` here). Its own
    // `preventDefault()` still opts out of the submission.
    it('does not submit the form with Enter when an ancestor prevents default', async () => {
      const submitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
      });
      const keyDownSpy = vi.fn((event: KeyboardEvent) => {
        event.preventDefault();
      });

      const { user } = setup(() => (
        <Form onSubmit={submitSpy} onKeyDown={keyDownSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');

      expect(keyDownSpy).toHaveBeenCalled();
      expect(submitSpy.mock.calls.length).toBe(0);
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('submits the form with Enter when readOnly', async () => {
      const submitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
        return event.submitter;
      });

      const { user } = setup(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root readOnly />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe(
        screen.getByRole('button', { name: 'Submit' }),
      );
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('submits the form once with Enter when rendered as a native button', async () => {
      const submitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
        return event.submitter;
      });
      const submitClickSpy = vi.fn();

      const { user } = setup(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root render="button" nativeButton />
          </Field.Root>
          <button type="submit" onClick={submitClickSpy}>
            Submit
          </button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe(
        screen.getByRole('button', { name: 'Submit' }),
      );
      expect(submitClickSpy.mock.calls.length).toBe(1);
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('does not submit the form with Enter when there is no submit button', async () => {
      const submitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
      });

      const { user } = setup(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root />
          </Field.Root>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');

      expect(submitSpy.mock.calls.length).toBe(0);
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('does not submit the form with Enter when the default button is disabled', async () => {
      const submitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
      });

      const { user } = setup(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root />
          </Field.Root>
          <button type="submit" disabled>
            Disabled
          </button>
          <button type="submit">Enabled</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');

      // getDefaultFormSubmitter intentionally returns the disabled default button;
      // clicking it should be a no-op rather than falling through to a later submitter.
      expect(submitSpy.mock.calls.length).toBe(0);
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('submits to an external form when `form` is provided', async () => {
      const submitSpy = createFormDataSpy('test-checkbox');

      const { user } = setup(() => (
        <>
          <form id="external-form" onSubmit={submitSpy}>
            <button type="submit">Submit</button>
          </form>
          <Checkbox.Root name="test-checkbox" form="external-form" />
        </>
      ));

      await user.click(screen.getByRole('checkbox'));
      await user.click(screen.getByRole('button'));

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('on');
    });

    it('submits to an external form with Enter when `form` is provided', async () => {
      const submitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
        return event.submitter;
      });

      const { user } = setup(() => (
        <>
          <Checkbox.Root name="test-checkbox" form="external-form" />
          <form id="external-form" onSubmit={submitSpy}>
            <button type="submit">Submit</button>
          </form>
        </>
      ));

      const checkbox = screen.getByRole('checkbox');

      await user.keyboard('[Tab]');
      expect(checkbox).toHaveFocus();

      await user.keyboard('[Enter]');

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe(screen.getByRole('button'));
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });

    it('submits uncheckedValue to an external form when unchecked', () => {
      const submitSpy = createFormDataSpy('test-checkbox');

      render(() => (
        <>
          <form id="external-form" onSubmit={submitSpy}>
            <button type="submit">Submit</button>
          </form>
          <Checkbox.Root name="test-checkbox" form="external-form" uncheckedValue="off" />
        </>
      ));

      fireEvent.click(screen.getByRole('button'));

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('off');
    });

    it('should include the custom checkbox value in form submission, matching native checkbox behavior', () => {
      const submitSpy = createFormDataSpy('test-checkbox');

      render(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root value="test-value" />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');
      const submitButton = screen.getByRole('button')!;

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe(null);

      checkbox.click();
      flush();

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(2);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('test-value');
    });

    it('matches native checkbox form submission behavior', async () => {
      const nativeSubmitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget as HTMLFormElement);
        return {
          get: formData.get('native'),
          getAll: formData.getAll('native'),
        };
      });

      const customSubmitSpy = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget as HTMLFormElement);
        return {
          get: formData.get('custom'),
          getAll: formData.getAll('custom'),
        };
      });

      const { user: nativeUser } = setup(() => (
        <form onSubmit={nativeSubmitSpy}>
          <input type="checkbox" name="native" />
          <button type="submit">Submit</button>
        </form>
      ));

      const nativeCheckbox = screen.getByRole('checkbox');
      const nativeSubmitButton = screen.getByRole('button')!;

      await nativeUser.click(nativeSubmitButton);
      expect(nativeSubmitSpy.mock.results.at(-1)?.value.get).toBe(null);
      expect(nativeSubmitSpy.mock.results.at(-1)?.value.getAll).toEqual([]);

      await nativeUser.click(nativeCheckbox);
      await nativeUser.click(nativeSubmitButton);
      expect(nativeSubmitSpy.mock.results.at(-1)?.value.get).toBe('on');

      const { user: customUser } = setup(() => (
        <Form onSubmit={customSubmitSpy}>
          <Field.Root name="custom">
            <Checkbox.Root />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const customCheckbox = screen.getAllByRole('checkbox')[1];
      const customSubmitButton = screen.getAllByRole('button')[1]!;

      await customUser.click(customSubmitButton);
      expect(customSubmitSpy.mock.results.at(-1)?.value.get).toBe(null);
      expect(customSubmitSpy.mock.results.at(-1)?.value.getAll).toEqual([]);

      await customUser.click(customCheckbox);
      await customUser.click(customSubmitButton);
      expect(customSubmitSpy.mock.results.at(-1)?.value.get).toBe('on');
    });

    it('should submit uncheckedValue when checkbox is unchecked and uncheckedValue is specified', () => {
      const submitSpy = createFormDataSpy('test-checkbox');

      render(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root uncheckedValue="off" />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');
      const submitButton = screen.getByRole('button')!;

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('off');

      checkbox.click();
      flush();

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(2);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('on');

      checkbox.click();
      flush();

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(3);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('off');
    });

    it('does not submit uncheckedValue when disabled', async () => {
      const submitSpy = createFormDataSpy('test-checkbox');

      const { user } = setup(() => (
        <form onSubmit={submitSpy}>
          <Checkbox.Root name="test-checkbox" uncheckedValue="off" disabled />
          <button type="submit">Submit</button>
        </form>
      ));

      await user.click(screen.getByRole('button', { name: 'Submit' }));

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe(null);
    });

    it('should submit custom uncheckedValue when checkbox is unchecked', () => {
      const submitSpy = createFormDataSpy('test-checkbox');

      render(() => (
        <Form onSubmit={submitSpy}>
          <Field.Root name="test-checkbox">
            <Checkbox.Root uncheckedValue="false" value="true" />
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');
      const submitButton = screen.getByRole('button')!;

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(1);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('false');

      checkbox.click();
      flush();

      submitButton.click();
      flush();

      expect(submitSpy.mock.calls.length).toBe(2);
      expect(submitSpy.mock.results.at(-1)?.value).toBe('true');
    });
  });

  describe('Field', () => {
    it('should receive disabled prop from Field.Root', () => {
      render(() => (
        <Field.Root disabled>
          <Checkbox.Root />
        </Field.Root>
      ));

      const [checkbox] = screen.getAllByRole('checkbox');
      expect(checkbox).toHaveAttribute('aria-disabled', 'true');
    });

    it('should receive name prop from Field.Root', () => {
      render(() => (
        <Field.Root name="field-checkbox">
          <Checkbox.Root />
        </Field.Root>
      ));

      const [, input] = screen.getAllByRole<HTMLInputElement>('checkbox', {
        hidden: true,
      });
      expect(input).toHaveAttribute('name', 'field-checkbox');
    });

    it('[data-touched]', () => {
      render(() => (
        <Field.Root>
          <Checkbox.Root data-testid="button" />
        </Field.Root>
      ));

      const button = screen.getByTestId('button');

      fireEvent.focus(button);
      fireEvent.blur(button);

      expect(button).toHaveAttribute('data-touched', '');
    });

    it('[data-dirty]', () => {
      render(() => (
        <Field.Root>
          <Checkbox.Root data-testid="button" />
        </Field.Root>
      ));

      const button = screen.getByTestId('button');

      expect(button).not.toHaveAttribute('data-dirty');

      fireEvent.click(button);

      expect(button).toHaveAttribute('data-dirty', '');
    });

    describe('[data-filled]', () => {
      it('adds [data-filled] attribute when checked after being initially unchecked', () => {
        render(() => (
          <Field.Root>
            <Checkbox.Root data-testid="button" />
          </Field.Root>
        ));

        const button = screen.getByTestId('button');

        expect(button).not.toHaveAttribute('data-filled');

        fireEvent.click(button);

        expect(button).toHaveAttribute('data-filled', '');

        fireEvent.click(button);

        expect(button).not.toHaveAttribute('data-filled');
      });

      it('removes [data-filled] attribute when unchecked after being initially checked', () => {
        render(() => (
          <Field.Root>
            <Checkbox.Root data-testid="button" defaultChecked />
          </Field.Root>
        ));

        const button = screen.getByTestId('button');

        expect(button).toHaveAttribute('data-filled');

        fireEvent.click(button);

        expect(button).not.toHaveAttribute('data-filled', '');
      });

      it('clears [data-filled] when a controlled checkbox remounts unchecked', () => {
        function App() {
          const [unchecked, setUnchecked] = createSignal(false);
          return (
            <Field.Root data-testid="root">
              <Show when={String(unchecked())} keyed>
                {(_key) => <Checkbox.Root checked={!unchecked()} onCheckedChange={() => {}} />}
              </Show>
              <button type="button" onClick={() => setUnchecked(true)}>
                clear
              </button>
            </Field.Root>
          );
        }

        render(() => <App />);

        const root = screen.getByTestId('root');
        expect(root).toHaveAttribute('data-filled', '');

        fireEvent.click(screen.getByText('clear'));

        expect(root).not.toHaveAttribute('data-filled');
      });

      it('adds [data-filled] attribute when any checkbox is filled when inside a group', () => {
        render(() => (
          <Field.Root>
            <CheckboxGroup defaultValue={['1', '2']}>
              <Checkbox.Root name="1" data-testid="button-1" />
              <Checkbox.Root name="2" data-testid="button-2" />
            </CheckboxGroup>
          </Field.Root>
        ));

        const button1 = screen.getByTestId('button-1');
        const button2 = screen.getByTestId('button-2');

        expect(button1).toHaveAttribute('data-filled');
        expect(button2).toHaveAttribute('data-filled');

        fireEvent.click(button1);

        expect(button1).toHaveAttribute('data-filled');
        expect(button2).toHaveAttribute('data-filled');

        fireEvent.click(button2);

        expect(button1).not.toHaveAttribute('data-filled');
        expect(button2).not.toHaveAttribute('data-filled');
      });
    });

    it('[data-focused]', () => {
      render(() => (
        <Field.Root>
          <Checkbox.Root data-testid="button" />
        </Field.Root>
      ));

      const button = screen.getByTestId('button');

      expect(button).not.toHaveAttribute('data-focused');

      fireEvent.focus(button);

      expect(button).toHaveAttribute('data-focused', '');

      fireEvent.blur(button);

      expect(button).not.toHaveAttribute('data-focused');
    });

    it('does not set [data-focused] when disabled', () => {
      render(() => (
        <Field.Root>
          <Checkbox.Root disabled data-testid="button" />
        </Field.Root>
      ));

      const button = screen.getByTestId('button');

      fireEvent.focus(button);

      expect(button).not.toHaveAttribute('data-focused');
    });

    describe('[data-focused] without a blur event', () => {
      function Checkboxes(props: { firstMounted?: boolean; firstDisabled?: boolean }) {
        return (
          <Field.Root data-testid="root">
            <Show when={props.firstMounted ?? true}>
              <Checkbox.Root data-testid="first" disabled={props.firstDisabled ?? false} />
            </Show>
          </Field.Root>
        );
      }

      it('is removed when the focused checkbox becomes disabled', () => {
        const [firstDisabled, setFirstDisabled] = createSignal(false);
        render(() => <Checkboxes firstDisabled={firstDisabled()} />);

        const button = screen.getByTestId('first');
        button.focus();
        flush();

        expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');

        setFirstDisabled(true);
        flush();

        expect(screen.getByTestId('root')).not.toHaveAttribute('data-focused');
        expect(button).not.toHaveAttribute('data-focused');
      });

      it('is removed when the focused checkbox unmounts', () => {
        const [firstMounted, setFirstMounted] = createSignal(true);
        render(() => <Checkboxes firstMounted={firstMounted()} />);

        screen.getByTestId('first').focus();
        flush();

        expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');

        setFirstMounted(false);
        flush();

        expect(screen.getByTestId('root')).not.toHaveAttribute('data-focused');
      });

      it('is kept when the checkbox is focused during mount', () => {
        function FocusOnMount() {
          let element: HTMLElement | undefined;
          onSettled(() => {
            element?.focus();
          });
          return (
            <Field.Root data-testid="root">
              <Checkbox.Root ref={(el) => (element = el)} />
            </Field.Root>
          );
        }

        render(() => <FocusOnMount />);

        expect(screen.getByTestId('root')).toHaveAttribute('data-focused', '');
      });
    });

    it('[data-invalid]', () => {
      render(() => (
        <Field.Root invalid>
          <Checkbox.Root data-testid="button" />
        </Field.Root>
      ));

      const button = screen.getByTestId('button');

      expect(button).toHaveAttribute('data-invalid', '');
    });

    it('[data-valid]', () => {
      render(() => (
        <Field.Root validationMode="onBlur">
          <Checkbox.Root data-testid="button" required />
        </Field.Root>
      ));

      const button = screen.getByTestId('button');

      expect(button).not.toHaveAttribute('data-valid');
      expect(button).not.toHaveAttribute('data-invalid');

      // Check the checkbox and trigger validation
      fireEvent.click(button);
      fireEvent.focus(button);
      fireEvent.blur(button);

      expect(button).toHaveAttribute('data-valid', '');
      expect(button).not.toHaveAttribute('data-invalid');
    });

    it('prop: validationMode=onSubmit', () => {
      render(() => (
        <Form>
          <Field.Root>
            <Checkbox.Root required />
            <Field.Error data-testid="error" />
          </Field.Root>
          <button type="submit">submit</button>
        </Form>
      ));

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).not.toHaveAttribute('aria-invalid');

      fireEvent.click(checkbox);
      expect(checkbox).toHaveAttribute('data-checked', '');
      fireEvent.click(checkbox);
      expect(checkbox).toHaveAttribute('data-unchecked', '');
      expect(checkbox).not.toHaveAttribute('aria-invalid');

      fireEvent.click(screen.getByText('submit'));
      expect(checkbox).toHaveAttribute('aria-invalid', 'true');

      fireEvent.click(checkbox);
      expect(checkbox).toHaveAttribute('data-checked', '');
      expect(checkbox).not.toHaveAttribute('aria-invalid');

      fireEvent.click(checkbox);
      expect(checkbox).toHaveAttribute('data-unchecked', '');
      expect(checkbox).toHaveAttribute('aria-invalid');

      fireEvent.click(checkbox);
      expect(checkbox).toHaveAttribute('data-checked', '');
      expect(checkbox).not.toHaveAttribute('aria-invalid');
    });

    it('props: validationMode=onChange', () => {
      render(() => (
        <Field.Root
          validationMode="onChange"
          validate={(value) => {
            const checked = value as boolean;
            return checked ? 'error' : null;
          }}
        >
          <Checkbox.Root data-testid="button" />
        </Field.Root>
      ));

      const button = screen.getByTestId('button');

      expect(button).not.toHaveAttribute('aria-invalid');

      fireEvent.click(button);

      expect(button).toHaveAttribute('aria-invalid', 'true');
    });

    it('validates once when changed by the user', async () => {
      const validate = vi.fn();

      const { user } = setup(() => (
        <Field.Root validationMode="onChange" validate={validate}>
          <Checkbox.Root />
        </Field.Root>
      ));

      await user.click(screen.getByRole('checkbox'));

      expect(validate).toHaveBeenCalledTimes(1);
      expect(validate.mock.lastCall?.[0]).toBe(true);
    });

    it('revalidates when a controlled value changes externally', () => {
      const validateSpy = vi.fn((value: unknown) => ((value as boolean) ? 'error' : null));

      function App() {
        const [checked, setChecked] = createSignal(false);

        return (
          <>
            <Field.Root validationMode="onChange" validate={validateSpy} name="terms">
              <Checkbox.Root
                data-testid="button"
                checked={checked()}
                onCheckedChange={setChecked}
              />
            </Field.Root>
            <button type="button" onClick={() => setChecked((prev) => !prev)}>
              Toggle externally
            </button>
          </>
        );
      }

      render(() => <App />);

      const button = screen.getByTestId('button');
      const toggle = screen.getByText('Toggle externally');

      expect(button).not.toHaveAttribute('aria-invalid');
      const initialCallCount = validateSpy.mock.calls.length;

      fireEvent.click(toggle);

      expect(validateSpy.mock.calls.length).toBe(initialCallCount + 1);
      expect(validateSpy.mock.lastCall?.[0]).toBe(true);
      expect(button).toHaveAttribute('aria-invalid', 'true');
    });

    it('prop: validationMode=onBlur', () => {
      render(() => (
        <Field.Root
          validationMode="onBlur"
          validate={(value) => {
            const checked = value as boolean;
            return checked ? 'error' : null;
          }}
        >
          <Checkbox.Root data-testid="button" />
          <Field.Error data-testid="error" />
        </Field.Root>
      ));

      const button = screen.getByTestId('button');

      expect(button).not.toHaveAttribute('aria-invalid');

      fireEvent.click(button);
      fireEvent.blur(button);

      expect(button).toHaveAttribute('aria-invalid', 'true');
    });

    describe('Field.Label', () => {
      describe('explicit association', () => {
        it('when label and checkbox are siblings', () => {
          render(() => (
            <Field.Root>
              <Field.Label>Label</Field.Label>
              <Checkbox.Root />
            </Field.Root>
          ));

          const label = screen.getByText('Label');
          expect(label.getAttribute('id')).not.toBe(null);

          const input = document.querySelector('input[type="checkbox"]');
          expect(label.getAttribute('for')).toBe(input?.getAttribute('id'));

          const checkbox = screen.getByRole('checkbox');
          expect(checkbox.getAttribute('aria-labelledby')).toBe(label.getAttribute('id'));
          expect(checkbox).toHaveAttribute('aria-checked', 'false');

          fireEvent.click(label);
          expect(checkbox).toHaveAttribute('aria-checked', 'true');
        });
      });

      describe('implicit association', () => {
        it('sets `for` on the label', () => {
          render(() => (
            <Field.Root>
              <Field.Label data-testid="label">
                <Checkbox.Root />
                OK
              </Field.Label>
            </Field.Root>
          ));

          const label = screen.getByTestId('label');
          const input = document.querySelector('input[type="checkbox"]');
          expect(label.getAttribute('for')).not.toBe(null);
          expect(label.getAttribute('for')).toBe(input?.getAttribute('id'));

          const checkbox = screen.getByRole('checkbox');
          expect(label.getAttribute('id')).not.toBe(null);
          expect(checkbox.getAttribute('aria-labelledby')).toBe(label.getAttribute('id'));

          expect(checkbox).toHaveAttribute('aria-checked', 'false');
          fireEvent.click(screen.getByText('OK'));
          expect(checkbox).toHaveAttribute('aria-checked', 'true');
        });
      });
    });

    it('Field.Description', () => {
      render(() => (
        <Field.Root>
          <Checkbox.Root data-testid="button" aria-describedby="external-description" />
          <Field.Description data-testid="description" />
        </Field.Root>
      ));

      const internalInput = screen.getByRole<HTMLInputElement>('checkbox');

      expect(internalInput).toHaveAttribute(
        'aria-describedby',
        `external-description ${screen.getByTestId('description').id}`,
      );
    });
  });

  it('should change state when clicking the checkbox if it has a wrapping label', () => {
    render(() => (
      <label data-testid="label">
        <Checkbox.Root />
        Toggle
      </label>
    ));

    const [checkbox] = screen.getAllByRole('checkbox');

    expect(checkbox).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(checkbox);

    expect(checkbox).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(checkbox);

    expect(checkbox).toHaveAttribute('aria-checked', 'false');
  });

  it('sets `aria-labelledby` from a sibling label associated with the hidden input', () => {
    render(() => (
      <div>
        <label for="checkbox-input">Label</label>
        <Checkbox.Root id="checkbox-input" />
      </div>
    ));

    const label = screen.getByText('Label');
    expect(label.id).not.toBe('');
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-labelledby', label.id);
  });

  it('updates fallback `aria-labelledby` when the hidden input id changes', async () => {
    function TestCase() {
      const [id, setId] = createSignal('checkbox-input-a');

      return (
        <>
          <label for="checkbox-input-a">Label A</label>
          <label for="checkbox-input-b">Label B</label>
          <Checkbox.Root id={id()} />
          <button type="button" onClick={() => setId('checkbox-input-b')}>
            Toggle
          </button>
        </>
      );
    }

    render(() => <TestCase />);

    const checkbox = screen.getByRole('checkbox');
    const labelA = screen.getByText('Label A');

    expect(labelA.id).not.toBe('');
    expect(checkbox).toHaveAttribute('aria-labelledby', labelA.id);

    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }));

    const labelB = screen.getByText('Label B');

    await waitFor(() => {
      expect(checkbox).toHaveAttribute('aria-labelledby', labelB.id);
    });

    expect(labelB.id).not.toBe('');
    expect(labelB.id).not.toBe(labelA.id);
  });

  it('prefers `aria-label` over an associated label', () => {
    render(() => (
      <>
        <label>
          <Checkbox.Root aria-label="lease.pdf" />
          lease.pdf
        </label>
        <Field.Root>
          <Field.Label>
            <Checkbox.Root aria-label="notes.txt" />
            notes.txt
          </Field.Label>
        </Field.Root>
      </>
    ));

    const [nativeLabelled, fieldLabelled] = screen.getAllByRole('checkbox');
    expect(nativeLabelled).not.toHaveAttribute('aria-labelledby');
    expect(nativeLabelled).toHaveAccessibleName('lease.pdf');
    expect(fieldLabelled).not.toHaveAttribute('aria-labelledby');
    expect(fieldLabelled).toHaveAccessibleName('notes.txt');
  });

  it.each(['', ' ', '\n\t '])('ignores a blank `aria-label` (%j)', (ariaLabel) => {
    render(() => (
      <>
        <label>
          <Checkbox.Root aria-label={ariaLabel} />
          Native label
        </label>
        <Field.Root>
          <Field.Label>
            <Checkbox.Root aria-label={ariaLabel} />
            Field label
          </Field.Label>
        </Field.Root>
        <label for="blank-aria-label">Sibling label</label>
        <Checkbox.Root id="blank-aria-label" aria-label={ariaLabel} />
      </>
    ));

    const [nativeLabelled, fieldLabelled, siblingLabelled] = screen.getAllByRole('checkbox');
    expect(nativeLabelled).toHaveAccessibleName('Native label');
    expect(fieldLabelled).toHaveAccessibleName('Field label');
    expect(siblingLabelled).toHaveAccessibleName('Sibling label');
  });

  describe.each(['native', 'Field.Label'])('dynamic %s label', (labelType) => {
    function renderTestCase(initial: { ariaLabel?: string; showLabel?: boolean }) {
      const [props, setProps] = createSignal(initial);
      render(() => (
        <Field.Root>
          <Show when={props().showLabel ?? true}>
            {labelType === 'native' ? (
              <label for="dynamic-label">Associated label</label>
            ) : (
              <Field.Label>Associated label</Field.Label>
            )}
          </Show>
          <Checkbox.Root id="dynamic-label" aria-label={props().ariaLabel} />
        </Field.Root>
      ));
      return (next: { ariaLabel?: string; showLabel?: boolean }) => {
        setProps({ ...props(), ...next });
        flush();
      };
    }

    it('updates the accessible name when `aria-label` is added, cleared, or removed', () => {
      const setProps = renderTestCase({});
      const checkbox = screen.getByRole('checkbox');

      expect(checkbox).toHaveAccessibleName('Associated label');

      setProps({ ariaLabel: 'Custom name' });
      expect(checkbox).toHaveAccessibleName('Custom name');

      setProps({ ariaLabel: ' \n\t ' });
      expect(checkbox).toHaveAccessibleName('Associated label');

      setProps({ ariaLabel: 'Custom name' });
      expect(checkbox).toHaveAccessibleName('Custom name');

      setProps({ ariaLabel: undefined });
      expect(checkbox).toHaveAccessibleName('Associated label');
    });

    it('updates the accessible name when the associated label mounts and unmounts', () => {
      const setProps = renderTestCase({ showLabel: false });
      const checkbox = screen.getByRole('checkbox');

      expect(checkbox).toHaveAccessibleName('');

      setProps({ showLabel: true });
      expect(checkbox).toHaveAccessibleName('Associated label');

      setProps({ showLabel: false });
      expect(checkbox).toHaveAccessibleName('');
      expect(checkbox).not.toHaveAttribute('aria-labelledby');

      setProps({ ariaLabel: 'Custom name' });
      expect(checkbox).toHaveAccessibleName('Custom name');

      setProps({ showLabel: true, ariaLabel: 'Custom name' });
      expect(checkbox).toHaveAccessibleName('Custom name');

      setProps({ showLabel: false, ariaLabel: 'Custom name' });
      expect(checkbox).toHaveAccessibleName('Custom name');

      setProps({ showLabel: true, ariaLabel: undefined });
      expect(checkbox).toHaveAccessibleName('Associated label');
    });
  });

  it('can render a native button', async () => {
    const { container, user } = setup(() => <Checkbox.Root render="button" nativeButton />);

    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    expect(container.querySelector('button')).toBe(checkbox);

    await user.keyboard('[Tab]');
    expect(checkbox).toHaveFocus();

    await user.keyboard('[Enter]');
    expect(checkbox).toHaveAttribute('aria-checked', 'false');

    await user.keyboard('[Space]');
    expect(checkbox).toHaveAttribute('aria-checked', 'true');

    await user.click(checkbox);
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
  });

  hiddenInputSizeTests({
    createComponent: (props) => <Checkbox.Root {...props} />,
  });
});
