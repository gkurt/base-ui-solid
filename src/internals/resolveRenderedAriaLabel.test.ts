// Port of packages/react/src/internals/resolveRenderedAriaLabel.test.tsx
// Solid: `render` is never an element, so the render-element cases have no counterpart.
import { expect, describe, it } from 'vitest';
import { resolveRenderedAriaLabel } from './resolveRenderedAriaLabel';

describe('resolveRenderedAriaLabel', () => {
  it('returns undefined when nothing is given', () => {
    expect(resolveRenderedAriaLabel({})).toBe(undefined);
  });

  it('uses the aria-label prop', () => {
    expect(resolveRenderedAriaLabel({ 'aria-label': 'Prop' })).toBe('Prop');
  });

  it('cannot see an aria-label applied by a render function', () => {
    expect(
      resolveRenderedAriaLabel({
        render: (props: Record<string, unknown>) => ({ ...props, 'aria-label': 'Rendered' }),
      }),
    ).toBe(undefined);
  });
});
