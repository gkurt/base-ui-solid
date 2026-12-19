// Port of packages/react/src/meter/label/MeterLabel.test.tsx
// `render={<span id="custom" />}` becomes a render function with the part's own `id`.
// Dropped: 'does not reference a missing id when the render element removes it' (reads the id of a
// React element `render` prop; Solid render functions are opaque, like upstream's render callbacks,
// see `internals/resolveRenderedId.ts`).
import { expect, vi, describe, it } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, render, screen } from 'test-utils';
import { Meter } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Meter.Label />', () => {
  describeConformance((props) => <Meter.Label {...props} />, () => ({
    render: (node) => {
      return render(() => <Meter.Root value={50}>{node()}</Meter.Root>);
    },
    refInstanceof: window.HTMLSpanElement,
  }));

  it('updates and clears the meter label association', () => {
    function App() {
      const [labelId, setLabelId] = createSignal('label-a');
      const [showLabel, setShowLabel] = createSignal(true);

      return (
        <>
          <Meter.Root value={50}>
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
          <Meter.Label id="custom" render={(props) => <span {...props} />}>
            Battery
          </Meter.Label>
        </Meter.Root>
      ));

      expect(screen.getByText('Battery')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('meter')).toHaveAttribute('aria-labelledby', 'custom');
    });
  });
});
