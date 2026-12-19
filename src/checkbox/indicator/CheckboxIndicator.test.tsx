// Port of packages/react/src/checkbox/indicator/CheckboxIndicator.test.tsx
// Solid: rendered with `test-utils`; state changes go through signals; `user.click` becomes
// user-event's click followed by a flush. The `React.Profiler` commit log in 'removes all
// indicators in a single commit when multiple checkboxes are unchecked' becomes a
// MutationObserver log of the indicator count after each batch of DOM changes.
import { expect, vi, describe, beforeEach, it, afterEach } from 'vitest';
import { createSignal, For } from 'solid-js';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Checkbox } from '..';
import { CheckboxRootContext } from '../root/CheckboxRootContext';
import type { CheckboxRootState } from '../root/CheckboxRoot';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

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

describe('<Checkbox.Indicator />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describeConformance((props) => <Checkbox.Indicator {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => (
        <CheckboxRootContext value={testContext}>{node()}</CheckboxRootContext>
      ));
    },
  }));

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

      const [checked, setChecked] = createSignal(true);

      return (
        <div>
          <style>{style}</style>
          <button onClick={() => setChecked(false)}>Close</button>
          <Checkbox.Root checked={checked()}>
            <Checkbox.Indicator
              class="animation-test-indicator"
              data-testid="indicator"
              onAnimationEnd={notifyAnimationFinished}
              keepMounted
            />
          </Checkbox.Root>
        </div>
      );
    }

    const user = userEvent.setup();
    render(() => <Test />);
    expect(screen.getByTestId('indicator')).not.toBe(null);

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
      const getAnimations = vi.fn((): Animation[] => []);

      function notifyTransitionFinished() {
        transitionFinished = true;
      }

      function handleIndicatorRef(element: HTMLSpanElement | null) {
        if (element) {
          element.getAnimations = getAnimations;
        }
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
        const [checked, setChecked] = createSignal(false);

        function handleCheck() {
          setChecked(true);
        }

        return (
          <div>
            <style>{style}</style>
            <button onClick={handleCheck}>Check</button>
            <Checkbox.Root checked={checked()}>
              <Checkbox.Indicator
                class="animation-test-indicator"
                data-testid="indicator"
                onTransitionEnd={notifyTransitionFinished}
                ref={handleIndicatorRef}
              />
            </Checkbox.Root>
          </div>
        );
      }

      const user = userEvent.setup();
      render(() => <Test />);
      expect(screen.queryByTestId('indicator')).toBe(null);

      await user.click(screen.getByText('Check'));
      flush();

      await waitFor(() => {
        expect(transitionFinished).toBe(true);
      });

      expect(screen.getByTestId('indicator')).not.toBe(null);
      expect(getAnimations).not.toHaveBeenCalled();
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
        const [checked, setChecked] = createSignal(true);

        function handleUncheck() {
          setChecked(false);
        }

        return (
          <div>
            <style>{style}</style>
            <button onClick={handleUncheck}>Uncheck</button>
            <Checkbox.Root checked={checked()}>
              <Checkbox.Indicator class="animation-test-indicator" data-testid="indicator" />
            </Checkbox.Root>
          </div>
        );
      }

      render(() => <Test />);
      expect(screen.getByTestId('indicator')).not.toBe(null);

      // `user.click` can yield a frame, which is long enough for the 1ms animation to finish.
      fireEvent.click(screen.getByText('Uncheck'));

      expect(screen.getByTestId('indicator')).toHaveAttribute('data-ending-style');

      await waitFor(() => {
        expect(screen.queryByTestId('indicator')).toBe(null);
      });
    });

    it('removes all indicators in a single commit when multiple checkboxes are unchecked', async () => {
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

      const indicatorCounts: number[] = [];

      function Test() {
        const [checked, setChecked] = createSignal(true);

        function handleUncheck() {
          setChecked(false);
        }

        return (
          <div>
            <style>{style}</style>
            <button onClick={handleUncheck}>Uncheck</button>
            <div data-testid="checkboxes">
              <For each={Array.from({ length: 10 }, (_, index) => index)}>
                {(index) => (
                  <Checkbox.Root checked={checked()}>
                    <Checkbox.Indicator
                      class="animation-test-indicator"
                      data-testid={`indicator-${index}`}
                    />
                  </Checkbox.Root>
                )}
              </For>
            </div>
          </div>
        );
      }

      const user = userEvent.setup();
      render(() => <Test />);

      // Solid: no `React.Profiler`; log the indicator count after each batch of DOM changes.
      const observer = new MutationObserver(() => {
        indicatorCounts.push(document.querySelectorAll('[data-testid^="indicator-"]').length);
      });
      observer.observe(screen.getByTestId('checkboxes'), { childList: true, subtree: true });

      const commitsBeforeUncheck = indicatorCounts.length;

      try {
        await user.click(screen.getByText('Uncheck'));
        flush();

        await waitFor(() => {
          expect(screen.queryByTestId('indicator-0')).toBe(null);
        });
        expect(screen.queryByTestId('indicator-9')).toBe(null);
      } finally {
        observer.disconnect();
      }

      const countsAfterUncheck = indicatorCounts.slice(commitsBeforeUncheck);
      expect(countsAfterUncheck).toContain(0);
      expect(countsAfterUncheck.every((count) => count === 0 || count === 10)).toBe(true);
    });
  });
});
