// Port of packages/react/src/switch/thumb/SwitchThumb.test.tsx
// Solid: rendered with `test-utils`. The ref and render-function cases below stay alongside
// `describeConformance`.
import { expect, vi, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Switch } from '..';
import { SwitchRootContext } from '../root/SwitchRootContext';
import { describeConformance } from '../../../test/describeConformance';

const testContext: SwitchRootContext = {
  checked: false,
  disabled: false,
  readOnly: false,
  required: false,
  dirty: false,
  touched: false,
  filled: false,
  focused: false,
  valid: null,
};

describe('<Switch.Thumb />', () => {
  describeConformance((props) => <Switch.Thumb {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render: (node) => {
      return render(() => (
        <SwitchRootContext value={testContext}>{node()}</SwitchRootContext>
      ));
    },
  }));

  describe('conformance', () => {
    it('renders a span and forwards the ref', () => {
      let element: HTMLElement | undefined;
      render(() => (
        <SwitchRootContext value={testContext}>
          <Switch.Thumb data-testid="thumb" ref={(el) => (element = el)} />
        </SwitchRootContext>
      ));
      const thumb = screen.getByTestId('thumb');
      expect(thumb.tagName).toBe('SPAN');
      expect(element).toBe(thumb);
    });

    it('supports a render function and class callback', () => {
      render(() => (
        <SwitchRootContext value={testContext}>
          <Switch.Thumb
            data-testid="thumb"
            class={(state) => (state.checked ? 'on' : 'off')}
            render={(props) => <em {...props} />}
          />
        </SwitchRootContext>
      ));
      const thumb = screen.getByTestId('thumb');
      expect(thumb.tagName).toBe('EM');
      expect(thumb).toHaveClass('off');
    });
  });

  it('throws a descriptive error when rendered outside <Switch.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Switch.Thumb />)).toThrow(
        'SwitchRootContext is missing. Switch parts must be placed within <Switch.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
