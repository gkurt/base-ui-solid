// Port of packages/react/src/internals/resolveRenderedAriaLabel.test.tsx
// Dropped (React elements in `render`, which have no Solid counterpart; `render` is a tag name or
// a function here):
// - "prefers a render element's own aria-label", 'treats an undefined aria-label on a render
//   element as no aria-label', 'ignores a render element that does not set an aria-label'.
// - "reads a server-created render element's aria-label": React Server Components.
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
        render: (props: Record<string, unknown>) => <span {...props} aria-label="Rendered" />,
      }),
    ).toBe(undefined);
  });
});
