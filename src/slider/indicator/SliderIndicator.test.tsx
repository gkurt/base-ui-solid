// Port of packages/react/src/slider/indicator/SliderIndicator.test.tsx
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { flush, render, screen, waitFor } from 'test-utils';
import { DirectionProvider } from '../../direction-provider';
import type { TextDirection } from '../../direction-provider';
import { Slider } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

describe('<Slider.Indicator />', () => {
  describeConformance((props) => <Slider.Indicator {...props} />, () => ({
    render: (node) => {
      return render(() => <Slider.Root>{node()}</Slider.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));

  const parityCases = ['horizontal-ltr', 'horizontal-rtl', 'vertical-ltr'].flatMap((axis) =>
    ['center', 'edge'].flatMap((alignment) =>
      ['single', 'range'].map((valueShape) => ({ axis, alignment, valueShape })),
    ),
  );

  it.skipIf(isJSDOM).each(parityCases)(
    'preserves keyboard and indicator parity for $axis $alignment $valueShape sliders',
    async ({ axis, alignment, valueShape }) => {
      const vertical = axis === 'vertical-ltr';
      const direction: TextDirection = axis === 'horizontal-rtl' ? 'rtl' : 'ltr';
      const range = valueShape === 'range';
      const edge = alignment === 'edge';

      const user = userEvent.setup();
      render(() => (
        <div dir={direction}>
          <DirectionProvider direction={direction}>
            <Slider.Root
              defaultValue={range ? [30, 70] : 30}
              orientation={vertical ? 'vertical' : 'horizontal'}
              thumbAlignment={edge ? 'edge' : 'center'}
              style={vertical ? { height: '100px' } : { width: '100px' }}
            >
              <Slider.Control
                style={vertical ? { height: '100%' } : { width: '100%' }}
                data-testid="control"
              >
                <Slider.Track style={vertical ? { height: '100%' } : { width: '100%' }}>
                  <Slider.Indicator data-testid="indicator" />
                  <Slider.Thumb style={{ width: '10px', height: '10px' }} />
                  {range && <Slider.Thumb style={{ width: '10px', height: '10px' }} />}
                </Slider.Track>
              </Slider.Control>
            </Slider.Root>
          </DirectionProvider>
        </div>
      ));

      const indicator = screen.getByTestId('indicator');
      const startSide = vertical ? 'bottom' : 'inset-inline-start';
      const sizeSide = vertical ? 'height' : 'width';
      const start = edge ? '32%' : '30%';
      const size = edge ? '36%' : '40%';
      let expectedStartSide = range ? start : '0px';
      let expectedSizeSide = range ? size : start;
      if (edge) {
        expectedStartSide = range ? 'var(--start-position)' : '0px';
        expectedSizeSide = range ? 'var(--relative-size)' : 'var(--start-position)';
      }

      await waitFor(() => {
        flush();
        expect(indicator.style.visibility).toBe('');
      });
      expect(indicator.style.getPropertyValue(startSide)).toBe(expectedStartSide);
      expect(indicator.style.getPropertyValue(sizeSide)).toBe(expectedSizeSide);
      // Only edge-aligned (inset) indicators expose the positioning custom properties.
      expect(indicator.style.getPropertyValue('--start-position')).toBe(edge ? start : '');
      expect(indicator.style.getPropertyValue('--relative-size')).toBe(edge && range ? size : '');

      const input = screen.getAllByRole('slider')[0];
      let incrementKey = 'ArrowRight';
      if (vertical) {
        incrementKey = 'ArrowUp';
      } else if (direction === 'rtl') {
        incrementKey = 'ArrowLeft';
      }
      await user.keyboard('[Tab]');
      flush();
      await user.keyboard(`[${incrementKey}][PageUp][PageDown][End]`);
      flush();
      expect(input).toHaveAttribute('aria-valuenow', range ? '70' : '100');
      await user.keyboard('[Home]');
      flush();
      expect(input).toHaveAttribute('aria-valuenow', '0');
    },
  );
});
