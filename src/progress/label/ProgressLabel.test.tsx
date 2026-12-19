// Port of packages/react/src/progress/label/ProgressLabel.test.tsx
// `render={<span id />}` cases use the render function form.
import { expect, vi, describe, it } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, render, screen } from 'test-utils';
import { Progress } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Progress.Label />', () => {
  describeConformance((props) => <Progress.Label {...props} />, () => ({
    render: (node) => {
      return render(() => <Progress.Root value={40}>{node()}</Progress.Root>);
    },
    refInstanceof: window.HTMLSpanElement,
  }));

  it('updates and clears the progress bar label association', () => {
    function App() {
      const [labelId, setLabelId] = createSignal('label-a');
      const [showLabel, setShowLabel] = createSignal(true);

      return (
        <>
          <Progress.Root value={40}>
            <Show when={showLabel()}>
              <Progress.Label id={labelId()}>Upload progress</Progress.Label>
            </Show>
          </Progress.Root>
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

    const progressbar = screen.getByRole('progressbar');
    expect(progressbar).toHaveAttribute('aria-labelledby', 'label-a');

    fireEvent.click(screen.getByRole('button', { name: 'Change id' }));
    expect(progressbar).toHaveAttribute('aria-labelledby', 'label-b');

    fireEvent.click(screen.getByRole('button', { name: 'Remove label' }));
    expect(progressbar).not.toHaveAttribute('aria-labelledby');
  });

  it('throws a descriptive error when rendered outside <Progress.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Progress.Label />)).toThrow(
        'ProgressRootContext is missing. Progress parts must be placed within <Progress.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('prop: render', () => {
    it('labels the progressbar with the id of the render element', () => {
      render(() => (
        <Progress.Root value={30}>
          <Progress.Label render={(props) => <span {...props} id="custom" />}>Upload</Progress.Label>
        </Progress.Root>
      ));

      expect(screen.getByText('Upload')).toHaveAttribute('id', 'custom');
    });
  });
});
