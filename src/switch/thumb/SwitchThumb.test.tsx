// Port of packages/react/src/switch/thumb/SwitchThumb.test.tsx
// Solid: rendered with `test-utils`.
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
