// Port of packages/react/src/separator/Separator.test.tsx
// Solid: rendered with `test-utils`. Dropped: `describeConformance` (React conformance suite),
// replaced by the basic element/ref check.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Separator } from '.';

describe('<Separator />', () => {
  it('forwards the ref and supports a render function', () => {
    let element: HTMLElement | undefined;
    render(() => (
      <Separator
        ref={(el) => (element = el)}
        class={(state) => `orientation-${state.orientation}`}
        render={(props) => <hr {...props} />}
      />
    ));
    const separator = screen.getByRole('separator');
    expect(separator.tagName).toBe('HR');
    expect(separator).toHaveClass('orientation-horizontal');
    expect(element).toBe(separator);
  });

  it('renders a div with the `separator` role', () => {
    render(() => <Separator />);
    expect(screen.getByRole('separator')).toBeVisible();
    expect(screen.getByRole('separator').tagName).toBe('DIV');
  });

  describe('prop: orientation', () => {
    it.each([{ orientation: 'horizontal' }, { orientation: 'vertical' }] as const)(
      'sets aria-orientation="$orientation"',
      ({ orientation }) => {
        render(() => <Separator orientation={orientation} />);

        expect(screen.getByRole('separator')).toHaveAttribute('aria-orientation', orientation);
        expect(screen.getByRole('separator')).toHaveAttribute('data-orientation', orientation);
      },
    );
  });
});
