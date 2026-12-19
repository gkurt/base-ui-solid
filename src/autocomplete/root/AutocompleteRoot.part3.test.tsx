// Port of packages/react/src/autocomplete/root/AutocompleteRoot.test.tsx (lines 2192-end: prop:
// value, prop: submitOnItemClick, Form, object item stringification, Field). The earlier lines
// live in AutocompleteRoot.test.tsx and AutocompleteRoot.part2.test.tsx.
// Dropped:
// - 'server-renders only the inline input name for native FormData', 'server-renders only the
//   outside-popup input name for native FormData', 'server-renders the default popup input value
//   without a form name before hydration' (SSR / `renderToString`).
// Adapted: React state becomes signals, `key`ed lists drop the key, `render={<Input />}` becomes a
// render function, `render={<span />}` becomes `render="span"`, `act(fn)` becomes the `act` helper,
// the fake-timer renderer becomes `vi.useFakeTimers({ shouldAdvanceTime: true })`, and
// `createFormDataSpy` is a local helper (upstream: `#test-utils`). The controlled-burst case drops
// the `IS_REACT_ACT_ENVIRONMENT` toggle (React-only). The `skipIf(isJSDOM)` external `form` cases
// run here (jsdom submits them), as do the `skipIf(!isJSDOM)` validationMode cases. The cases that
// use upstream's fake-timer renderer sit in nested `with fake timers` describes, and the Field
// cases share a `FieldOptions` popup fixture.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Autocomplete } from '..';
import { Field } from '../../field';
import { Form } from '../../form';
import { Input } from '../../input';
import { act, flushMicrotasks, setupUser } from '../../combobox/testUtils';

function createFormDataSpy(name: string) {
  return vi.fn((event: SubmitEvent) => {
    event.preventDefault();
    return new FormData(event.currentTarget as HTMLFormElement).get(name);
  });
}

function useFakeTimers() {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(async () => {
    await vi.runOnlyPendingTimersAsync();
    vi.useRealTimers();
  });
}

