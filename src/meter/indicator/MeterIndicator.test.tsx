// Port of packages/react/src/meter/indicator/MeterIndicator.test.tsx
// Dropped: the browser-only computed-style cases (skipped in JSDOM).
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Meter } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Meter.Indicator />', () => {
  describeConformance((props) => <Meter.Indicator {...props} />, () => ({
    render: (node) => {
      return render(() => <Meter.Root value={30}>{node()}</Meter.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));

  describe('value bounds', () => {
    it('clamps the width to 100% when the value exceeds max', () => {
      render(() => (
        <Meter.Root value={150}>
          <Meter.Track>
            <Meter.Indicator data-testid="indicator" />
          </Meter.Track>
        </Meter.Root>
      ));

      expect(screen.getByTestId('indicator').style.width).toBe('100%');
    });

    it('clamps the width to 0% when the value is below min', () => {
      render(() => (
        <Meter.Root value={-10}>
          <Meter.Track>
            <Meter.Indicator data-testid="indicator" />
          </Meter.Track>
        </Meter.Root>
      ));

      expect(screen.getByTestId('indicator').style.width).toBe('0%');
    });

    it('produces a finite width when min equals max', () => {
      render(() => (
        <Meter.Root value={5} min={5} max={5}>
          <Meter.Track>
            <Meter.Indicator data-testid="indicator" />
          </Meter.Track>
        </Meter.Root>
      ));

      expect(screen.getByTestId('indicator').style.width).toBe('0%');
    });
  });
});
