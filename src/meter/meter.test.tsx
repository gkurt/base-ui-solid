import { render } from '@solidjs/testing-library';
import { describe, expect, it } from 'vitest';
import { Meter } from './index';

describe('Meter', () => {
  it('renders a meter with clamped value and indicator width', () => {
    const { getByRole, getByTestId, getByText } = render(() => (
      <Meter.Root value={150} max={200}>
        <Meter.Label>Storage</Meter.Label>
        <Meter.Value data-testid="v" />
        <Meter.Track>
          <Meter.Indicator data-testid="i" />
        </Meter.Track>
      </Meter.Root>
    ));
    const meter = getByRole('meter');
    expect(meter).toHaveAttribute('aria-valuenow', '150');
    expect(meter).toHaveAttribute('aria-valuemax', '200');
    expect(meter).toHaveAttribute('aria-labelledby', getByText('Storage').id);
    expect(getByTestId('v')).toHaveTextContent('75%');
    expect(getByTestId('i').style.width).toBe('75%');
  });
});
