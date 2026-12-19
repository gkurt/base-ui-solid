// Port of packages/react/test/hiddenInputTypeTests.tsx
//
// Solid deviations:
// - No `render` option: cases render with `test-utils`' synchronous `render(() => ...)`.
//   `createComponent` returns the tree; it is called inside the render callback.
// - `autoComplete` keeps upstream's prop name (the roots accept it as upstream does).
// - `inputRef` is a `{ current }` object instead of `React.createRef()`.
// - 'stays focusable through inputRef' is `skipIf(isJSDOM)` upstream because jsdom lets
//   `type="hidden"` inputs take focus. It runs here: the test focuses the input through the ref,
//   and the control must forward that focus whether or not jsdom focused the input first.
import { expect, describe, it } from 'vitest';
import type { JSX } from '@solidjs/web';
import { flush, render, screen, waitFor } from 'test-utils';
import { Field } from '../src/field';

/**
 * The visually hidden input of a control without a native input is `type="hidden"` unless it
 * takes part in a form, so password managers don't treat each instance as a form field.
 */
export function hiddenInputTypeTests(config: HiddenInputTypeTestsConfig) {
  const { createComponent, getFocusTarget } = config;

  describe('hidden input type', () => {
    it('is hidden when the control takes no part in a form', async () => {
      const { container } = render(() => createComponent({}));

      expect(container.querySelector('input[aria-hidden]')).toHaveAttribute('type', 'hidden');
    });

    it.each([
      { name: 'name', props: { name: 'field' } },
      { name: 'autoComplete', props: { autoComplete: 'country' } },
      { name: 'required', props: { required: true } },
    ])('is a text input when $name is set', async ({ props }) => {
      render(() => createComponent(props));

      expect(screen.getByRole('textbox', { hidden: true })).not.toHaveAttribute('type');
    });

    it('is a text input inside Field.Root', async () => {
      render(() => <Field.Root>{createComponent({})}</Field.Root>);

      expect(screen.getByRole('textbox', { hidden: true })).not.toHaveAttribute('type');
    });

    it('stays focusable through inputRef', async () => {
      const inputRef: { current: HTMLInputElement | null } = { current: null };
      render(() => createComponent({ inputRef }));

      const focusTarget = getFocusTarget();
      expect(focusTarget).not.toHaveFocus();

      // Form libraries focus invalid fields through the ref, and focus has to reach the control.
      inputRef.current!.focus();
      flush();

      await waitFor(() => {
        expect(focusTarget).toHaveFocus();
      });
    });
  });
}

export interface HiddenInputTypeTestsConfig {
  /**
   * Returns the component tree with the form props spread on its root.
   */
  createComponent: (props: {
    name?: string;
    autoComplete?: string;
    required?: boolean;
    inputRef?: { current: HTMLInputElement | null } | ((element: HTMLInputElement) => void);
  }) => JSX.Element;
  /**
   * Returns the element that receives focus when the hidden input is focused.
   */
  getFocusTarget: () => HTMLElement;
}
