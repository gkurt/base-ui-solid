// Port of packages/react/test/fieldControlConformanceTests.tsx
// Solid: `createComponent` returns JSX for a render function; `fireEvent.change` on a text input
// becomes `fireEvent.input`, and `autoFocus` is the lowercase `autofocus` prop.
import { expect, describe, it, vi } from 'vitest';
import type { JSX } from '@solidjs/web';
import { render, fireEvent, flush, screen } from 'test-utils';
import { Field } from '../src/field';

/**
 * The Field behavior that every text control built on `useFieldControl` shares, such as
 * `Field.Control`, Input and PasswordField.Input.
 */
export function fieldControlConformanceTests(config: FieldControlConformanceTestsConfig) {
  const { createComponent } = config;

  describe('Field integration', () => {
    it('is labeled by Field.Label', () => {
      render(() => (
        <Field.Root>
          <Field.Label>Label</Field.Label>
          {createComponent({})}
        </Field.Root>
      ));

      const input = document.querySelector('input')!;
      expect(input.id).not.toBe('');
      expect(screen.getByText('Label')).toHaveAttribute('for', input.id);
    });

    it('reflects the focused, filled, dirty and touched state', () => {
      render(() => <Field.Root>{createComponent({ 'data-testid': 'control' })}</Field.Root>);

      const input = screen.getByTestId('control');
      expect(input).not.toHaveAttribute('data-focused');
      expect(input).not.toHaveAttribute('data-filled');
      expect(input).not.toHaveAttribute('data-dirty');

      input.focus();
      flush();

      expect(input).toHaveAttribute('data-focused');

      fireEvent.input(input, { target: { value: 'a' } });
      expect(input).toHaveAttribute('data-filled');
      expect(input).toHaveAttribute('data-dirty');
      expect(input).not.toHaveAttribute('data-touched');

      input.blur();
      flush();

      expect(input).not.toHaveAttribute('data-focused');
      expect(input).toHaveAttribute('data-touched');
    });

    it('is focused when it mounts with autofocus', () => {
      render(() => (
        <Field.Root>{createComponent({ autofocus: true, 'data-testid': 'control' })}</Field.Root>
      ));

      expect(screen.getByTestId('control')).toHaveAttribute('data-focused');
    });

    it('reflects the validity', () => {
      render(() => (
        <Field.Root validationMode="onChange">
          {createComponent({ required: true, 'data-testid': 'control' })}
        </Field.Root>
      ));

      const input = screen.getByTestId('control');
      fireEvent.input(input, { target: { value: 'a' } });
      expect(input).toHaveAttribute('data-valid');

      fireEvent.input(input, { target: { value: '' } });
      expect(input).toHaveAttribute('data-invalid');
      expect(input).not.toHaveAttribute('data-valid');
    });

    it('calls onValueChange with the new value', () => {
      const onValueChange = vi.fn();
      render(() => <Field.Root>{createComponent({ onValueChange })}</Field.Root>);

      fireEvent.input(document.querySelector('input')!, { target: { value: 'a' } });

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.calls[0][0]).toBe('a');
    });

    it('is disabled by Field.Root', () => {
      render(() => (
        <Field.Root disabled>{createComponent({ 'data-testid': 'control' })}</Field.Root>
      ));

      const input = screen.getByTestId('control');
      expect(input).toBeDisabled();
      expect(input).toHaveAttribute('data-disabled');
    });
  });
}

export interface FieldControlConformanceTestsConfig {
  /**
   * Renders the control, wrapped in whatever its parts require, with the given props on it.
   */
  createComponent: (props: {
    onValueChange?: ((value: string) => void) | undefined;
    'data-testid'?: string | undefined;
    autofocus?: boolean | undefined;
    required?: boolean | undefined;
  }) => JSX.Element;
}
