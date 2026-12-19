// Port of packages/react/src/progress/indicator/ProgressIndicator.test.tsx
// `toHaveComputedStyle` (chai-dom, upstream's test utils) becomes `getComputedStyle` checks.
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Progress } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

describe('<Progress.Indicator />', () => {
  describeConformance((props) => <Progress.Indicator {...props} />, () => ({
    render: (node) => {
      return render(() => <Progress.Root value={40}>{node()}</Progress.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));

  describe.skipIf(isJSDOM)('internal styles', () => {
    it('determinate', () => {
      render(() => (
        <Progress.Root value={33}>
          <Progress.Track>
            <Progress.Indicator data-testid="indicator" render="span" />
          </Progress.Track>
        </Progress.Root>
      ));

      const indicator = screen.getByTestId('indicator');

      const computed = getComputedStyle(indicator);
      expect(computed.insetInlineStart).toBe('0px');
      expect(computed.width).toBe('33%');
    });

    it('sets zero width when value is 0', () => {
      render(() => (
        <Progress.Root value={0}>
          <Progress.Track>
            <Progress.Indicator data-testid="indicator" />
          </Progress.Track>
        </Progress.Root>
      ));

      const indicator = screen.getByTestId('indicator');

      const computed = getComputedStyle(indicator);
      expect(computed.insetInlineStart).toBe('0px');
      expect(computed.width).toBe('0px');
    });

    it('indeterminate', () => {
      render(() => (
        <Progress.Root value={null}>
          <Progress.Track>
            <Progress.Indicator data-testid="indicator" />
          </Progress.Track>
        </Progress.Root>
      ));

      const indicator = screen.getByTestId('indicator');

      // Upstream: `toHaveComputedStyle({})`, which only requires the element to be styled.
      expect(getComputedStyle(indicator)).toBeDefined();
    });
  });
});
