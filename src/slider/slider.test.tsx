import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it, vi } from 'vitest';
import { Slider } from './index';

describe('Slider', () => {
  it('keyboard changes the value and commits', () => {
    const onValueChange = vi.fn();
    const onValueCommitted = vi.fn();
    const { getByRole, getByText } = render(() => (
      <Slider.Root defaultValue={50} step={5} onValueChange={onValueChange} onValueCommitted={onValueCommitted}>
        <Slider.Value />
        <Slider.Control>
          <Slider.Track>
            <Slider.Indicator data-testid="ind" />
            <Slider.Thumb />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    ));
    const input = getByRole('slider');
    expect(input).toHaveAttribute('aria-valuenow', '50');
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(onValueChange).toHaveBeenCalledWith(55, expect.objectContaining({ reason: 'keyboard' }));
    expect(onValueCommitted).toHaveBeenCalledWith(55, expect.anything());
    expect(input).toHaveAttribute('aria-valuenow', '55');
    expect(getByText('55')).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'PageUp' });
    expect(input).toHaveAttribute('aria-valuenow', '65');
    fireEvent.keyDown(input, { key: 'End' });
    expect(input).toHaveAttribute('aria-valuenow', '100');
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(input).toHaveAttribute('aria-valuenow', '100');
  });

  it('range thumbs cannot cross; indicator spans values', () => {
    const { getAllByRole, getByTestId } = render(() => (
      <Slider.Root defaultValue={[20, 30]}>
        <Slider.Control>
          <Slider.Track>
            <Slider.Indicator data-testid="ind" />
            <Slider.Thumb />
            <Slider.Thumb />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    ));
    const [lo, hi] = getAllByRole('slider');
    const ind = getByTestId('ind');
    expect(ind.style.width).toBe('10%');
    fireEvent.keyDown(lo, { key: 'End' });
    expect(lo).toHaveAttribute('aria-valuenow', '30');
    fireEvent.keyDown(hi, { key: 'Home' });
    expect(hi).toHaveAttribute('aria-valuenow', '30');
  });

  it('pointer down on the control moves the closest thumb', () => {
    const { getAllByRole, getByTestId } = render(() => (
      <Slider.Root defaultValue={[10, 90]}>
        <Slider.Control data-testid="control">
          <Slider.Thumb />
          <Slider.Thumb />
        </Slider.Control>
      </Slider.Root>
    ));
    const control = getByTestId('control');
    control.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 10, right: 200, bottom: 10, x: 0, y: 0, toJSON() {} });
    fireEvent.pointerDown(control, { clientX: 150, button: 0, pointerId: 1 });
    const [, hi] = getAllByRole('slider');
    expect(hi).toHaveAttribute('aria-valuenow', '75');
    expect(control).toHaveAttribute('data-dragging');
    fireEvent.pointerMove(control, { clientX: 160, pointerId: 1 });
    expect(hi).toHaveAttribute('aria-valuenow', '80');
    fireEvent.pointerUp(control, { pointerId: 1 });
    expect(control).not.toHaveAttribute('data-dragging');
  });
});
