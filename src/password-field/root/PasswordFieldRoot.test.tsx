// Port of packages/react/src/password-field/root/PasswordFieldRoot.test.tsx
// Solid: `act` becomes a direct call followed by `flush()`, `setProps`/`React.useState` become
// signals, `render={<span />}` becomes a tag name, `ReactDOM.createPortal` becomes `<Portal mount>`
// and a render element that mounts its input later is a render function with a `<Show>`.
// `React.memo` wrappers are dropped: Solid components never re-render.
// The server-rendering cases render PasswordFieldRoot.fixtures.tsx on the server.
// "submission in a browser" (`skipIf(isJSDOM)`): React's `IS_REACT_ACT_ENVIRONMENT` toggle has no
// counterpart, and "hides a revealed password on a submit dispatched in a transition" calls
// `requestSubmit()` directly (Solid has no `React.startTransition` to dispatch it from).
import { createSignal, onCleanup, onSettled, Show } from 'solid-js';
import { Portal } from '@solidjs/web';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, renderToString, screen, wait, waitFor } from 'test-utils';
import { PasswordFieldInField, PasswordFieldWithToggle } from './PasswordFieldRoot.fixtures';
import { isJSDOM } from '../../base-utils/testUtils';
import { PasswordFieldPreview as PasswordField } from '..';
import { Field } from '../../field';
import { Fieldset } from '../../fieldset';
import { REASONS } from '../../internals/reasons';

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

