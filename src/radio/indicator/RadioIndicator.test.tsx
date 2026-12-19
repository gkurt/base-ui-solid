// Port of packages/react/src/radio/indicator/RadioIndicator.test.tsx
// Solid: rendered with `test-utils`; state changes go through signals; `user.click` becomes
// user-event's click followed by a flush.
import { expect, describe, beforeEach, it, afterEach } from 'vitest';
import { createSignal } from 'solid-js';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Radio } from '..';
import { RadioGroup } from '../../radio-group';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

describe('<Radio.Indicator />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describeConformance((props) => <Radio.Indicator {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => <Radio.Root value="">{node()}</Radio.Root>);
    },
  }));

  it('should remove the indicator when there is no exit animation defined', async ({ skip }) => {
    if (isJSDOM) {
      skip();
    }

    function Test() {
      const [value, setValue] = createSignal('a');
      return (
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
      );
    }

    const user = userEvent.setup();
    render(() => <Test />);

    expect(screen.getByTestId('indicator-a')).not.toBe(null);

    const closeButton = screen.getByText('Close');

    await user.click(closeButton);
    flush();

    await waitFor(() => {
      expect(screen.queryByTestId('indicator-a')).toBe(null);
    });
  });

  it('should remove the indicator when the animation finishes', async ({ skip }) => {
    if (isJSDOM) {
      skip();
    }

    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

    let animationFinished = false;
    const notifyAnimationFinished = () => {
      animationFinished = true;
    };

    function Test() {
      const style = `
        @keyframes test-anim {
          to {
            opacity: 0;
          }
        }

        .animation-test-indicator[data-ending-style] {
          animation: test-anim 1ms;
        }
      `;

      const [value, setValue] = createSignal('a');

      return (
        <div>
          <style>{style}</style>
          <button onClick={() => setValue('b')}>Close</button>
          <RadioGroup value={value()}>
            <Radio.Root value="a">
              <Radio.Indicator
                class="animation-test-indicator"
                keepMounted
                onAnimationEnd={notifyAnimationFinished}
                data-testid="indicator-a"
              />
            </Radio.Root>
            <Radio.Root value="a">
              <Radio.Indicator class="animation-test-indicator" keepMounted />
            </Radio.Root>
          </RadioGroup>
        </div>
      );
    }

    const user = userEvent.setup();
    render(() => <Test />);

    expect(screen.getByTestId('indicator-a')).not.toBe(null);

    const closeButton = screen.getByText('Close');
    await user.click(closeButton);
    flush();

    await waitFor(() => {
      expect(animationFinished).toBe(true);
    });
  });

  describe.skipIf(isJSDOM)('animations', () => {
    afterEach(() => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    });

    it('triggers enter animation via data-starting-style when mounting', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      let transitionFinished = false;
      function notifyTransitionFinished() {
        transitionFinished = true;
      }

      const style = `
        .animation-test-indicator {
          transition: opacity 1ms;
        }

        .animation-test-indicator[data-starting-style],
        .animation-test-indicator[data-ending-style] {
          opacity: 0;
        }
      `;

      function Test() {
        const [value, setValue] = createSignal('b');

        function handleSelectA() {
          setValue('a');
        }

        return (
          <div>
            <style>{style}</style>
            <button onClick={handleSelectA}>Select a</button>
            <RadioGroup value={value()}>
              <Radio.Root value="a">
                <Radio.Indicator
                  class="animation-test-indicator"
                  data-testid="indicator-a"
                  onTransitionEnd={notifyTransitionFinished}
                />
              </Radio.Root>
              <Radio.Root value="b">
                <Radio.Indicator class="animation-test-indicator" data-testid="indicator-b" />
              </Radio.Root>
            </RadioGroup>
          </div>
        );
      }

      const user = userEvent.setup();
      render(() => <Test />);
      expect(screen.queryByTestId('indicator-a')).toBe(null);

      await user.click(screen.getByText('Select a'));
      flush();

      await waitFor(() => {
        expect(transitionFinished).toBe(true);
      });

      expect(screen.getByTestId('indicator-a')).not.toBe(null);
    });

    it('applies data-ending-style before unmount', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const style = `
        @keyframes test-anim {
          to {
            opacity: 0;
          }
        }

        .animation-test-indicator[data-ending-style] {
          animation: test-anim 1ms;
        }
      `;

      function Test() {
        const [value, setValue] = createSignal('a');

        function handleSelectB() {
          setValue('b');
        }

        return (
          <div>
            <style>{style}</style>
            <button onClick={handleSelectB}>Select b</button>
            <RadioGroup value={value()}>
              <Radio.Root value="a">
                <Radio.Indicator class="animation-test-indicator" data-testid="indicator-a" />
              </Radio.Root>
              <Radio.Root value="b">
                <Radio.Indicator class="animation-test-indicator" data-testid="indicator-b" />
              </Radio.Root>
            </RadioGroup>
          </div>
        );
      }

      render(() => <Test />);
      expect(screen.getByTestId('indicator-a')).not.toBe(null);

      fireEvent.click(screen.getByText('Select b'));

      expect(screen.getByTestId('indicator-a')).toHaveAttribute('data-ending-style');

      await waitFor(() => {
        expect(screen.queryByTestId('indicator-a')).toBe(null);
      });
    });
  });
});
