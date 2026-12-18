import { flush, render } from 'test-utils';
import { createSignal } from 'solid-js';
import { describe, expect, it } from 'vitest';
import { Progress } from './index';

describe('Progress', () => {
  it('reports value, status and formatted text', () => {
    const [value, setValue] = createSignal<number | null>(30);
    const { getByRole, getByTestId, getByText } = render(() => (
      <Progress.Root value={value()}>
        <Progress.Label>Upload</Progress.Label>
        <Progress.Value data-testid="value" />
        <Progress.Track>
          <Progress.Indicator data-testid="indicator" />
        </Progress.Track>
      </Progress.Root>
    ));
    const bar = getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '30');
    expect(bar).toHaveAttribute('data-progressing');
    expect(bar).toHaveAttribute('aria-labelledby', getByText('Upload').id);
    expect(getByTestId('value')).toHaveTextContent('30%');
    expect(getByTestId('indicator').style.width).toBe('30%');
    setValue(100);
    flush();
    expect(bar).toHaveAttribute('data-complete');
    setValue(null);
    flush();
    expect(bar).toHaveAttribute('data-indeterminate');
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(getByTestId('indicator').style.width).toBe('');
  });

  it('accepts a custom format and value render function', () => {
    const { getByTestId } = render(() => (
      <Progress.Root value={42} format={{ style: 'decimal' }}>
        <Progress.Value data-testid="v">{(formatted: string | null) => `${formatted} items`}</Progress.Value>
      </Progress.Root>
    ));
    expect(getByTestId('v')).toHaveTextContent('42 items');
  });
});