describe('<PasswordField.Root />', () => {
  function clickToggle() {
    screen.getByRole('button').click();
    flush();
  }

  describe('visibility state', () => {
    it('is hidden by default', () => {
      render(() => (
        <PasswordField.Root>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
      expect(document.querySelector('input')).toHaveAttribute('type', 'password');
    });

    it('respects defaultRevealed (uncontrolled)', () => {
      render(() => (
        <PasswordField.Root defaultRevealed>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      expect(document.querySelector('input')).toHaveAttribute('type', 'text');
    });

    it('respects revealed (controlled)', () => {
      const [revealed, setRevealed] = createSignal(false);
      render(() => (
        <PasswordField.Root revealed={revealed()}>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      const input = document.querySelector('input')!;
      expect(input).toHaveAttribute('type', 'password');

      setRevealed(true);
      flush();
      expect(input).toHaveAttribute('type', 'text');
    });

    it('does not flip the type locally when controlled (click only notifies)', () => {
      const onRevealedChange = vi.fn();
      render(() => (
        <PasswordField.Root revealed={false} onRevealedChange={onRevealedChange}>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      const input = document.querySelector('input')!;

      clickToggle();

      expect(onRevealedChange.mock.calls.length).toBe(1);
      expect(onRevealedChange.mock.calls[0][0]).toBe(true);
      expect(input).toHaveAttribute('type', 'password');
    });
  });

  describe('prop: onRevealedChange', () => {
    it('fires when the toggle is pressed', () => {
      const onRevealedChange = vi.fn();
      render(() => (
        <PasswordField.Root onRevealedChange={onRevealedChange}>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      clickToggle();

      expect(onRevealedChange.mock.calls.length).toBe(1);
      expect(onRevealedChange.mock.calls[0][0]).toBe(true);
      expect(onRevealedChange.mock.calls[0][1].reason).toBe(REASONS.none);
      expect(onRevealedChange.mock.calls[0][1].event).toBeInstanceOf(MouseEvent);
      expect(onRevealedChange.mock.calls[0][1].trigger).toBe(screen.getByRole('button'));
    });

    it('does not change visibility when the event is canceled', () => {
      const onRevealedChange = vi.fn(
        (_revealed: boolean, eventDetails: PasswordField.Root.ChangeEventDetails) => {
          eventDetails.cancel();
        },
      );

      render(() => (
        <PasswordField.Root onRevealedChange={onRevealedChange}>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      clickToggle();

      expect(onRevealedChange.mock.calls.length).toBe(1);
      expect(document.querySelector('input')).toHaveAttribute('type', 'password');
    });
  });

  describe('prop: disabled', () => {
    it('disables the input and the toggle', () => {
      const onRevealedChange = vi.fn();
      render(() => (
        <PasswordField.Root disabled onRevealedChange={onRevealedChange}>
          <PasswordField.Input />
          <PasswordField.Toggle nativeButton={false} render="span" />
        </PasswordField.Root>
      ));

      const input = document.querySelector('input')!;
      const button = screen.getByRole('button');

      expect(input).toBeDisabled();
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAttribute('data-disabled');

      button.click();
      flush();

      expect(onRevealedChange.mock.calls.length).toBe(0);
    });
  });

  describe('prop: id', () => {
    it('sets the id of the input and points aria-controls at it', () => {
      const [id, setId] = createSignal('first');
      render(() => (
        <PasswordField.Root id={id()}>
          <PasswordField.Group data-testid="group">
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Group>
        </PasswordField.Root>
      ));

      expect(document.querySelector('input')).toHaveAttribute('id', 'first');
      expect(screen.getByRole('button')).toHaveAttribute('aria-controls', 'first');
      expect(screen.getByTestId('group')).not.toHaveAttribute('id');

      setId('second');
      flush();

      expect(document.querySelector('input')).toHaveAttribute('id', 'second');
      expect(screen.getByRole('button')).toHaveAttribute('aria-controls', 'second');
    });
  });

  it('generates an id that is present in server-rendered markup', async () => {
    await renderToString(PasswordFieldWithToggle);

    const input = document.querySelector('input')!;
    expect(input.id).not.toBe('');
    expect(screen.getByRole('button')).toHaveAttribute('aria-controls', input.id);
  });

  describe('Fieldset integration', () => {
    it('is disabled by a surrounding Fieldset.Root without a Field.Root', () => {
      const onRevealedChange = vi.fn();
      render(() => (
        <Fieldset.Root disabled>
          <PasswordField.Root onRevealedChange={onRevealedChange}>
            <PasswordField.Input />
            <PasswordField.Toggle nativeButton={false} render="span" />
          </PasswordField.Root>
        </Fieldset.Root>
      ));

      const input = document.querySelector('input')!;
      const toggle = screen.getByRole('button');
      expect(input).toHaveAttribute('type', 'password');

      toggle.click();
      flush();

      expect(input).toHaveAttribute('type', 'password');
      expect(onRevealedChange.mock.calls.length).toBe(0);
    });
  });

  describe('Field integration', () => {
    it('is disabled by a surrounding Field.Root', () => {
      render(() => (
        <Field.Root disabled>
          <PasswordField.Root>
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </Field.Root>
      ));

      expect(document.querySelector('input')).toBeDisabled();
      expect(screen.getByRole('button')).toBeDisabled();
    });

    it('uses the id from Field.Root in server-rendered markup and keeps it after mount', async () => {
      const { hydrate } = await renderToString(PasswordFieldInField);

      const serverId = document.querySelector('input')!.id;
      expect(serverId).not.toBe('');
      expect(screen.getByRole('button')).toHaveAttribute('aria-controls', serverId);
      expect(screen.getByText('Password')).toHaveAttribute('for', serverId);

      hydrate();
      await wait(0);

      expect(document.querySelector('input')).toHaveAttribute('id', serverId);
      expect(screen.getByRole('button')).toHaveAttribute('aria-controls', serverId);
      expect(screen.getByText('Password')).toHaveAttribute('for', serverId);
    });

    it('registers an explicit id with Field.Root', () => {
      render(() => (
        <Field.Root>
          <Field.Label>Password</Field.Label>
          <PasswordField.Root id="password">
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </Field.Root>
      ));

      expect(document.querySelector('input')).toHaveAttribute('id', 'password');
      expect(screen.getByRole('button')).toHaveAttribute('aria-controls', 'password');
      expect(screen.getByText('Password')).toHaveAttribute('for', 'password');
    });
  });

  describe('form integration', () => {
    function preventSubmit(event: Event) {
      event.preventDefault();
    }

    it.each([
      { name: 'masked', defaultRevealed: false, initialType: 'password', revealedType: 'text' },
      { name: 'revealed', defaultRevealed: true, initialType: 'text', revealedType: 'password' },
    ])(
      'restores the initial visibility when the form is reset and it was initially $name',
      ({ defaultRevealed, initialType, revealedType }) => {
        const onRevealedChange = vi.fn();
        render(() => (
          <form onSubmit={preventSubmit}>
            <PasswordField.Root defaultRevealed={defaultRevealed} onRevealedChange={onRevealedChange}>
              <PasswordField.Input />
              <PasswordField.Toggle />
            </PasswordField.Root>
          </form>
        ));

        const input = document.querySelector('input')!;
        clickToggle();
        expect(input).toHaveAttribute('type', revealedType);

        fireEvent.reset(input.form!);

        expect(input).toHaveAttribute('type', initialType);
        expect(onRevealedChange.mock.calls.length).toBe(2);
        expect(onRevealedChange.mock.lastCall?.[0]).toBe(defaultRevealed);
        expect(onRevealedChange.mock.lastCall?.[1].reason).toBe(REASONS.formReset);
      },
    );

    it('does not restore the visibility when the form-reset change is canceled', () => {
      render(() => (
        <form onSubmit={preventSubmit}>
          <PasswordField.Root
            onRevealedChange={(_revealed, eventDetails) => {
              if (eventDetails.reason === REASONS.formReset) {
                eventDetails.cancel();
              }
            }}
          >
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </form>
      ));

      const input = document.querySelector('input')!;
      clickToggle();
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.reset(input.form!);

      expect(input).toHaveAttribute('type', 'text');
    });

    it.each([
      {
        name: 'cancels it',
        onReset: (event: Event) => event.preventDefault(),
        keepsValue: true,
      },
      {
        name: 'stops its propagation',
        onReset: (event: Event) => event.stopPropagation(),
        keepsValue: false,
      },
    ])(
      'restores the visibility when an onReset handler $name, which only affects the native reset',
      async ({ onReset, keepsValue }) => {
        const user = userEvent.setup();
        const onRevealedChange = vi.fn();
        render(() => (
          <form onReset={onReset}>
            <PasswordField.Root onRevealedChange={onRevealedChange}>
              <PasswordField.Input defaultValue="hunter" />
              <PasswordField.Toggle />
            </PasswordField.Root>
          </form>
        ));

        const input = document.querySelector('input')!;
        clickToggle();
        await user.type(input, '2');
        flush();
        expect(input).toHaveAttribute('type', 'text');

        // Runs the browser's reset, which `fireEvent.reset` doesn't.
        input.form!.reset();
        flush();

        expect(input).toHaveValue(keepsValue ? 'hunter2' : 'hunter');
        expect(input).toHaveAttribute('type', 'password');
        expect(onRevealedChange.mock.lastCall?.[1].reason).toBe(REASONS.formReset);
      },
    );

    it('resets a controlled visibility through onRevealedChange', () => {
      function App() {
        const [revealed, setRevealed] = createSignal(false);
        return (
          <form onSubmit={preventSubmit}>
            <PasswordField.Root revealed={revealed()} onRevealedChange={(next) => setRevealed(next)}>
              <PasswordField.Input />
              <PasswordField.Toggle />
            </PasswordField.Root>
          </form>
        );
      }

      render(() => <App />);
      const input = document.querySelector('input')!;
      clickToggle();
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.reset(input.form!);

      expect(input).toHaveAttribute('type', 'password');
    });

    it('follows a `form` attribute changed by a re-render of only the input', () => {
      const [form, setForm] = createSignal('a');

      render(() => (
        <>
          <form id="a" onSubmit={preventSubmit} />
          <form id="b" onSubmit={preventSubmit} />
          <PasswordField.Root>
            <PasswordField.Input form={form()} />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </>
      ));

      const input = document.querySelector('input')!;
      clickToggle();
      setForm('b');
      flush();
      expect(input.form).toBe(document.querySelector('#b'));

      fireEvent.reset(document.querySelector('#a')!);
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.reset(document.querySelector('#b')!);
      expect(input).toHaveAttribute('type', 'password');
    });

    it('follows a form that mounts after the field without re-rendering it', () => {
      const [mounted, setMounted] = createSignal(false);

      render(() => (
        <>
          <PasswordField.Root>
            <PasswordField.Input form="late" />
            <PasswordField.Toggle />
          </PasswordField.Root>
          <Show when={mounted()}>
            <form id="late" />
          </Show>
        </>
      ));

      const input = document.querySelector('input')!;
      clickToggle();
      expect(input).toHaveAttribute('type', 'text');
      setMounted(true);
      flush();
      expect(input.form).toBe(document.querySelector('#late'));

      fireEvent.reset(input.form!);

      expect(input).toHaveAttribute('type', 'password');
    });

    it('restores the visibility on reset when the form and input are portaled into a shadow root', () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const shadowRoot = host.attachShadow({ mode: 'open' });
      onTestFinished(() => host.remove());

      render(() => (
        <PasswordField.Root>
          <Portal mount={shadowRoot as unknown as HTMLElement}>
            <form onSubmit={preventSubmit}>
              <PasswordField.Input />
              <PasswordField.Toggle />
            </form>
          </Portal>
        </PasswordField.Root>
      ));

      const input = shadowRoot.querySelector('input')!;
      shadowRoot.querySelector('button')!.click();
      flush();

      expect(input).toHaveAttribute('type', 'text');

      fireEvent.reset(input.form!);

      expect(input).toHaveAttribute('type', 'password');
    });

    it('hides a revealed password when the form submits', () => {
      const onRevealedChange = vi.fn();
      render(() => (
        <form onSubmit={preventSubmit}>
          <PasswordField.Root defaultRevealed onRevealedChange={onRevealedChange}>
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </form>
      ));

      const input = document.querySelector('input')!;
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.submit(input.form!);

      expect(input).toHaveAttribute('type', 'password');
      expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
      expect(onRevealedChange.mock.calls.length).toBe(1);
      expect(onRevealedChange.mock.lastCall?.[0]).toBe(false);
      expect(onRevealedChange.mock.lastCall?.[1].reason).toBe(REASONS.formSubmit);
    });

    it('keeps the password revealed when the form-submit change is canceled', () => {
      render(() => (
        <form onSubmit={preventSubmit}>
          <PasswordField.Root
            defaultRevealed
            onRevealedChange={(_revealed, eventDetails) => {
              if (eventDetails.reason === REASONS.formSubmit) {
                eventDetails.cancel();
              }
            }}
          >
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </form>
      ));

      const input = document.querySelector('input')!;
      fireEvent.submit(input.form!);

      expect(input).toHaveAttribute('type', 'text');
      expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    });

    it('hides the password on submit even if the submit handler stops propagation', () => {
      render(() => (
        <form
          onSubmit={(event) => {
            preventSubmit(event);
            event.stopPropagation();
          }}
        >
          <PasswordField.Root defaultRevealed>
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </form>
      ));

      const input = document.querySelector('input')!;
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.submit(input.form!);

      expect(input).toHaveAttribute('type', 'password');
    });

    it('hides the password on submit and restores it on reset for an input mounted after the Root', () => {
      const [inputShown, setInputShown] = createSignal(false);
      render(() => (
        <form onSubmit={preventSubmit}>
          <PasswordField.Root>
            <Show when={inputShown()}>
              <PasswordField.Input />
            </Show>
            <PasswordField.Toggle />
          </PasswordField.Root>
        </form>
      ));

      setInputShown(true);
      flush();
      const input = document.querySelector('input')!;
      clickToggle();
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.submit(input.form!);
      expect(input).toHaveAttribute('type', 'password');
      expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');

      clickToggle();
      expect(input).toHaveAttribute('type', 'text');
      fireEvent.reset(input.form!);
      expect(input).toHaveAttribute('type', 'password');
    });

    it('hides the password on submit and restores it on reset when a render element mounts its input later', async () => {
      const [inputShown, setInputShown] = createSignal(false);

      render(() => (
        <form onSubmit={preventSubmit}>
          <PasswordField.Root>
            <PasswordField.Input
              render={(props) => (
                <Show when={inputShown()}>
                  <input {...props} />
                </Show>
              )}
            />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </form>
      ));

      setInputShown(true);
      flush();
      await settle();
      const input = document.querySelector('input')!;
      clickToggle();
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.submit(input.form!);
      expect(input).toHaveAttribute('type', 'password');
      expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');

      clickToggle();
      expect(input).toHaveAttribute('type', 'text');
      fireEvent.reset(input.form!);
      expect(input).toHaveAttribute('type', 'password');
    });

    it('hides the password on submit when the form and input are portaled into a shadow root', () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const shadowRoot = host.attachShadow({ mode: 'open' });
      onTestFinished(() => host.remove());

      render(() => (
        <PasswordField.Root defaultRevealed>
          <Portal mount={shadowRoot as unknown as HTMLElement}>
            <form onSubmit={preventSubmit}>
              <PasswordField.Input />
            </form>
          </Portal>
        </PasswordField.Root>
      ));

      const input = shadowRoot.querySelector('input')!;
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.submit(input.form!);

      expect(input).toHaveAttribute('type', 'password');
    });

    it.each([
      { name: 'hides the password', cancelSubmit: false, expectedType: 'password' },
      {
        name: 'keeps the restored visibility when the form-submit change is canceled',
        cancelSubmit: true,
        expectedType: 'text',
      },
    ])(
      'applies a reset and then a submit in one handler in order, and $name',
      ({ cancelSubmit, expectedType }) => {
        const changes: string[] = [];
        render(() => (
          <form onSubmit={(event) => event.preventDefault()}>
            <PasswordField.Root
              defaultRevealed
              onRevealedChange={(revealed, eventDetails) => {
                changes.push(`${revealed} ${eventDetails.reason}`);
                if (cancelSubmit && eventDetails.reason === REASONS.formSubmit) {
                  eventDetails.cancel();
                }
              }}
            >
              <PasswordField.Input />
              <PasswordField.Toggle />
            </PasswordField.Root>
          </form>
        ));

        const input = document.querySelector('input')!;
        // Hidden, so the reset reveals the password again before the submit.
        clickToggle();
        expect(input).toHaveAttribute('type', 'password');

        input.form!.reset();
        input.form!.requestSubmit();
        flush();

        expect(changes).toEqual([
          `false ${REASONS.none}`,
          `true ${REASONS.formReset}`,
          `false ${REASONS.formSubmit}`,
        ]);
        expect(input).toHaveAttribute('type', expectedType);
      },
    );

    it('reports a submit and a reset of a controlled field even when the visibility already matches', () => {
      const onRevealedChange = vi.fn();
      render(() => (
        <form onSubmit={preventSubmit}>
          <PasswordField.Root revealed={false} onRevealedChange={onRevealedChange}>
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </form>
      ));

      const form = document.querySelector('form')!;
      expect(onRevealedChange.mock.calls.length).toBe(0);

      fireEvent.submit(form);
      fireEvent.reset(form);

      expect(
        onRevealedChange.mock.calls.map(([revealed, eventDetails]) => [revealed, eventDetails.reason]),
      ).toEqual([
        [false, REASONS.formSubmit],
        [false, REASONS.formReset],
      ]);
    });

    it('does not call onRevealedChange on reset of an uncontrolled field when the visibility would not change', () => {
      const onRevealedChange = vi.fn();
      render(() => (
        <form onSubmit={preventSubmit}>
          <PasswordField.Root onRevealedChange={onRevealedChange}>
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </form>
      ));

      fireEvent.reset(document.querySelector('form')!);

      expect(onRevealedChange.mock.calls.length).toBe(0);
    });

    it('follows the form owner set through the `form` attribute', () => {
      const [form, setForm] = createSignal('a');
      render(() => (
        <>
          <form id="a" onSubmit={preventSubmit} />
          <form id="b" onSubmit={preventSubmit} />
          <PasswordField.Root defaultRevealed>
            <PasswordField.Input form={form()} />
            <PasswordField.Toggle />
          </PasswordField.Root>
        </>
      ));
      const input = document.querySelector('input')!;

      setForm('b');
      flush();

      fireEvent.submit(document.querySelector('#a')!);
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.submit(document.querySelector('#b')!);
      expect(input).toHaveAttribute('type', 'password');
    });

    it('applies a submit after a toggle in the same click', async () => {
      const user = userEvent.setup();
      const changes: string[] = [];
      render(() => (
        <form onSubmit={preventSubmit}>
          <PasswordField.Root
            onRevealedChange={(revealed, eventDetails) => {
              changes.push(`${revealed} ${eventDetails.reason}`);
            }}
          >
            <PasswordField.Input />
            <div
              onClick={(event) =>
                (event.currentTarget as HTMLElement).closest('form')!.requestSubmit()
              }
            >
              <PasswordField.Toggle />
            </div>
          </PasswordField.Root>
        </form>
      ));

      const input = document.querySelector('input')!;
      expect(input).toHaveAttribute('type', 'password');

      await user.click(screen.getByRole('button'));
      flush();

      expect(changes).toEqual([`true ${REASONS.none}`, `false ${REASONS.formSubmit}`]);
      expect(input).toHaveAttribute('type', 'password');
      expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
    });

    it('notifies a controlled parent of a submit after a reset it ignored in the same handler', () => {
      const changes: string[] = [];
      function App() {
        const [revealed, setRevealed] = createSignal(false);
        return (
          <form onSubmit={preventSubmit}>
            <PasswordField.Root
              revealed={revealed()}
              onRevealedChange={(nextRevealed, eventDetails) => {
                changes.push(`${nextRevealed} ${eventDetails.reason}`);
                if (eventDetails.reason !== REASONS.formReset) {
                  setRevealed(nextRevealed);
                }
              }}
            >
              <PasswordField.Input />
              <PasswordField.Toggle />
            </PasswordField.Root>
          </form>
        );
      }

      render(() => <App />);
      const input = document.querySelector('input')!;
      clickToggle();
      expect(input).toHaveAttribute('type', 'text');

      input.form!.reset();
      input.form!.requestSubmit();
      flush();

      expect(changes).toEqual([
        `true ${REASONS.none}`,
        `false ${REASONS.formReset}`,
        `false ${REASONS.formSubmit}`,
      ]);
      expect(input).toHaveAttribute('type', 'password');
    });

    it('reports a submit while a controlled reveal is not applied yet', () => {
      const changes: string[] = [];
      let applyReveal: (() => void) | undefined;
      function App() {
        const [revealed, setRevealed] = createSignal(false);
        return (
          <form onSubmit={preventSubmit}>
            <PasswordField.Root
              revealed={revealed()}
              onRevealedChange={(nextRevealed, eventDetails) => {
                changes.push(`${nextRevealed} ${eventDetails.reason}`);
                // Such as a reveal applied in a transition that suspends.
                if (eventDetails.reason === REASONS.none) {
                  applyReveal = () => setRevealed(nextRevealed);
                } else {
                  setRevealed(nextRevealed);
                }
              }}
            >
              <PasswordField.Input />
              <PasswordField.Toggle />
            </PasswordField.Root>
          </form>
        );
      }

      render(() => <App />);
      const input = document.querySelector('input')!;
      clickToggle();
      expect(applyReveal).not.toBe(undefined);
      expect(input).toHaveAttribute('type', 'password');

      fireEvent.submit(input.form!);

      expect(changes).toEqual([`true ${REASONS.none}`, `false ${REASONS.formSubmit}`]);
    });

    it('hides the password on submit and restores it on reset when its portal container is moved into the form after it mounts', () => {
      function App() {
        let formElement!: HTMLFormElement;
        const container = document.createElement('div');
        // Runs after the input attaches, while its container is still detached.
        onSettled(() => {
          formElement.appendChild(container);
        });
        onCleanup(() => container.remove());

        return (
          <form ref={formElement} onSubmit={preventSubmit}>
            <PasswordField.Root>
              <Portal mount={container}>
                <PasswordField.Input />
                <PasswordField.Toggle />
              </Portal>
            </PasswordField.Root>
          </form>
        );
      }

      render(() => <App />);
      const input = document.querySelector('input')!;
      expect(input.form).toBe(document.querySelector('form'));
      clickToggle();
      expect(input).toHaveAttribute('type', 'text');

      fireEvent.submit(input.form!);
      expect(input).toHaveAttribute('type', 'password');

      clickToggle();
      expect(input).toHaveAttribute('type', 'text');
      fireEvent.reset(input.form!);
      expect(input).toHaveAttribute('type', 'password');
    });

    describe.skipIf(isJSDOM)('submission in a browser', () => {
      function App(props: {
        trigger: 'submit-button' | 'request-submit' | 'submit-method';
        updateOnSubmit: boolean;
        controlled: boolean;
      }) {
        const [submitCount, setSubmitCount] = createSignal(0);
        const [revealed, setRevealed] = createSignal(true);
        let formRef: HTMLFormElement | undefined;
        return (
          <>
            {/* Submitting into the iframe builds the form data without navigating the page. */}
            <iframe name="submit-target" title="submit target" />
            <form
              ref={formRef}
              action="about:blank"
              target="submit-target"
              onSubmit={() => {
                if (props.updateOnSubmit) {
                  setSubmitCount((count) => count + 1);
                }
              }}
            >
              <PasswordField.Root
                {...(props.controlled
                  ? {
                      get revealed() {
                        return revealed();
                      },
                      onRevealedChange: setRevealed,
                    }
                  : { defaultRevealed: true })}
              >
                <PasswordField.Input name="password" defaultValue="hunter2" />
                <PasswordField.Toggle />
              </PasswordField.Root>
              <output>{submitCount()}</output>
              {props.trigger === 'submit-button' ? (
                <button type="submit">Sign in</button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    props.trigger === 'submit-method'
                      ? formRef!.submit()
                      : formRef!.requestSubmit()
                  }
                >
                  Sign in
                </button>
              )}
            </form>
          </>
        );
      }

      it('hides a revealed password on a submit dispatched in a transition', async () => {
        render(() => (
          <>
            <iframe name="transition-target" title="submit target" />
            <form action="about:blank" target="transition-target">
              <PasswordField.Root defaultRevealed>
                <PasswordField.Input />
                <PasswordField.Toggle />
              </PasswordField.Root>
            </form>
          </>
        ));

        const input = document.querySelector('input')!;
        expect(input.type).toBe('text');

        // Solid: no `React.startTransition`; the submit is dispatched directly.
        input.form!.requestSubmit();

        await waitFor(() => {
          expect(input.type).toBe('password');
        });
        expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
      });

      it.each([
        {
          name: 'a submit button',
          hides: true,
          trigger: 'submit-button',
          updateOnSubmit: false,
          controlled: false,
        },
        {
          name: 'a submit button whose onSubmit updates state',
          hides: true,
          trigger: 'submit-button',
          updateOnSubmit: true,
          controlled: false,
        },
        {
          name: 'requestSubmit() in onClick',
          hides: true,
          trigger: 'request-submit',
          updateOnSubmit: false,
          controlled: false,
        },
        {
          name: 'form.submit() in onClick, which fires no submit event or hide',
          hides: false,
          trigger: 'submit-method',
          updateOnSubmit: false,
          controlled: false,
        },
        {
          name: 'a submit button whose onSubmit updates state, with `revealed` controlled',
          hides: true,
          trigger: 'submit-button',
          updateOnSubmit: true,
          controlled: true,
        },
      ] as const)(
        'has type password or autocomplete off when the form data is built after submitting through $name',
        async ({ trigger, updateOnSubmit, controlled, hides }) => {
          render(() => (
            <App trigger={trigger} updateOnSubmit={updateOnSubmit} controlled={controlled} />
          ));

          const input = document.querySelector<HTMLInputElement>('input[name="password"]')!;
          // What the browser sees when it reads the form: a password field, or a text field with
          // autocomplete off.
          const seenAtFormData: string[] = [];
          input.form!.addEventListener('formdata', () => {
            seenAtFormData.push(
              input.type === 'password' || input.autocomplete === 'off'
                ? 'protected'
                : `${input.type}, ${input.autocomplete}`,
            );
          });

          expect(input.type).toBe('text');

          // Real browser input dispatches the click with an empty stack, so microtasks run
          // between listeners, as they do for a user.
          const { userEvent: browserUserEvent } = await import('vitest/browser');
          await browserUserEvent.click(screen.getByRole('button', { name: 'Sign in' }));

          expect(seenAtFormData).toEqual(['protected']);
          // Gives the `form.submit()` case time to show it doesn't hide.
          await wait(10);
          await waitFor(() => {
            expect(input.type).toBe(hides ? 'password' : 'text');
          });
        },
      );
    });
  });
});
