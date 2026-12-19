// Port of packages/react/src/meter/indicator/MeterIndicator.test.tsx
// `toHaveComputedStyle` (chai-dom, upstream's test utils) becomes `getComputedStyle` checks.
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Meter } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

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

  describe.skipIf(isJSDOM)('internal styles', () => {
    it('sets positioning styles', () => {
      render(() => (
        <Meter.Root value={33} style={{ width: '100px' }}>
          <Meter.Track>
            <Meter.Indicator data-testid="indicator" />
          </Meter.Track>
        </Meter.Root>
      ));

      const indicator = screen.getByTestId('indicator');

      const computed = getComputedStyle(indicator);
      expect(computed.left).toBe('0px');
      expect(computed.width).toBe('33px');
    });

    it('sets zero width when value is 0', () => {
      render(() => (
        <Meter.Root value={0} style={{ width: '100px' }}>
          <Meter.Track>
            <Meter.Indicator data-testid="indicator" />
          </Meter.Track>
        </Meter.Root>
      ));

      const indicator = screen.getByTestId('indicator');

      const computed = getComputedStyle(indicator);
      expect(computed.insetInlineStart).toBe('0px');
      expect(computed.width).toBe('0px');
    });
  });
});
