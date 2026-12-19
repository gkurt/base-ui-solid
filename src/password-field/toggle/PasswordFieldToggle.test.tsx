// Port of packages/react/src/password-field/toggle/PasswordFieldToggle.test.tsx
// Solid: `act` becomes a direct call followed by `flush()`; `render={<span />}` becomes a tag name.
// A few direct checks stay alongside `describeConformance`.
// Dropped:
// - "focus management" (`skipIf(isJSDOM)` upstream): needs real browser pointer and keyboard
//   input (vitest/browser), since Testing Library's `user.click` moves focus itself.
import { describe, expect, it, vi } from 'vitest';
import { flush, render, screen } from 'test-utils';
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

  describe('conformance', () => {
    it('renders a button and forwards the ref', () => {
      let element: HTMLElement | undefined;
      render(() => (
        <PasswordField.Root>
          <PasswordField.Toggle ref={(el: HTMLElement) => (element = el)} />
        </PasswordField.Root>
      ));
      expect(screen.getByRole('button').tagName).toBe('BUTTON');
      expect(element).toBe(screen.getByRole('button'));
    });
  });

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
