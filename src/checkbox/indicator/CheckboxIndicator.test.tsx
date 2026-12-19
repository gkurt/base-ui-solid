// Port of packages/react/src/checkbox/indicator/CheckboxIndicator.test.tsx
// Solid: rendered with `test-utils`; state changes go through signals. A ref and render-function
// check stay alongside `describeConformance`.
// Dropped:
// - React-only: 'removes all indicators in a single commit when multiple checkboxes are unchecked'
//   (`React.Profiler` commits).
// Adapted (`skipIf(isJSDOM)` upstream): the animation cases run in jsdom with a stubbed
// `getAnimations` (as `utils/ItemIndicator.test.tsx` does) instead of real CSS animations.
import { expect, vi, describe, beforeEach, afterEach, it } from 'vitest';
import { createSignal } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Checkbox } from '..';
import { CheckboxRootContext } from '../root/CheckboxRootContext';
import type { CheckboxRootState } from '../root/CheckboxRoot';
import { describeConformance } from '../../../test/describeConformance';

const testContext: CheckboxRootState = {
  checked: true,
  disabled: false,
  readOnly: false,
  required: false,
  indeterminate: false,
  dirty: false,
  touched: false,
  valid: null,
  filled: false,
  focused: false,
};

function createAnimation() {
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const animation = {
    finished,
    effect: { getTiming: () => ({ duration: 1, iterations: 1 }) },
  } as unknown as Animation;
  return { animation, finish };
}

