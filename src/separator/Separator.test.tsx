// Port of packages/react/src/separator/Separator.test.tsx
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Separator } from '.';
import { describeConformance } from '../../test/describeConformance';

describe('<Separator />', () => {
  describeConformance((props) => <Separator {...props} />, () => ({
    render,
    refInstanceof: window.HTMLDivElement,
  }));

  it('renders a div with the `separator` role', async () => {
    render(() => <Separator />);
    expect(screen.getByRole('separator')).toBeVisible();
  });

  describe('prop: orientation', () => {
    it.each([{ orientation: 'horizontal' }, { orientation: 'vertical' }] as const)(
      'sets aria-orientation="$orientation"',
      async ({ orientation }) => {
        render(() => <Separator orientation={orientation} />);

        expect(screen.getByRole('separator')).toHaveAttribute('aria-orientation', orientation);
      },
    );
  });
});