describe('<Autocomplete.Root />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('prop: value', () => {
    it('treats a controlled null value as an empty query', async () => {
      render(() => (
        <Autocomplete.Root mode="both" value={null as never} items={['apple']} defaultOpen>
          <Autocomplete.Input />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  {(item: string) => <Autocomplete.Item value={item}>{item}</Autocomplete.Item>}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      expect(screen.getByRole('combobox')).toHaveValue('');
      expect(screen.getByRole('option', { name: 'apple' })).not.toBe(null);
    });

    it.each([
      { mode: 'none' as const },
      { mode: 'list' as const },
      { mode: 'inline' as const },
      { mode: 'both' as const },
    ])(
      'delivers a burst of controlled input without exceeding the update depth (mode="$mode")',
      async ({ mode }) => {
        const handleValueChange = vi.fn();

        function Controlled() {
          const [value, setValue] = signal('');
          return (
            <Autocomplete.Root
              mode={mode}
              value={value()}
              onValueChange={(nextValue) => {
                handleValueChange(nextValue);
                setValue(nextValue);
              }}
            >
              <Autocomplete.Input />
            </Autocomplete.Root>
          );
        }

        render(() => <Controlled />);

        const input = screen.getByRole<HTMLInputElement>('combobox');
        const setNativeValue = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!;
        const errors: string[] = [];
        const handleError = (event: ErrorEvent) => {
          errors.push(String(event.error?.message ?? event.message));
          event.preventDefault();
        };
        const expectedValues = Array.from({ length: 120 }, (_, index) => 'x'.repeat(index + 1));

        window.addEventListener('error', handleError);
        try {
          expectedValues.forEach((nextValue) => {
            setNativeValue.call(input, nextValue);
            input.dispatchEvent(new Event('input', { bubbles: true }));
          });

          await waitFor(() => {
            expect(input).toHaveValue(expectedValues[expectedValues.length - 1]);
          });
        } finally {
          window.removeEventListener('error', handleError);
        }

        expect(errors).toEqual([]);
        expect(handleValueChange.mock.calls.map(([nextValue]) => nextValue)).toEqual(
          expectedValues,
        );
      },
    );
  });

  describe('prop: submitOnItemClick', () => {
    it('prevents submit on Enter when an item is highlighted by default (false)', async () => {
      const handleSubmit = createFormDataSpy('search');

      const user = setupUser();
      render(() => (
        <form onSubmit={handleSubmit}>
          <Field.Root name="search">
            <Autocomplete.Root items={['apple', 'banana']} autoHighlight>
              <Autocomplete.Input />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
        </form>
      ));

      const input = screen.getByRole('combobox');
      await user.click(screen.getByRole('combobox'));
      await user.type(input, 'a'); // open and highlight first
      await user.keyboard('{Enter}');

      expect(handleSubmit).not.toHaveBeenCalled();
    });

    it('when true, clicking with pointer submits the owning form', async () => {
      const handleSubmit = createFormDataSpy('q');

      const user = setupUser();
      render(() => (
        <form onSubmit={handleSubmit}>
          <Field.Root name="q">
            <Autocomplete.Root items={['alpha', 'alpine']} submitOnItemClick>
              <Autocomplete.Input />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
        </form>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.type(input, 'al');

      const alphaButton = screen.getByRole('option', { name: 'alpha' });
      await user.click(alphaButton);

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('alpha');
    });

    it('submits the form of the input when only the input is inside the form', async () => {
      const handleSubmit = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
      });

      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['alpha']} submitOnItemClick>
          {/* The hidden input renders after the children, outside this form. */}
          <form onSubmit={handleSubmit}>
            <Autocomplete.Input />
          </form>
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  <Autocomplete.Item value="alpha">alpha</Autocomplete.Item>
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      await user.type(screen.getByRole('combobox'), 'a');
      await user.click(screen.getByRole('option', { name: 'alpha' }));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
    });

    it('submits its own form when an unscoped control in another form owns the validation ref', async () => {
      const handleSubmit = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
      });
      const handleOtherSubmit = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
      });

      const user = setupUser();
      render(() => (
        <>
          <form onSubmit={handleSubmit}>
            <Autocomplete.Root items={['alpha']} submitOnItemClick>
              <Autocomplete.Input />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      <Autocomplete.Item value="alpha">alpha</Autocomplete.Item>
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </form>
          <form onSubmit={handleOtherSubmit}>
            <Input aria-label="Unrelated input" />
          </form>
        </>
      ));

      await user.type(screen.getByRole('combobox'), 'a');
      await user.click(screen.getByRole('option', { name: 'alpha' }));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleOtherSubmit).not.toHaveBeenCalled();
    });

    it('when true, pressing Enter in the Input submits the owning form when an item is highlighted', async () => {
      const handleSubmit = createFormDataSpy('q');

      const user = setupUser();
      render(() => (
        <form onSubmit={handleSubmit}>
          <Field.Root name="q">
            <Autocomplete.Root items={['alpha', 'alpine']} submitOnItemClick>
              <Autocomplete.Input />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
        </form>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.type(input, 'al');
      await user.keyboard('{ArrowDown}');

      const alphaButton = screen.getByRole('option', { name: 'alpha' });
      expect(alphaButton).toHaveAttribute('data-highlighted');

      await user.keyboard('{Enter}');

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('alpha');
    });

    it('when true, clicking with pointer submits an associated external form when `form` is provided', async () => {
      const handleSubmit = createFormDataSpy('q');

      const user = setupUser();
      render(() => (
        <>
          <form id="external-form" onSubmit={handleSubmit} />
          <Autocomplete.Root
            items={['alpha', 'alpine']}
            name="q"
            form="external-form"
            submitOnItemClick
          >
            <Autocomplete.Input />
            <Autocomplete.Portal>
              <Autocomplete.Positioner>
                <Autocomplete.Popup>
                  <Autocomplete.List>
                    {(item: string) => <Autocomplete.Item value={item}>{item}</Autocomplete.Item>}
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          </Autocomplete.Root>
        </>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.type(input, 'al');
      await user.click(screen.getByRole('option', { name: 'alpha' }));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('alpha');
    });

    it('focusing the listbox should keep the input focused and maintain functionality', async () => {
      const handleSubmit = createFormDataSpy('q');

      const user = setupUser();
      render(() => (
        <form onSubmit={handleSubmit}>
          <Field.Root name="q">
            <Autocomplete.Root items={['alpha', 'alpine']} submitOnItemClick>
              <Autocomplete.Input />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List data-testid="listbox">
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
        </form>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.type(input, 'al');
      await user.keyboard('{ArrowDown}');

      const listbox = screen.getByRole('listbox');
      const alphaOption = screen.getByRole('option', { name: 'alpha' });
      await waitFor(() => {
        expect(alphaOption).toHaveAttribute('data-highlighted');
      });

      await act(() => {
        listbox.focus();
      });
      expect(input).toHaveFocus();

      await user.keyboard('{Enter}');

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('alpha');
    });
  });

  describe('Form', () => {
    it('submits the typed input value when wrapped in Field.Root', async () => {
      const handleSubmit = createFormDataSpy('search');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="search">
            <Autocomplete.Root>
              <Autocomplete.Input data-testid="input" />
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const input = screen.getByTestId('input');
      await user.type(input, 'hello world');
      await user.click(screen.getByText('Submit'));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('hello world');
    });

    it('submits the typed input value when name is provided on Autocomplete.Root', async () => {
      const handleSubmit = createFormDataSpy('query');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="query">
            <Autocomplete.Root>
              <Autocomplete.Input data-testid="input" />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      <Autocomplete.Item value="base-ui">base-ui</Autocomplete.Item>
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit" data-testid="submit-btn">
            Submit
          </button>
        </Form>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.type(input, 'base ui');

      expect(input.getAttribute('name'), 'input should have name attribute').toBe('query');
      expect(input.value, 'input should have typed value').toBe('base ui');

      await user.click(screen.getByText('Submit'));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('base ui');
    });

    it('submits the popup input value through native FormData when rendering a field-aware input', async () => {
      const handleSubmit = createFormDataSpy('search');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="search">
            <Autocomplete.Root items={['alpha', 'alpine']}>
              <Autocomplete.Trigger>
                <Autocomplete.Value />
              </Autocomplete.Trigger>
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.Input
                      render={(props) => <Input {...(props as any)} data-testid="input" />}
                    />
                    <Autocomplete.List>
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      await user.click(screen.getByRole('combobox'));
      const input = await screen.findByTestId('input');
      expect(input).not.toHaveAttribute('name');

      await user.click(screen.getByRole('option', { name: 'alpha' }));

      await waitFor(() => {
        expect(screen.getByRole('combobox')).toHaveTextContent('alpha');
      });

      await user.click(screen.getByText('Submit'));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('alpha');
    });

    it('submits the inline input value through native FormData', async () => {
      const handleSubmit = createFormDataSpy('search');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="search">
            <Autocomplete.Root items={['alpha', 'alpine']} inline>
              <Autocomplete.Input data-testid="input" />
              <Autocomplete.List>
                {(item: string) => <Autocomplete.Item value={item}>{item}</Autocomplete.Item>}
              </Autocomplete.List>
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const input = screen.getByTestId('input');
      expect(input).toHaveAttribute('name', 'search');

      const hiddenInput = screen.getByRole('textbox', { hidden: true });
      expect(hiddenInput).not.toHaveAttribute('name');

      await user.type(input, 'alp');
      await user.click(screen.getByText('Submit'));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('alp');
    });

    it('submits a default popup input value through native FormData before the popup opens', async () => {
      const handleSubmit = createFormDataSpy('search');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="search">
            <Autocomplete.Root items={['alpha', 'alpine']} defaultValue="alpha">
              <Autocomplete.Trigger>
                <Autocomplete.Value />
              </Autocomplete.Trigger>
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.Input
                      render={(props) => <Input {...(props as any)} data-testid="input" />}
                    />
                    <Autocomplete.List>
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      await user.click(screen.getByText('Submit'));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('alpha');
    });

    it('submits to an external form when `form` is provided', async () => {
      const handleSubmit = createFormDataSpy('query');

      const user = setupUser();
      render(() => (
        <>
          <form id="external-form" onSubmit={handleSubmit}>
            <button type="submit">Submit</button>
          </form>
          <Autocomplete.Root name="query" form="external-form">
            <Autocomplete.Input data-testid="input" />
          </Autocomplete.Root>
        </>
      ));

      await user.type(screen.getByTestId('input'), 'base ui');
      await user.click(screen.getByText('Submit'));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('base ui');
    });

    it('triggers native validation when required and empty', async () => {
      const user = setupUser();
      render(() => (
        <Form>
          <Field.Root name="auto" data-testid="field">
            <Autocomplete.Root required>
              <Autocomplete.Input data-testid="input" />
            </Autocomplete.Root>
            <Field.Error match="valueMissing" data-testid="error">
              required
            </Field.Error>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      expect(screen.queryByTestId('error')).toBe(null);

      await user.click(screen.getByText('Submit'));

      const error = screen.getByTestId('error');
      expect(error).toHaveTextContent('required');
    });

    describe('with fake timers', () => {
      useFakeTimers();

      it('clears external errors on change', async () => {
        const user = setupUser();
        render(() => (
          <Form
            errors={{
              autocomplete: 'test',
            }}
          >
            <Field.Root name="autocomplete">
              <Autocomplete.Root>
                <Autocomplete.Input data-testid="input" />
                <Autocomplete.Portal>
                  <Autocomplete.Positioner>
                    <Autocomplete.Popup>
                      <Autocomplete.List>
                        <Autocomplete.Item value="a">a</Autocomplete.Item>
                        <Autocomplete.Item value="b">b</Autocomplete.Item>
                      </Autocomplete.List>
                    </Autocomplete.Popup>
                  </Autocomplete.Positioner>
                </Autocomplete.Portal>
              </Autocomplete.Root>
              <Field.Error data-testid="error" />
            </Field.Root>
          </Form>
        ));

        expect(screen.getByTestId('error')).toHaveTextContent('test');

        const input = screen.getByTestId('input');
        expect(input).toHaveAttribute('aria-invalid', 'true');

        await user.type(input, 'test input');
        await flushMicrotasks();

        expect(screen.queryByTestId('error')).toBe(null);
        expect(input).not.toHaveAttribute('aria-invalid');
      });
    });

    it('submits the input value directly (not selection value)', async () => {
      const handleSubmit = createFormDataSpy('search');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="search">
            <Autocomplete.Root>
              <Autocomplete.Input data-testid="input" />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      <Autocomplete.Item value="apple">apple</Autocomplete.Item>
                      <Autocomplete.Item value="banana">banana</Autocomplete.Item>
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const input = screen.getByTestId('input');
      // Type something that doesn't exactly match any option
      await user.type(input, 'appl');
      await user.click(screen.getByText('Submit'));

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('appl');
    });

    it('Enter submits when no item is highlighted', async () => {
      const handleSubmit = createFormDataSpy('search');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="search">
            <Autocomplete.Root items={['alpha', 'beta']} openOnInputClick>
              <Autocomplete.Input />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      await user.click(screen.getByRole('combobox'));
      await user.keyboard('{Enter}');

      expect(handleSubmit).toHaveBeenCalledTimes(1);
    });

    it('pressing Enter in the Input submits the owning form when no item is highlighted', async () => {
      const handleSubmit = createFormDataSpy('q');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="q">
            <Autocomplete.Root items={['alpha', 'alpine']} submitOnItemClick>
              <Autocomplete.Input />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit">Submit</button>
        </Form>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.type(input, 'xyz');
      await user.keyboard('{Enter}');

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('xyz');
    });

    it('pressing Enter in the List when it has focus submits the owning form', async () => {
      const handleSubmit = createFormDataSpy('q');

      const user = setupUser();
      render(() => (
        <Form onSubmit={handleSubmit}>
          <Field.Root name="q">
            <Autocomplete.Root items={['alpha', 'alpine']} submitOnItemClick>
              <Autocomplete.Input />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      {(item: string) => (
                        <Autocomplete.Item value={item}>{item}</Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
        </Form>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.type(input, 'al');
      await user.keyboard('{ArrowDown}');

      const alphaButton = screen.getByRole('option', { name: 'alpha' });
      expect(alphaButton).toHaveAttribute('data-highlighted');

      const list = screen.getByRole('listbox');
      await act(() => {
        list.focus();
      });

      await user.keyboard('{Enter}');

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.results.at(-1)?.value).toBe('alpha');
    });
  });

  describe('object item stringification', () => {
    it('filters and displays using label for {label} objects', async () => {
      const items = [{ label: 'United States' }, { label: 'Canada' }, { label: 'Australia' }];

      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={items}>
          <Autocomplete.Input data-testid="input" />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  {(item: { label: string }) => (
                    <Autocomplete.Item value={item}>{item.label}</Autocomplete.Item>
                  )}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      const input = screen.getByTestId('input');
      await user.click(input);
      await user.type(input, 'can');

      // Should match the item by its label, not its value
      await waitFor(() => {
        expect(screen.getAllByRole('option')).toHaveLength(1);
      });
      await user.click(screen.getByRole('option', { name: 'Canada' }));

      expect(input).toHaveValue('Canada');
    });

    it('uses itemToStringValue when object lacks label', async () => {
      const items = [{ country: 'United States' }, { country: 'Canada' }, { country: 'Australia' }];

      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={items} itemToStringValue={(i) => i.country}>
          <Autocomplete.Input data-testid="input" />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  {(item: { country: string }) => (
                    <Autocomplete.Item value={item}>{item.country}</Autocomplete.Item>
                  )}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      const input = screen.getByTestId('input');
      await user.click(input);
      await user.type(input, 'can');

      // Should match by the provided itemToStringValue mapping
      await waitFor(() => {
        expect(screen.getAllByRole('option')).toHaveLength(1);
      });
      await user.keyboard('{ArrowDown}');
      await user.keyboard('{Enter}');

      expect(input).toHaveValue('Canada');
    });

    it('filters and displays using value for {value} objects', async () => {
      const items = [{ value: 'United States' }, { value: 'Canada' }, { value: 'Australia' }];

      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={items}>
          <Autocomplete.Input data-testid="input" />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  {(item: { value: string }) => (
                    <Autocomplete.Item value={item}>{item.value}</Autocomplete.Item>
                  )}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      const input = screen.getByTestId('input');
      await user.type(input, 'can');

      await waitFor(() => {
        expect(screen.getAllByRole('option')).toHaveLength(1);
      });
      await user.click(screen.getByRole('option', { name: 'Canada' }));

      expect(input).toHaveValue('Canada');
    });
  });

  describe('Field', () => {
    function FieldOptions() {
      return (
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.List>
                <Autocomplete.Item value="">Select</Autocomplete.Item>
                <Autocomplete.Item value="1">Option 1</Autocomplete.Item>
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      );
    }

    it('sets `required` on the visible input', async () => {
      render(() => (
        <Field.Root>
          <Autocomplete.Root required>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner />
            </Autocomplete.Portal>
          </Autocomplete.Root>
        </Field.Root>
      ));

      expect(screen.getByTestId('input')).toHaveAttribute('required');
    });

    it('[data-touched]', async () => {
      render(() => (
        <Field.Root>
          <Autocomplete.Root>
            <Autocomplete.Input data-testid="input" />
            <FieldOptions />
          </Autocomplete.Root>
        </Field.Root>
      ));

      const input = screen.getByTestId('input');

      expect(input).not.toHaveAttribute('data-touched');

      fireEvent.focus(input);
      fireEvent.blur(input);

      await flushMicrotasks();

      expect(input).toHaveAttribute('data-touched', '');
    });

    describe('with fake timers', () => {
      useFakeTimers();

      it('[data-dirty]', async () => {
        const user = setupUser();
        render(() => (
          <Field.Root>
            <Autocomplete.Root>
              <Autocomplete.Input data-testid="input" />
              <FieldOptions />
            </Autocomplete.Root>
          </Field.Root>
        ));

        const input = screen.getByTestId('input');

        expect(input).not.toHaveAttribute('data-dirty');

        await user.type(input, 'test');
        await flushMicrotasks();

        expect(input).toHaveAttribute('data-dirty', '');
      });

      it('adds [data-filled] attribute when input has content', async () => {
        const user = setupUser();
        render(() => (
          <Field.Root>
            <Autocomplete.Root>
              <Autocomplete.Input data-testid="input" />
              <FieldOptions />
            </Autocomplete.Root>
          </Field.Root>
        ));

        const input = screen.getByTestId('input');

        expect(input).not.toHaveAttribute('data-filled');

        await user.type(input, 'test input');
        await flushMicrotasks();

        expect(input).toHaveAttribute('data-filled', '');
      });
    });

    it('adds [data-filled] attribute when already filled with defaultValue', async () => {
      render(() => (
        <Field.Root>
          <Autocomplete.Root defaultValue="initial value">
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner>
                <Autocomplete.Popup>
                  <Autocomplete.List>
                    <Autocomplete.Item value="1">Option 1</Autocomplete.Item>
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          </Autocomplete.Root>
        </Field.Root>
      ));

      const input = screen.getByTestId('input');

      expect(input).toHaveAttribute('data-filled');
    });

    it('[data-focused]', async () => {
      render(() => (
        <Field.Root>
          <Autocomplete.Root>
            <Autocomplete.Input data-testid="input" />
            <FieldOptions />
          </Autocomplete.Root>
        </Field.Root>
      ));

      const input = screen.getByTestId('input');

      expect(input).not.toHaveAttribute('data-focused');

      fireEvent.focus(input);

      expect(input).toHaveAttribute('data-focused', '');

      fireEvent.blur(input);

      expect(input).not.toHaveAttribute('data-focused');
    });

    it('[data-invalid]', async () => {
      render(() => (
        <Field.Root invalid>
          <Autocomplete.Root>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner>
                <Autocomplete.Popup>
                  <Autocomplete.List>
                    <Autocomplete.Item value="1">Option 1</Autocomplete.Item>
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          </Autocomplete.Root>
        </Field.Root>
      ));

      const input = screen.getByTestId('input');

      expect(input).toHaveAttribute('data-invalid', '');
    });

    it('[data-valid]', async () => {
      const user = setupUser();
      render(() => (
        <Field.Root validationMode="onBlur">
          <Autocomplete.Root required>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner>
                <Autocomplete.Popup>
                  <Autocomplete.List>
                    <Autocomplete.Item value="1">Option 1</Autocomplete.Item>
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          </Autocomplete.Root>
        </Field.Root>
      ));

      const input = screen.getByRole('combobox');
      expect(input).not.toHaveAttribute('data-valid');
      expect(input).not.toHaveAttribute('data-invalid');

      await user.type(input, 'ok');
      await act(async () => input.blur());
      await flushMicrotasks();

      expect(input).toHaveAttribute('data-valid', '');
      expect(input).not.toHaveAttribute('data-invalid');
    });

    it('prop: validate', async () => {
      render(() => (
        <Field.Root validationMode="onBlur" validate={() => 'error'}>
          <Autocomplete.Root>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner />
            </Autocomplete.Portal>
          </Autocomplete.Root>
        </Field.Root>
      ));

      const input = screen.getByTestId('input');
      expect(input).not.toHaveAttribute('aria-invalid');

      fireEvent.focus(input);
      fireEvent.blur(input);
      await flushMicrotasks();
      expect(input).toHaveAttribute('aria-invalid', 'true');
    });

    it('prop: validationMode=onSubmit', async () => {
      const user = setupUser();
      render(() => (
        <Form>
          <Field.Root
            validate={(value) => {
              return value === 'one' ? 'error' : null;
            }}
          >
            <Autocomplete.Root required>
              <Autocomplete.Input data-testid="input" />
              <Autocomplete.Portal>
                <Autocomplete.Positioner>
                  <Autocomplete.Popup>
                    <Autocomplete.List>
                      <Autocomplete.Item value="one">Option 1</Autocomplete.Item>
                      <Autocomplete.Item value="two">Option 2</Autocomplete.Item>
                    </Autocomplete.List>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </Field.Root>
          <button type="submit">submit</button>
        </Form>
      ));

      const input = screen.getByTestId('input');
      expect(input).not.toHaveAttribute('aria-invalid');

      await user.click(screen.getByText('submit'));
      expect(input).toHaveAttribute('aria-invalid', 'true');

      await user.type(input, 'two');
      expect(input).not.toHaveAttribute('aria-invalid');

      await user.clear(input);
      await user.type(input, 'one');
      expect(input).toHaveAttribute('aria-invalid', 'true');

      await user.clear(input);
      await user.type(input, 'three');
      expect(input).not.toHaveAttribute('aria-invalid');
    });

    it('prop: validationMode=onChange', async () => {
      const user = setupUser();
      render(() => (
        <Field.Root
          validationMode="onChange"
          validate={(value) => {
            return value === 'invalid' ? 'error' : null;
          }}
        >
          <Autocomplete.Root>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner>
                <Autocomplete.Popup>
                  <Autocomplete.List>
                    <Autocomplete.Item value="valid">Valid Option</Autocomplete.Item>
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          </Autocomplete.Root>
        </Field.Root>
      ));

      const input = screen.getByTestId('input');

      expect(input).not.toHaveAttribute('aria-invalid');

      await user.type(input, 'invalid');

      expect(input).toHaveAttribute('aria-invalid', 'true');
    });

    it('prop: validationMode=onBlur', async () => {
      const user = setupUser();
      render(() => (
        <Field.Root
          validationMode="onBlur"
          validate={(value) => {
            return value === 'invalid' ? 'error' : null;
          }}
        >
          <Autocomplete.Root>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner>
                <Autocomplete.Popup>
                  <Autocomplete.List>
                    <Autocomplete.Item value="valid">Valid Option</Autocomplete.Item>
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          </Autocomplete.Root>
          <Field.Error data-testid="error" />
        </Field.Root>
      ));

      const input = screen.getByTestId('input');

      expect(input).not.toHaveAttribute('aria-invalid');

      await user.type(input, 'invalid');

      fireEvent.blur(input);

      await waitFor(() => {
        expect(input).toHaveAttribute('aria-invalid', 'true');
      });
    });

    it('Field.Label', async () => {
      render(() => (
        <Field.Root>
          <Autocomplete.Root>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner />
            </Autocomplete.Portal>
          </Autocomplete.Root>
          <Field.Label data-testid="label" render="span" nativeLabel={false} />
        </Field.Root>
      ));

      expect(screen.getByTestId('input')).toHaveAttribute(
        'aria-labelledby',
        screen.getByTestId('label').id,
      );
    });

    it('Field.Description', async () => {
      render(() => (
        <Field.Root>
          <Autocomplete.Root>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner />
            </Autocomplete.Portal>
          </Autocomplete.Root>
          <Field.Description data-testid="description" />
        </Field.Root>
      ));

      expect(screen.getByTestId('input')).toHaveAttribute(
        'aria-describedby',
        screen.getByTestId('description').id,
      );
    });
  });
});
