// Port of packages/react/src/password-field/group/PasswordFieldGroup.test.tsx
// Solid: `act` becomes a direct call followed by `flush()`.
// A few direct checks stay alongside `describeConformance`.
import { describe, expect, it } from 'vitest';
import { flush, render, screen } from 'test-utils';
import { PasswordFieldPreview as PasswordField } from '..';
import { Field } from '../../field';
import { describeConformance } from '../../../test/describeConformance';

describe('<PasswordField.Group />', () => {
  describeConformance((props) => <PasswordField.Group {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <PasswordField.Root>{node()}</PasswordField.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      let element: HTMLElement | undefined;
      render(() => (
        <PasswordField.Root>
          <PasswordField.Group data-testid="group" ref={(el: HTMLElement) => (element = el)} />
        </PasswordField.Root>
      ));
      expect(screen.getByTestId('group').tagName).toBe('DIV');
      expect(element).toBe(screen.getByTestId('group'));
    });
  });

  it('reflects the revealed state through data-revealed and render callbacks', () => {
    render(() => (
      <PasswordField.Root defaultRevealed>
        <PasswordField.Group
          data-testid="group"
          class={(state) => (state.revealed ? 'revealed' : 'hidden')}
        >
          <PasswordField.Input />
          <PasswordField.Toggle />
        </PasswordField.Group>
      </PasswordField.Root>
    ));

    const group = screen.getByTestId('group');
    expect(group).toHaveClass('revealed');
    expect(group).toHaveAttribute('data-revealed');

    screen.getByRole('button').click();
    flush();

    expect(group).toHaveClass('hidden');
    expect(group).not.toHaveAttribute('data-revealed');
  });

  it('has data-disabled when the Root is disabled', () => {
    render(() => (
      <PasswordField.Root disabled>
        <PasswordField.Group data-testid="group">
          <PasswordField.Input />
        </PasswordField.Group>
      </PasswordField.Root>
    ));

    expect(screen.getByTestId('group')).toHaveAttribute('data-disabled');
  });

  it('has data-disabled when a surrounding Field.Root is disabled', () => {
    render(() => (
      <Field.Root disabled>
        <PasswordField.Root>
          <PasswordField.Group data-testid="group">
            <PasswordField.Input />
          </PasswordField.Group>
        </PasswordField.Root>
      </Field.Root>
    ));

    expect(screen.getByTestId('group')).toHaveAttribute('data-disabled');
  });

  it('reflects the Field state', () => {
    render(() => (
      <Field.Root invalid>
        <PasswordField.Root>
          <PasswordField.Group data-testid="group">
            <PasswordField.Input />
            <PasswordField.Toggle />
          </PasswordField.Group>
        </PasswordField.Root>
      </Field.Root>
    ));

    const group = screen.getByTestId('group');
    expect(group).toHaveAttribute('data-invalid');
    expect(group).not.toHaveAttribute('data-focused');

    document.querySelector('input')!.focus();
    flush();

    expect(group).toHaveAttribute('data-focused');
  });
});
