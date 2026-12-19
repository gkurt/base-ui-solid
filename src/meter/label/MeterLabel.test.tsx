// Port of packages/react/src/meter/label/MeterLabel.test.tsx
// Dropped: describeConformance. `render={<span id />}` cases use the render function form.
import { expect, vi, describe, it } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, render, screen } from 'test-utils';
import { Meter } from '..';

describe('<Meter.Label />', () => {
  it('updates and clears the meter label association', () => {
    function App() {
      const [labelId, setLabelId] = createSignal('label-a');
      const [showLabel, setShowLabel] = createSignal(true);

      return (
        <>
          <Meter.Root value={40}>
            <Show when={showLabel()}>
              <Meter.Label id={labelId()}>Battery level</Meter.Label>
            </Show>
          </Meter.Root>
          <button type="button" onClick={() => setLabelId('label-b')}>
            Change id
          </button>
          <button type="button" onClick={() => setShowLabel(false)}>
            Remove label
          </button>
        </>
      );
    }

    render(() => <App />);

    const meter = screen.getByRole('meter');
    expect(meter).toHaveAttribute('aria-labelledby', 'label-a');

    fireEvent.click(screen.getByRole('button', { name: 'Change id' }));
    expect(meter).toHaveAttribute('aria-labelledby', 'label-b');

    fireEvent.click(screen.getByRole('button', { name: 'Remove label' }));
    expect(meter).not.toHaveAttribute('aria-labelledby');
  });

  it('throws a descriptive error when rendered outside <Meter.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Meter.Label />)).toThrow(
        'MeterRootContext is missing. Meter parts must be placed within <Meter.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('prop: render', () => {
    it('labels the meter with the id of the render element', () => {
      render(() => (
        <Meter.Root value={30}>
          <Meter.Label render={(props) => <span {...props} id="custom" />}>Upload</Meter.Label>
        </Meter.Root>
      ));

      expect(screen.getByText('Upload')).toHaveAttribute('id', 'custom');
    });
  });
});
