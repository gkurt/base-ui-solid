// Port of packages/react/src/password-field/toggle-indicator/PasswordFieldToggleIndicator.test.tsx
// Solid: `user.click` becomes `element.click()` followed by `flush()`. A few direct checks stay
// alongside `describeConformance`.
// Dropped:
// - "does not suspend the field on a pending render element" (React lazy/Suspense render
//   elements have no Solid counterpart).
// - "animations" (`skipIf(isJSDOM)` upstream: needs real CSS animations).
import { describe, expect, it, vi } from 'vitest';
import { flush, render, screen } from 'test-utils';
import { PasswordFieldPreview as PasswordField } from '..';
import { describeConformance } from '../../../test/describeConformance';

function clickToggle() {
  screen.getByRole('button').click();
  flush();
}

describe('<PasswordField.ToggleIndicator />', () => {
  describeConformance((props) => <PasswordField.ToggleIndicator {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => <PasswordField.Root>{node()}</PasswordField.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders a span and forwards the ref', () => {
      let element: HTMLElement | undefined;
      render(() => (
        <PasswordField.Root>
          <PasswordField.ToggleIndicator
            data-testid="indicator"
            ref={(el: HTMLElement) => (element = el)}
          />
        </PasswordField.Root>
      ));
      expect(screen.getByTestId('indicator').tagName).toBe('SPAN');
      expect(element).toBe(screen.getByTestId('indicator'));
    });
  });

  it('throws a descriptive error when rendered outside <PasswordField.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <PasswordField.ToggleIndicator />)).toThrow(
        'PasswordFieldRootContext is missing. PasswordField parts must be placed within <PasswordField.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('is hidden from assistive technology', () => {
    render(() => (
      <PasswordField.Root defaultRevealed>
        <PasswordField.ToggleIndicator data-testid="indicator" />
      </PasswordField.Root>
    ));

    expect(screen.getByTestId('indicator')).toHaveAttribute('aria-hidden', 'true');
  });

  it('stays mounted without match and reflects the visibility through data-revealed', () => {
    render(() => (
      <PasswordField.Root>
        <PasswordField.Toggle />
        <PasswordField.ToggleIndicator data-testid="indicator" />
      </PasswordField.Root>
    ));

    const indicator = screen.getByTestId('indicator');
    expect(indicator).not.toHaveAttribute('data-revealed');

    clickToggle();
    expect(screen.getByTestId('indicator')).toBe(indicator);
    expect(indicator).toHaveAttribute('data-revealed');

    clickToggle();
    expect(screen.getByTestId('indicator')).toBe(indicator);
    expect(indicator).not.toHaveAttribute('data-revealed');
  });

  it.each([
    { name: 'its toggle is disabled', rootDisabled: false, toggleDisabled: true, disabled: true },
    { name: 'the root is disabled', rootDisabled: true, toggleDisabled: false, disabled: true },
    { name: 'neither is disabled', rootDisabled: false, toggleDisabled: false, disabled: false },
  ])('reflects the disabled state when $name', ({ rootDisabled, toggleDisabled, disabled }) => {
    render(() => (
      <PasswordField.Root disabled={rootDisabled}>
        <PasswordField.Toggle disabled={toggleDisabled}>
          <PasswordField.ToggleIndicator
            data-testid="indicator"
            class={(state) => (state.disabled ? 'disabled' : 'enabled')}
          />
        </PasswordField.Toggle>
      </PasswordField.Root>
    ));

    const indicator = screen.getByTestId('indicator');
    expect(indicator.hasAttribute('data-disabled')).toBe(disabled);
    expect(indicator).toHaveClass(disabled ? 'disabled' : 'enabled');
  });

  it.each([
    { name: 'disabled', rootDisabled: true },
    { name: 'enabled', rootDisabled: false },
  ])("follows the root's disabled state outside a toggle when the root is $name", ({ rootDisabled }) => {
    render(() => (
      <PasswordField.Root disabled={rootDisabled}>
        <PasswordField.ToggleIndicator data-testid="indicator" />
      </PasswordField.Root>
    ));

    expect(screen.getByTestId('indicator').hasAttribute('data-disabled')).toBe(rootDisabled);
  });

  describe('prop: match', () => {
    it.each([
      { name: 'revealed', match: 'on' as const, initiallyRendered: false },
      { name: 'masked', match: 'off' as const, initiallyRendered: true },
    ])('renders only while the password is $name', async ({ match, initiallyRendered }) => {
      render(() => (
        <PasswordField.Root>
          <PasswordField.Toggle />
          <PasswordField.ToggleIndicator data-testid="indicator" match={match} />
        </PasswordField.Root>
      ));

      expect(screen.queryByTestId('indicator') !== null).toBe(initiallyRendered);

      clickToggle();
      await Promise.resolve();
      flush();
      expect(screen.queryByTestId('indicator') !== null).toBe(!initiallyRendered);

      clickToggle();
      await Promise.resolve();
      flush();
      expect(screen.queryByTestId('indicator') !== null).toBe(initiallyRendered);
    });
  });
});
