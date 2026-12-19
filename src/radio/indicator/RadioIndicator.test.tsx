// Port of packages/react/src/radio/indicator/RadioIndicator.test.tsx
// Solid: rendered with `test-utils`; state changes go through signals.
// A ref and render-function check stay alongside `describeConformance`.
// Adapted (`skipIf(isJSDOM)` upstream): the animation cases run in jsdom with a stubbed
// `getAnimations` (as `checkbox/indicator/CheckboxIndicator.test.tsx` does) instead of real CSS
// animations and `onAnimationEnd` / `onTransitionEnd`.
import { expect, describe, beforeEach, it, afterEach, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { Radio } from '..';
import { RadioGroup } from '../../radio-group';
import { describeConformance } from '../../../test/describeConformance';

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

describe('<Radio.Indicator />', () => {
  describeConformance((props) => <Radio.Indicator {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => <Radio.Root value="">{node()}</Radio.Root>);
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
        <Radio.Root value="">
          <Radio.Indicator data-testid="indicator" ref={(el) => (element = el)} />
        </Radio.Root>
      ));
      const indicator = screen.getByTestId('indicator');
      expect(indicator.tagName).toBe('SPAN');
      expect(element).toBe(indicator);
    });

    it('supports a render function and class callback', () => {
      render(() => (
        <Radio.Root value="">
          <Radio.Indicator
            class={(state) => (state.checked ? 'is-checked' : undefined)}
            render={(props) => <i {...props} data-testid="indicator" />}
          />
        </Radio.Root>
      ));
      const indicator = screen.getByTestId('indicator');
      expect(indicator.tagName).toBe('I');
      expect(indicator).toHaveClass('is-checked');
    });
  });

  it('should remove the indicator when there is no exit animation defined', async () => {
    const [value, setValue] = createSignal('a');
    render(() => (
      <div>
        <button onClick={() => setValue('b')}>Close</button>
        <RadioGroup value={value()}>
          <Radio.Root value="a">
            <Radio.Indicator class="animation-test-indicator" data-testid="indicator-a" />
          </Radio.Root>
          <Radio.Root value="a">
            <Radio.Indicator class="animation-test-indicator" />
          </Radio.Root>
        </RadioGroup>
      </div>
    ));

    expect(screen.getByTestId('indicator-a')).not.toBe(null);

    fireEvent.click(screen.getByText('Close'));

    await waitFor(() => {
      expect(screen.queryByTestId('indicator-a')).toBe(null);
    });
  });

  it('should remove the indicator when the animation finishes', async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
    const { animation, finish } = createAnimation();

    const [value, setValue] = createSignal('a');
    render(() => (
      <div>
        <button onClick={() => setValue('b')}>Close</button>
        <RadioGroup value={value()}>
          <Radio.Root value="a">
            <Radio.Indicator
              class="animation-test-indicator"
              keepMounted
              data-testid="indicator-a"
              ref={(element) => {
                element.getAnimations = () => [animation];
              }}
            />
          </Radio.Root>
          <Radio.Root value="a">
            <Radio.Indicator class="animation-test-indicator" keepMounted />
          </Radio.Root>
        </RadioGroup>
      </div>
    ));

    const indicator = screen.getByTestId('indicator-a');

    fireEvent.click(screen.getByText('Close'));
    expect(indicator).toHaveAttribute('data-ending-style');

    await new Promise((resolve) => {
      requestAnimationFrame(resolve);
    });
    finish();

    await waitFor(() => {
      expect(indicator).not.toHaveAttribute('data-ending-style');
    });
    expect(screen.getByTestId('indicator-a')).toBe(indicator);
  });

  describe('animations', () => {
    it('triggers enter animation via data-starting-style when mounting', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      const getAnimations = vi.fn((): Animation[] => []);

      const [value, setValue] = createSignal('b');
      render(() => (
        <div>
          <button onClick={() => setValue('a')}>Select a</button>
          <RadioGroup value={value()}>
            <Radio.Root value="a">
              <Radio.Indicator
                class="animation-test-indicator"
                data-testid="indicator-a"
                ref={(element) => {
                  element.getAnimations = getAnimations;
                }}
              />
            </Radio.Root>
            <Radio.Root value="b">
              <Radio.Indicator class="animation-test-indicator" data-testid="indicator-b" />
            </Radio.Root>
          </RadioGroup>
        </div>
      ));
      expect(screen.queryByTestId('indicator-a')).toBe(null);

      fireEvent.click(screen.getByText('Select a'));

      const indicator = screen.getByTestId('indicator-a');
      expect(indicator).toHaveAttribute('data-starting-style');

      await waitFor(() => {
        expect(indicator).not.toHaveAttribute('data-starting-style');
      });

      expect(screen.getByTestId('indicator-a')).not.toBe(null);
    });

    it('applies data-ending-style before unmount', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      const { animation, finish } = createAnimation();

      const [value, setValue] = createSignal('a');
      render(() => (
        <div>
          <button onClick={() => setValue('b')}>Select b</button>
          <RadioGroup value={value()}>
            <Radio.Root value="a">
              <Radio.Indicator
                class="animation-test-indicator"
                data-testid="indicator-a"
                ref={(element) => {
                  element.getAnimations = () => [animation];
                }}
              />
            </Radio.Root>
            <Radio.Root value="b">
              <Radio.Indicator class="animation-test-indicator" data-testid="indicator-b" />
            </Radio.Root>
          </RadioGroup>
        </div>
      ));
      expect(screen.getByTestId('indicator-a')).not.toBe(null);

      fireEvent.click(screen.getByText('Select b'));

      expect(screen.getByTestId('indicator-a')).toHaveAttribute('data-ending-style');

      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
      });
      finish();

      await waitFor(() => {
        expect(screen.queryByTestId('indicator-a')).toBe(null);
      });
    });
  });
});
