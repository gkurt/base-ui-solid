// Port of packages/react/src/menu/checkbox-item-indicator/MenuCheckboxItemIndicator.test.tsx
//
// Solid: rewritten against `test-utils`. The case without an exit animation runs in JSDOM (with
// animations disabled, frames need no stubbing). Dropped: the browser-only cases
// (`it.skipIf(isJSDOM)`) that wait for a CSS exit animation.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.CheckboxItemIndicator />', () => {
  describeConformance((props) => <Menu.CheckboxItemIndicator keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.CheckboxItem>{node()}</Menu.CheckboxItem>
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

  it('throws when rendered outside Menu.CheckboxItem', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Menu.CheckboxItemIndicator />)).toThrow(
        'MenuCheckboxItemContext is missing. MenuCheckboxItem parts must be placed within <Menu.CheckboxItem>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('should remove the indicator when there is no exit animation defined', async () => {
    const [checked, setChecked] = createSignal(true);
    render(() => (
      <div>
        <button onClick={() => setChecked(false)}>Close</button>
        <Menu.Root open modal={false}>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.CheckboxItem checked={checked()}>
                  <Menu.CheckboxItemIndicator data-testid="indicator" />
                </Menu.CheckboxItem>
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
    const [checked, setChecked] = createSignal(true);
    render(() => (
      <div>
        <button onClick={() => setChecked(false)}>Close</button>
        <Menu.Root open modal={false}>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.CheckboxItem checked={checked()}>
                  <Menu.CheckboxItemIndicator data-testid="indicator" keepMounted />
                </Menu.CheckboxItem>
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
