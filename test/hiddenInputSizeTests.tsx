// Port of packages/react/test/hiddenInputSizeTests.tsx
//
// Solid deviations:
// - No `render` option: cases render with `test-utils`' synchronous `render(() => ...)`.
//   `createComponent` returns the tree; it is called inside the render callback.
// - Upstream skips the suite in jsdom (`describe.skipIf(isJSDOM)`: sizes need layout). jsdom has
//   no layout, so here `getRect` reads the input's computed `top`, `width` and `height` (which jsdom
//   resolves from the inline style the component sets) instead of `getBoundingClientRect()`. That
//   checks the same styles (`visuallyHiddenInputPinned` and `handleHiddenInputInvalid`) without a
//   layout engine.
import { expect, describe, it } from 'vitest';
import type { JSX } from '@solidjs/web';
import { flush, render } from 'test-utils';

/**
 * The hidden input of a control without a `name` is zero-size, so Chrome doesn't give each one a
 * compositor layer. It grows to 1px when reported invalid, as Chrome doesn't show the native
 * validation message for a zero-size or off-screen input.
 */
export function hiddenInputSizeTests(config: HiddenInputSizeTestsConfig) {
  const { createComponent } = config;

  describe('hidden input size', () => {
    it('grows from zero size to an on-screen 1px box when reported invalid', async () => {
      const { container } = render(() => createComponent({ required: true }));

      const input = container.querySelector<HTMLInputElement>('input[aria-hidden]')!;
      // Unnamed radios are never missing a value, so fail the way Field validation does.
      input.setCustomValidity('Invalid');
      expect(input.validity.valid).toBe(false);
      expect(getRect(input)).toEqual({ top: 0, width: 0, height: 0 });

      input.reportValidity();
      flush();

      expect(getRect(input)).toEqual({ top: 0, width: 1, height: 1 });
    });
  });
}

// Solid: jsdom has no layout; read the computed box styles instead (see the header).
function getRect(element: HTMLElement) {
  const style = getComputedStyle(element);
  return {
    top: parseFloat(style.top),
    width: parseFloat(style.width),
    height: parseFloat(style.height),
  };
}

export interface HiddenInputSizeTestsConfig {
  /**
   * Returns the component tree, without a `name`, with the form props spread on its root.
   * `required` makes Select and Combobox render a real input instead of `type="hidden"`.
   */
  createComponent: (props: { required?: boolean }) => JSX.Element;
}