describe('<Checkbox.Indicator />', () => {
  describeConformance((props) => <Checkbox.Indicator {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => (
        <CheckboxRootContext value={testContext}>{node()}</CheckboxRootContext>
      ));
    },
  }));

  let animationsDisabled: boolean;
  beforeEach(() => {
    animationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });
  afterEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = animationsDisabled;
  });

  describe('conformance', () => {
    it('renders a span and forwards the ref', () => {
      let element: HTMLSpanElement | undefined;
      render(() => (
        <CheckboxRootContext value={testContext}>
          <Checkbox.Indicator data-testid="indicator" ref={(el) => (element = el)} />
        </CheckboxRootContext>
      ));
      const indicator = screen.getByTestId('indicator');
      expect(indicator.tagName).toBe('SPAN');
      expect(element).toBe(indicator);
    });

    it('supports a render function and class callback', () => {
      render(() => (
        <CheckboxRootContext value={testContext}>
          <Checkbox.Indicator
            class={(state) => (state.checked ? 'is-checked' : undefined)}
            render={(props) => <i {...props} data-testid="indicator" />}
          />
        </CheckboxRootContext>
      ));
      const indicator = screen.getByTestId('indicator');
      expect(indicator.tagName).toBe('I');
      expect(indicator).toHaveClass('is-checked');
    });
  });

  it('throws a descriptive error when rendered outside <Checkbox.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Checkbox.Indicator />)).toThrow(
        'CheckboxRootContext is missing. Checkbox parts must be placed within <Checkbox.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('should not render indicator by default', () => {
    render(() => (
      <Checkbox.Root>
        <Checkbox.Indicator data-testid="indicator" />
      </Checkbox.Root>
    ));
    const indicator = screen.queryByTestId('indicator');
    expect(indicator).toBe(null);
  });

  it('should render indicator when checked', () => {
    render(() => (
      <Checkbox.Root checked>
        <Checkbox.Indicator data-testid="indicator" />
      </Checkbox.Root>
    ));
    const indicator = screen.getByTestId('indicator');
    expect(indicator).not.toBe(null);
  });

  describe('prop: keepMounted', () => {
    it('should keep indicator mounted when unchecked', () => {
      render(() => (
        <Checkbox.Root>
          <Checkbox.Indicator data-testid="indicator" keepMounted />
        </Checkbox.Root>
      ));
      const indicator = screen.getByTestId('indicator');
      expect(indicator).not.toBe(null);
    });

    it('should keep indicator mounted when checked', () => {
      render(() => (
        <Checkbox.Root checked>
          <Checkbox.Indicator data-testid="indicator" keepMounted />
        </Checkbox.Root>
      ));
      const indicator = screen.getByTestId('indicator');
      expect(indicator).not.toBe(null);
    });

    it('should keep indicator mounted when indeterminate', () => {
      render(() => (
        <Checkbox.Root indeterminate>
          <Checkbox.Indicator data-testid="indicator" keepMounted />
        </Checkbox.Root>
      ));
      const indicator = screen.getByTestId('indicator');
      expect(indicator).not.toBe(null);
    });
  });

  it('should remove the indicator when there is no exit animation defined', async () => {
    const [checked, setChecked] = createSignal(true);
    render(() => (
      <div>
        <button onClick={() => setChecked(false)}>Close</button>
        <Checkbox.Root checked={checked()}>
          <Checkbox.Indicator data-testid="indicator" />
        </Checkbox.Root>
      </div>
    ));

    expect(screen.getByTestId('indicator')).not.toBe(null);

    fireEvent.click(screen.getByText('Close'));

    await waitFor(() => {
      expect(screen.queryByTestId('indicator')).toBe(null);
    });
  });

  describe('animations', () => {
    it('triggers enter animation via data-starting-style when mounting', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      const getAnimations = vi.fn((): Animation[] => []);

      const [checked, setChecked] = createSignal(false);
      render(() => (
        <div>
          <button onClick={() => setChecked(true)}>Check</button>
          <Checkbox.Root checked={checked()}>
            <Checkbox.Indicator
              data-testid="indicator"
              ref={(element) => {
                element.getAnimations = getAnimations;
              }}
            />
          </Checkbox.Root>
        </div>
      ));
      expect(screen.queryByTestId('indicator')).toBe(null);

      fireEvent.click(screen.getByText('Check'));

      const indicator = screen.getByTestId('indicator');
      expect(indicator).toHaveAttribute('data-starting-style');

      await waitFor(() => {
        expect(indicator).not.toHaveAttribute('data-starting-style');
      });

      expect(screen.getByTestId('indicator')).not.toBe(null);
      expect(getAnimations).not.toHaveBeenCalled();
    });

    it('applies data-ending-style before unmount', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      const { animation, finish } = createAnimation();

      const [checked, setChecked] = createSignal(true);
      render(() => (
        <div>
          <button onClick={() => setChecked(false)}>Uncheck</button>
          <Checkbox.Root checked={checked()}>
            <Checkbox.Indicator
              data-testid="indicator"
              ref={(element) => {
                element.getAnimations = () => [animation];
              }}
            />
          </Checkbox.Root>
        </div>
      ));
      expect(screen.getByTestId('indicator')).not.toBe(null);

      fireEvent.click(screen.getByText('Uncheck'));

      expect(screen.getByTestId('indicator')).toHaveAttribute('data-ending-style');

      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
      });
      finish();

      await waitFor(() => {
        expect(screen.queryByTestId('indicator')).toBe(null);
      });
    });

    it('should remove the indicator when the animation finishes (keepMounted keeps it)', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      const { animation, finish } = createAnimation();

      const [checked, setChecked] = createSignal(true);
      render(() => (
        <Checkbox.Root checked={checked()}>
          <Checkbox.Indicator
            data-testid="indicator"
            keepMounted
            ref={(element) => {
              element.getAnimations = () => [animation];
            }}
          />
        </Checkbox.Root>
      ));

      setChecked(false);
      flush();
      const indicator = screen.getByTestId('indicator');
      expect(indicator).toHaveAttribute('data-ending-style');

      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
      });
      finish();

      await waitFor(() => {
        expect(indicator).not.toHaveAttribute('data-ending-style');
      });
      expect(screen.getByTestId('indicator')).toBe(indicator);
    });
  });
});
