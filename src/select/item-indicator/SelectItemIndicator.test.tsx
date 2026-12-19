// Port of packages/react/src/select/item-indicator/SelectItemIndicator.test.tsx
// `setProps` becomes a signal.
import { beforeEach, describe, expect, it } from 'vitest';
import { flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { isJSDOM } from '../../base-utils/testUtils';
import { Select } from '..';
import { setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.ItemIndicator />', () => {
  describeConformance((props) => <Select.ItemIndicator {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => (
        <Select.Root open>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Positioner>
            <Select.Item>{node()}</Select.Item>
          </Select.Positioner>
        </Select.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  function TestComponent(props: { value: string; keepMounted?: boolean }) {
    return (
      <Select.Root value={props.value} open>
        <Select.Trigger />
        <Select.Positioner>
          <Select.Popup>
            <Select.Item value="a">
              a
              <Select.ItemIndicator keepMounted={props.keepMounted} data-testid="indicator" />
            </Select.Item>
            <Select.Item value="b">b</Select.Item>
          </Select.Popup>
        </Select.Positioner>
      </Select.Root>
    );
  }

  it('settles out of its transition state after the item is deselected', async () => {
    const user = setupUser();
    render(() => (
      <Select.Root multiple defaultOpen defaultValue={['a']}>
        <Select.Trigger>
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="a">
                a
                <Select.ItemIndicator keepMounted data-testid="indicator" />
              </Select.Item>
              <Select.Item value="b">b</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const indicator = screen.getByTestId('indicator');
    expect(indicator).toHaveAttribute('data-selected');

    await user.click(screen.getByRole('option', { name: 'a' }));

    await waitFor(() => {
      expect(indicator).not.toHaveAttribute('data-selected');
    });

    // A kept-mounted indicator must not be left advertising an exit transition once the
    // deselection has finished, or `[data-ending-style]` CSS would stick permanently.
    await waitFor(() => {
      expect(indicator).not.toHaveAttribute('data-ending-style');
    });
  });

  it.skipIf(isJSDOM)('marks its exit transition while the item is deselected', async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
    const [value, setValue] = signal('a');
    render(() => (
      <>
        <style>
          {`@keyframes indicator-exit { to { opacity: 0; } }
              [data-testid="indicator"][data-ending-style] { animation: indicator-exit 100ms; }`}
        </style>
        <TestComponent value={value()} keepMounted />
      </>
    ));
    const indicator = screen.getByTestId('indicator');
    expect(indicator).not.toHaveAttribute('data-ending-style');

    setValue('b');
    flush();

    await waitFor(() => {
      expect(indicator).toHaveAttribute('data-ending-style');
    });
    await waitFor(() => {
      expect(indicator).not.toHaveAttribute('data-ending-style');
    });
  });

  it('mounts only while selected when keepMounted is false', () => {
    const [value, setValue] = signal('b');
    render(() => <TestComponent value={value()} />);

    expect(screen.queryByTestId('indicator')).toBe(null);

    setValue('a');
    flush();

    const indicator = screen.getByTestId('indicator');
    expect(indicator).toHaveAttribute('data-selected');
    expect(indicator).toHaveAttribute('aria-hidden', 'true');
    expect(indicator).not.toHaveAttribute('selected');

    setValue('b');
    flush();

    expect(screen.queryByTestId('indicator')).toBe(null);

    setValue('a');
    flush();

    expect(screen.getByTestId('indicator')).toHaveAttribute('data-selected');
  });

  it('preserves the kept-mounted element across selection changes', async () => {
    const [value, setValue] = signal('b');
    render(() => <TestComponent value={value()} keepMounted />);
    const indicator = screen.getByTestId('indicator');

    expect(indicator).not.toHaveAttribute('data-selected');
    // Styles hide it instead, so they can animate it.
    expect(indicator).not.toHaveAttribute('hidden');

    setValue('a');
    flush();

    expect(screen.getByTestId('indicator')).toBe(indicator);
    expect(indicator).toHaveAttribute('data-selected');

    setValue('b');
    flush();

    expect(screen.getByTestId('indicator')).toBe(indicator);
    expect(indicator).not.toHaveAttribute('data-selected');
    await waitFor(() => {
      expect(indicator).not.toHaveAttribute('data-ending-style');
    });
    expect(indicator).not.toHaveAttribute('hidden');

    setValue('a');
    flush();

    expect(screen.getByTestId('indicator')).toBe(indicator);
    expect(indicator).toHaveAttribute('data-selected');
  });
});
