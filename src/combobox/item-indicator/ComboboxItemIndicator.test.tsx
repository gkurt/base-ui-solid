// Port of packages/react/src/combobox/item-indicator/ComboboxItemIndicator.test.tsx
// Adapted: `setProps` becomes a props signal read through getters, and
// `BASE_UI_ANIMATIONS_DISABLED` is set in `beforeEach` (upstream's renderer does it).
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Combobox } from '..';
import { flushMicrotasks, setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Combobox.ItemIndicator />', () => {
  describeConformance((props) => <Combobox.ItemIndicator keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => (
        <Combobox.Root>
          <Combobox.Item>{node()}</Combobox.Item>
        </Combobox.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  function TestComponent(props: { value: string; keepMounted?: boolean }) {
    return (
      <Combobox.Root value={props.value} open>
        <Combobox.Input />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Item value="a">
                  a
                  <Combobox.ItemIndicator keepMounted={props.keepMounted} data-testid="indicator" />
                </Combobox.Item>
                <Combobox.Item value="b">b</Combobox.Item>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    );
  }

  function renderTestComponent(initial: { value: string; keepMounted?: boolean }) {
    const [props, setPropsSignal] = signal(initial);
    render(() => <TestComponent value={props().value} keepMounted={props().keepMounted} />);
    return {
      async setProps(next: Partial<typeof initial>) {
        setPropsSignal((prev) => ({ ...prev, ...next }));
        await flushMicrotasks();
      },
    };
  }

  it('hides the indicator when the item comparator returns undefined', async () => {
    render(() => (
      <Combobox.Root
        value="apple"
        // @ts-expect-error JavaScript comparators can return undefined for a non-match.
        isItemEqualToValue={(item, value) => (item === value ? true : undefined)}
      >
        <Combobox.List>
          <Combobox.Item value="apple">
            Apple
            <Combobox.ItemIndicator data-testid="selected" />
          </Combobox.Item>
          <Combobox.Item value="banana">
            Banana
            <Combobox.ItemIndicator data-testid="unselected" />
          </Combobox.Item>
        </Combobox.List>
      </Combobox.Root>
    ));

    expect(screen.getByTestId('selected')).toHaveAttribute('data-selected');
    expect(screen.getByRole('option', { name: 'Banana' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(screen.queryByTestId('unselected')).toBe(null);
  });

  it('updates a mounted indicator when its item becomes unselected', async () => {
    const user = setupUser();
    render(() => (
      <Combobox.Root defaultOpen defaultValue="apple">
        <Combobox.Input />
        <Combobox.Portal keepMounted>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Item value="apple">
                  apple
                  <Combobox.ItemIndicator keepMounted data-testid="apple-indicator" />
                </Combobox.Item>
                <Combobox.Item value="banana">banana</Combobox.Item>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    expect(screen.getByTestId('apple-indicator')).toHaveAttribute('data-selected');

    await user.click(screen.getByRole('option', { name: 'banana' }));

    expect(screen.getByTestId('apple-indicator')).not.toHaveAttribute('data-selected');
  });

  it('mounts only while selected when keepMounted is false', async () => {
    const { setProps } = renderTestComponent({ value: 'b' });

    expect(screen.queryByTestId('indicator')).toBe(null);

    await setProps({ value: 'a' });

    const indicator = screen.getByTestId('indicator');
    expect(indicator).toHaveAttribute('data-selected');
    expect(indicator).toHaveAttribute('aria-hidden', 'true');
    expect(indicator).not.toHaveAttribute('selected');

    await setProps({ value: 'b' });

    expect(screen.queryByTestId('indicator')).toBe(null);

    await setProps({ value: 'a' });

    expect(screen.getByTestId('indicator')).toHaveAttribute('data-selected');
  });

  it('preserves the kept-mounted element across selection changes', async () => {
    const { setProps } = renderTestComponent({ value: 'b', keepMounted: true });
    const indicator = screen.getByTestId('indicator');

    expect(indicator).not.toHaveAttribute('data-selected');
    // Styles hide it instead, so they can animate it.
    expect(indicator).not.toHaveAttribute('hidden');

    await setProps({ value: 'a' });

    expect(screen.getByTestId('indicator')).toBe(indicator);
    expect(indicator).toHaveAttribute('data-selected');

    await setProps({ value: 'b' });

    expect(screen.getByTestId('indicator')).toBe(indicator);
    expect(indicator).not.toHaveAttribute('data-selected');
    await waitFor(() => {
      expect(indicator).not.toHaveAttribute('data-ending-style');
    });
    expect(indicator).not.toHaveAttribute('hidden');

    await setProps({ value: 'a' });

    expect(screen.getByTestId('indicator')).toBe(indicator);
    expect(indicator).toHaveAttribute('data-selected');
  });
});
