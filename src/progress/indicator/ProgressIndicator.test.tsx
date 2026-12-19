// Port of packages/react/src/progress/indicator/ProgressIndicator.test.tsx
// Upstream's computed-style cases are browser-only (skipped in JSDOM); they are kept as
// inline-style checks.
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Progress } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Progress.Indicator />', () => {
  describeConformance((props) => <Progress.Indicator {...props} />, () => ({
    render: (node) => {
      return render(() => <Progress.Root value={40}>{node()}</Progress.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));

  describe('internal styles', () => {
    it('determinate', () => {
      render(() => (
        <Progress.Root value={33}>
          <Progress.Track>
            <Progress.Indicator data-testid="indicator" render="span" />
          </Progress.Track>
        </Progress.Root>
      ));

      const indicator = screen.getByTestId('indicator');
      expect(indicator.tagName).toBe('SPAN');
      expect(indicator.style.getPropertyValue('inset-inline-start')).toBe('0px');
      expect(indicator.style.width).toBe('33%');
    });

    it('sets zero width when value is 0', () => {
      render(() => (
        <Progress.Root value={0}>
          <Progress.Track>
            <Progress.Indicator data-testid="indicator" />
          </Progress.Track>
        </Progress.Root>
      ));

      expect(screen.getByTestId('indicator').style.width).toBe('0%');
    });

    it('indeterminate', () => {
      render(() => (
        <Progress.Root value={null}>
          <Progress.Track>
            <Progress.Indicator data-testid="indicator" />
          </Progress.Track>
        </Progress.Root>
      ));

      expect(screen.getByTestId('indicator').getAttribute('style') ?? '').toBe('');
    });
  });
});
