// Port of packages/react/src/select/filter-root/SelectFilterRoot.screenReaderPress.test.tsx
//
// Solid: rewritten against `test-utils`. Upstream skips the whole file under jsdom because
// `isVirtualPointerEvent` short-circuits there; here the platform's jsdom flag is turned off for
// each case instead, so all cases run. Nothing dropped.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { platform } from '../../base-utils/platform';
import { Select } from '..';

// A mutable copy of `env`, so the cases can turn the jsdom flag off.
vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );
  return { platform: { ...actual.platform, env: { ...actual.platform.env } } };
});

function Test(props: { onValueChange?: Select.Root.Props<string>['onValueChange'] }) {
  return (
    <Select.FilterProvider>
      <Select.Root onValueChange={props.onValueChange}>
        <Select.Trigger data-testid="trigger">
          <Select.Value placeholder="Country" />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup data-testid="popup">
              <Select.Input aria-label="Filter countries" />
              <Select.List>
                <Select.Item value="au">Australia</Select.Item>
                <Select.Item value="fr">France</Select.Item>
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </Select.FilterProvider>
  );
}

function fireScreenReaderMouseDown(element: Element) {
  fireEvent.pointerDown(element, {
    pointerType: 'mouse',
    width: 1,
    height: 1,
    pressure: 0,
    detail: 0,
  });
  fireEvent.mouseDown(element, { detail: 0 });
}

// Chrome performs a screen reader activation (TalkBack, VoiceOver, NVDA) as a synthetic mouse
// press: a zero-pressure 1x1 `pointerdown` followed by `mousedown` and a `detail: 0` click.
function fireScreenReaderPress(element: Element) {
  fireScreenReaderMouseDown(element);
  fireEvent.mouseUp(element, { detail: 0 });
  fireEvent.click(element, { detail: 0 });
}

describe('<Select.FilterProvider /> with a screen reader press', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    (platform.env as { jsdom: boolean }).jsdom = false;
  });

  afterEach(() => {
    (platform.env as { jsdom: boolean }).jsdom = true;
  });

  it('opens the popup, focuses the input, and highlights the first option', async () => {
    render(() => <Test />);

    fireScreenReaderPress(screen.getByTestId('trigger'));

    const input = await screen.findByRole('searchbox', { name: 'Filter countries' });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });
    await waitFor(() => {
      expect(input).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('option', { name: 'Australia' }).id,
      );
    });
  });

  it('does not highlight an option after an ordinary mouse press', async () => {
    render(() => <Test />);
    const trigger = screen.getByTestId('trigger');

    // A real pressed mouse reports non-zero pressure, so it is not a virtual press.
    fireEvent.pointerDown(trigger, {
      pointerType: 'mouse',
      width: 1,
      height: 1,
      pressure: 0.5,
      detail: 1,
    });
    fireEvent.mouseDown(trigger, { detail: 1 });
    fireEvent.mouseUp(trigger, { detail: 1 });
    fireEvent.click(trigger, { detail: 1 });

    const input = await screen.findByRole('searchbox', { name: 'Filter countries' });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });
    expect(input).not.toHaveAttribute('aria-activedescendant');
  });

  it('selects an unhighlighted option pressed from the screen reader cursor', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(() => <Test onValueChange={onValueChange} />);
    await user.click(screen.getByTestId('trigger'));
    const input = await screen.findByRole('searchbox', { name: 'Filter countries' });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });
    const option = screen.getByRole('option', { name: 'France' });
    expect(option).not.toHaveAttribute('data-highlighted');

    // Safari VoiceOver presses the option under its cursor with a bare click, without moving
    // the highlight or sending pointer events first.
    fireEvent.click(option, { detail: 0 });

    expect(onValueChange).toHaveBeenCalledExactlyOnceWith('fr', expect.anything());
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).toBe(null);
    });
  });
});
