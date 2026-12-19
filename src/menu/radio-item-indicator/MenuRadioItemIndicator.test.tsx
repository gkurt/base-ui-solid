// Port of packages/react/src/menu/radio-item-indicator/MenuRadioItemIndicator.test.tsx
//
// Solid: rewritten against `test-utils`. The case without an exit animation runs in JSDOM (with
// animations disabled, frames need no stubbing). Dropped: the browser-only cases
// (`it.skipIf(isJSDOM)`) that wait for a CSS exit animation.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.RadioItemIndicator />', () => {
  describeConformance((props) => <Menu.RadioItemIndicator keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.RadioGroup>
                  <Menu.RadioItem value="">{node()}</Menu.RadioItem>
                </Menu.RadioGroup>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  afterEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
  });

  it('throws when rendered outside Menu.RadioItem', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Menu.RadioItemIndicator />)).toThrow(
        'MenuRadioItemContext is missing. MenuRadioItem parts must be placed within <Menu.RadioItem>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('should remove the indicator when there is no exit animation defined', async () => {
    const [value, setValue] = createSignal('a');
    render(() => (
      <div>
        <button onClick={() => setValue('b')}>Close</button>
        <Menu.Root open modal={false}>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.RadioGroup value={value()}>
                  <Menu.RadioItem value="a">
                    <Menu.RadioItemIndicator data-testid="indicator" />
                  </Menu.RadioItem>
                  <Menu.RadioItem value="b">
                    <Menu.RadioItemIndicator keepMounted />
                  </Menu.RadioItem>
                </Menu.RadioGroup>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
    ));

    const indicator = screen.getByTestId('indicator');
    expect(indicator).toHaveAttribute('aria-hidden', 'true');
    expect(indicator).toHaveAttribute('data-checked', '');

    fireEvent.click(screen.getByText('Close'));

    await waitFor(() => {
      expect(screen.queryByTestId('indicator')).toBe(null);
    });
  });

  it('keeps the indicator mounted when `keepMounted` is set', async () => {
    const [value, setValue] = createSignal('a');
    render(() => (
      <div>
        <button onClick={() => setValue('b')}>Close</button>
        <Menu.Root open modal={false}>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.RadioGroup value={value()}>
                  <Menu.RadioItem value="a">
                    <Menu.RadioItemIndicator data-testid="indicator" keepMounted />
                  </Menu.RadioItem>
                  <Menu.RadioItem value="b">
                    <Menu.RadioItemIndicator keepMounted />
                  </Menu.RadioItem>
                </Menu.RadioGroup>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
    ));

    fireEvent.click(screen.getByText('Close'));

    await waitFor(() => {
      expect(screen.getByTestId('indicator')).toHaveAttribute('data-unchecked', '');
    });
    expect(screen.getByTestId('indicator')).not.toHaveAttribute('data-checked');
  });
});
