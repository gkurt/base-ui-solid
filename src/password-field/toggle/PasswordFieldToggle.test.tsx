// Port of packages/react/src/password-field/toggle/PasswordFieldToggle.test.tsx
// Solid: `act` becomes a direct call followed by `flush()`; `render={<span />}` becomes a tag name.
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { flush, render, resetBrowserPointer, screen } from 'test-utils';
import { isJSDOM } from '../../base-utils/testUtils';
import { PasswordFieldPreview as PasswordField } from '..';
import { describeConformance } from '../../../test/describeConformance';

function click(element: HTMLElement) {
  element.click();
  flush();
}

describe('<PasswordField.Toggle />', () => {
  describeConformance((props) => <PasswordField.Toggle {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    button: true,
    render(node) {
      return render(() => <PasswordField.Root>{node()}</PasswordField.Root>);
    },
  }));

  it('toggles the password visibility when clicked', () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));

    const input = document.querySelector('input')!;
    const button = screen.getByRole('button');

    expect(input).toHaveAttribute('type', 'password');
    click(button);
    expect(input).toHaveAttribute('type', 'text');
    click(button);
    expect(input).toHaveAttribute('type', 'password');
  });

  it('reflects the visibility through aria-pressed and data-revealed', () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input />
        <PasswordField.Toggle />
      </PasswordField.Root>
    ));

    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).not.toHaveAttribute('data-revealed');

    click(button);

    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAttribute('data-revealed');
  });

  it('stays a non-submitting button even if a consumer passes type="submit"', () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input />
        {/* @ts-expect-error `type` is not part of the props */}
        <PasswordField.Toggle type="submit" />
      </PasswordField.Root>
    ));

    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
  });

  describe('accessible label', () => {
    it('does not set a default aria-label (the consumer provides a localized one)', () => {
      render(() => (
        <PasswordField.Root>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      expect(screen.getByRole('button')).not.toHaveAttribute('aria-label');
    });
  });

  describe('prop: disabled', () => {
    it('disables the native button', () => {
      render(() => (
        <PasswordField.Root>
          <PasswordField.Input />
          <PasswordField.Toggle disabled />
        </PasswordField.Root>
      ));

      const button = screen.getByRole('button');
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute('data-disabled');
    });
  });

  describe('prop: nativeButton', () => {
    it('toggles the password visibility when rendered as a non-native button', () => {
      render(() => (
        <PasswordField.Root>
          <PasswordField.Input />
          <PasswordField.Toggle nativeButton={false} render="span" />
        </PasswordField.Root>
      ));

      const input = document.querySelector('input')!;
      click(screen.getByRole('button'));
      expect(input).toHaveAttribute('type', 'text');
    });

    it('expresses disabled via aria-disabled and does not toggle when disabled', () => {
      render(() => (
        <PasswordField.Root>
          <PasswordField.Input />
          <PasswordField.Toggle nativeButton={false} render="span" disabled />
        </PasswordField.Root>
      ));

      const input = document.querySelector('input')!;
      const button = screen.getByRole('button');

      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toBeDisabled();

      click(button);

      expect(input).toHaveAttribute('type', 'password');
    });
  });

  describe.skipIf(isJSDOM)('focus management', () => {
    it('keeps focus and the selection on the input when toggled with a pointer', async () => {
      onTestFinished(resetBrowserPointer);
      const { userEvent } = await import('vitest/browser');
      render(() => (
        <PasswordField.Root>
          <PasswordField.Input defaultValue="hunter2" />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      const input = document.querySelector('input')!;

      input.focus();
      input.setSelectionRange(2, 4);
      flush();

      await userEvent.click(screen.getByRole('button'));
      flush();

      expect(input).toHaveFocus();
      expect(input).toHaveAttribute('type', 'text');
      // No explicit restoration: focus never leaves the input, and the browser keeps the
      // selection across the `password`/`text` swap on its own.
      expect(input.selectionStart).toBe(2);
      expect(input.selectionEnd).toBe(4);
    });

    it('keeps focus on the input when toggled with a pointer inside a closed shadow root', async () => {
      onTestFinished(resetBrowserPointer);
      const { userEvent } = await import('vitest/browser');
      const host = document.body.appendChild(document.createElement('div'));
      const shadowRoot = host.attachShadow({ mode: 'closed' });
      const container = shadowRoot.appendChild(document.createElement('div'));
      onTestFinished(() => host.remove());

      render(
        () => (
          <PasswordField.Root>
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Root>
        ),
        { container },
      );

      const input = shadowRoot.querySelector('input')!;

      input.focus();
      flush();

      expect(shadowRoot.activeElement).toBe(input);

      // A locator can't reach into a closed shadow root, so click the host where the toggle is.
      const buttonRect = shadowRoot.querySelector('button')!.getBoundingClientRect();
      const hostRect = host.getBoundingClientRect();
      await userEvent.click(host, {
        position: {
          x: buttonRect.left - hostRect.left + buttonRect.width / 2,
          y: buttonRect.top - hostRect.top + buttonRect.height / 2,
        },
      });
      flush();

      expect(shadowRoot.activeElement).toBe(input);
      expect(input).toHaveAttribute('type', 'text');
    });

    it('moves focus to the toggle when it is pressed while the input is not focused', async () => {
      onTestFinished(resetBrowserPointer);
      const { userEvent } = await import('vitest/browser');
      render(() => (
        <PasswordField.Root>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      const button = screen.getByRole('button');

      await userEvent.click(button);
      flush();

      expect(button).toHaveFocus();
      expect(document.querySelector('input')).toHaveAttribute('type', 'text');
    });

    it('keeps focus on the toggle when activated with the keyboard', async () => {
      const { userEvent } = await import('vitest/browser');
      render(() => (
        <PasswordField.Root>
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Root>
      ));

      const button = screen.getByRole('button');

      button.focus();
      flush();

      await userEvent.keyboard('[Space]');
      flush();

      expect(button).toHaveFocus();
      expect(document.querySelector('input')).toHaveAttribute('type', 'text');
    });
  });

  it('does not toggle when a consumer click handler calls preventBaseUIHandler', () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input />
        <PasswordField.Toggle onClick={(event: any) => event.preventBaseUIHandler()} />
      </PasswordField.Root>
    ));

    click(screen.getByRole('button'));

    expect(document.querySelector('input')).toHaveAttribute('type', 'password');
  });

  it('calls a consumer click handler and still toggles', () => {
    const onClick = vi.fn();
    render(() => (
      <PasswordField.Root>
        <PasswordField.Input />
        <PasswordField.Toggle onClick={onClick} />
      </PasswordField.Root>
    ));

    click(screen.getByRole('button'));

    expect(onClick.mock.calls.length).toBe(1);
    expect(document.querySelector('input')).toHaveAttribute('type', 'text');
  });
});
