// Port of packages/react/src/combobox/chip/ComboboxChip.test.tsx
// Adapted: `setProps` becomes a signal read in JSX, React state becomes signals, `key`ed `.map`
// lists become `<For>`, `act(fn)` becomes the `act`/`focus` helpers, and `Combobox.Input`
// rendered inside a `Combobox.Value` function child moves after it (Solid re-creates a function
// child's output when the value changes; React reconciles the input).
import { describe, expect, it, vi } from 'vitest';
import { For, Show } from 'solid-js';
import { render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { DirectionProvider } from '../../direction-provider';
import { Combobox } from '..';
import { act, flushMicrotasks, focus, setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Combobox.Chip />', () => {
  describeConformance((props) => <Combobox.Chip {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Combobox.Root multiple>
          <Combobox.Chips>{node()}</Combobox.Chips>
        </Combobox.Root>
      ));
    },
  }));

  it('has data-readonly only while the combobox is readOnly', async () => {
    const [readOnly, setReadOnly] = signal(true);
    render(() => (
      <Combobox.Root multiple readOnly={readOnly()}>
        <Combobox.Chips>
          <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
        </Combobox.Chips>
      </Combobox.Root>
    ));

    const chip = screen.getByTestId('chip');
    expect(chip).toHaveAttribute('data-readonly', '');

    setReadOnly(false);
    await flushMicrotasks();
    expect(chip).not.toHaveAttribute('data-readonly');
  });

  describe('prop: disabled', () => {
    it('should render aria-disabled attribute when disabled', async () => {
      render(() => (
        <Combobox.Root multiple disabled>
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chip = screen.getByTestId('chip');
      expect(chip).toHaveAttribute('aria-disabled', 'true');
    });

    it('should prevent keyboard navigation when disabled', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple disabled defaultValue={['apple', 'banana']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chipApple = screen.getByTestId('chip-apple');

      // Focus the chip manually (simulating navigation)
      await focus(chipApple);

      // Try to navigate with arrow keys
      await user.keyboard('{ArrowRight}');

      // The focus should remain on the same chip when disabled
      expect(chipApple).toHaveFocus();
    });

    it('should prevent deletion when disabled', async () => {
      const handleValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Combobox.Root
          multiple
          disabled
          defaultValue={['apple', 'banana']}
          onValueChange={handleValueChange}
        >
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chipApple = screen.getByTestId('chip-apple');

      // Focus the chip manually
      await focus(chipApple);

      // Try to delete with backspace
      await user.keyboard('{Backspace}');

      expect(handleValueChange.mock.calls.length).toBe(0);
      expect(screen.getByTestId('chip-apple')).not.toBe(null);
    });

    it('should prevent mouse interactions when disabled', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple disabled>
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chip = screen.getByTestId('chip');
      const input = screen.getByTestId('input');

      // Chip should not focus input on mouse down when disabled
      await user.click(chip);
      expect(input).not.toHaveFocus();
    });

    it('should prevent focus when disabled', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple disabled>
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chip = screen.getByTestId('chip');
      await user.click(chip);

      expect(chip).not.toHaveFocus();
    });
  });

  describe('prop: readOnly', () => {
    it('does not set aria-readonly on the chip when readOnly', async () => {
      render(() => (
        <Combobox.Root multiple readOnly>
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      expect(screen.getByTestId('chip')).not.toHaveAttribute('aria-readonly');
      expect(screen.getByTestId('input')).toHaveAttribute('aria-readonly', 'true');
    });

    it('should prevent deletion when readOnly', async () => {
      const handleValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Combobox.Root
          multiple
          readOnly
          defaultValue={['apple', 'banana']}
          onValueChange={handleValueChange}
        >
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chipApple = screen.getByTestId('chip-apple');

      // Focus the chip manually
      await focus(chipApple);

      // Try to delete with backspace
      await user.keyboard('{Backspace}');

      expect(handleValueChange.mock.calls.length).toBe(0);
      expect(screen.getByTestId('chip-apple')).not.toBe(null);
    });

    it('should prevent navigation when readOnly and also prevent deletion', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple readOnly defaultValue={['apple', 'banana']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chipApple = screen.getByTestId('chip-apple');

      // Focus the first chip
      await focus(chipApple);

      // Navigation should be blocked
      await user.keyboard('{ArrowRight}');
      expect(chipApple).toHaveFocus();

      // Deletion should be blocked
      await user.keyboard('{Delete}');
      expect(screen.getByTestId('chip-banana')).not.toBe(null);
    });

    it('moves focus to the input when a chip is pressed while readOnly', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple readOnly defaultValue={['apple']}>
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
            <Combobox.Input data-testid="input" />
          </Combobox.Chips>
        </Combobox.Root>
      ));

      await user.click(screen.getByTestId('chip'));

      expect(screen.getByTestId('input')).toHaveFocus();
    });
  });

  describe('interaction behavior', () => {
    it('does not dismiss the popup when clicking a chip (outsidePress is blocked)', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple defaultOpen defaultValue={['apple', 'banana']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item value="a">a</Combobox.Item>
                  <Combobox.Item value="b">b</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      expect(screen.getByRole('listbox')).not.toBe(null);

      await user.click(screen.getByTestId('chip-apple'));

      expect(screen.getByRole('listbox')).not.toBe(null);
    });

    it('closes the popup when a chip receives focus', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple defaultOpen defaultValue={['apple', 'banana']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item value="a">a</Combobox.Item>
                  <Combobox.Item value="b">b</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const input = screen.getByTestId('input');
      expect(screen.getByRole('listbox')).not.toBe(null);

      await user.click(input);
      const chipApple = screen.getByTestId('chip-apple');
      await focus(chipApple);

      await waitFor(() => expect(screen.queryByRole('listbox')).toBe(null));
    });

    it('should handle keyboard navigation when enabled', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple defaultValue={['apple', 'banana', 'cherry']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
            <Combobox.Chip data-testid="chip-cherry">cherry</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chipApple = screen.getByTestId('chip-apple');
      const chipBanana = screen.getByTestId('chip-banana');
      const chipCherry = screen.getByTestId('chip-cherry');
      const input = screen.getByTestId('input');

      // Focus the first chip
      await focus(chipApple);

      // Navigate right
      await user.keyboard('{ArrowRight}');
      expect(chipBanana).toHaveFocus();

      // Navigate right again
      await user.keyboard('{ArrowRight}');
      expect(chipCherry).toHaveFocus();

      // Navigate right at the end should focus input
      await user.keyboard('{ArrowRight}');
      expect(input).toHaveFocus();

      // Navigate left from first chip should also focus input
      await focus(chipApple);
      await user.keyboard('{ArrowLeft}');
      expect(input).toHaveFocus();
    });

    it('returns focus to the input for activation, vertical navigation, and text entry', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple defaultValue={['apple']}>
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
          </Combobox.Chips>
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item value="banana">banana</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      const chip = screen.getByTestId('chip');
      const input = screen.getByTestId('input');

      await focus(chip);
      await user.keyboard('{Enter}');
      expect(input).toHaveFocus();

      await focus(chip);
      await user.keyboard(' ');
      expect(input).toHaveFocus();

      await focus(chip);
      await user.keyboard('{ArrowDown}');
      expect(input).toHaveFocus();
      expect(screen.getByRole('listbox')).not.toBe(null);

      await user.keyboard('{Escape}');
      await focus(chip);
      await user.keyboard('{ArrowUp}');
      expect(input).toHaveFocus();
      expect(screen.getByRole('listbox')).not.toBe(null);

      await user.keyboard('{Escape}');
      await focus(chip);
      await user.keyboard('a');
      expect(input).toHaveFocus();
    });

    it.each(['ArrowDown', 'ArrowUp'])(
      'focuses a conditional input when reopening from a chip with %s',
      async (key) => {
        function Test() {
          const [open, setOpen] = signal(true);

          return (
            <Combobox.Root
              multiple
              defaultValue={['apple']}
              open={open()}
              onOpenChange={(next) => setOpen(next)}
            >
              <Combobox.Chips>
                <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
                <Show when={open()}>
                  <Combobox.Input />
                </Show>
              </Combobox.Chips>
              <Combobox.Portal>
                <Combobox.Positioner>
                  <Combobox.Popup>
                    <Combobox.List>
                      <Combobox.Item value="banana">banana</Combobox.Item>
                    </Combobox.List>
                  </Combobox.Popup>
                </Combobox.Positioner>
              </Combobox.Portal>
            </Combobox.Root>
          );
        }

        const user = setupUser();
        render(() => <Test />);
        const chip = screen.getByTestId('chip');

        await user.click(screen.getByRole('combobox'));
        await user.keyboard('{ArrowLeft}');

        await waitFor(() => expect(screen.queryByRole('combobox')).toBe(null));
        expect(chip).toHaveFocus();

        await user.keyboard(`{${key}}`);

        expect(screen.getByRole('combobox')).toHaveFocus();
      },
    );

    it('leaves focus on a chip for modified printable keys', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple defaultValue={['apple']}>
          <Combobox.Input />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chip = screen.getByTestId('chip');

      await focus(chip);
      await user.keyboard('{Control>}a{/Control}');
      expect(chip).toHaveFocus();

      await user.keyboard('{Meta>}a{/Meta}');
      expect(chip).toHaveFocus();

      await user.keyboard('{Alt>}a{/Alt}');
      expect(chip).toHaveFocus();
    });

    it('handles Delete as a chip removal key', async () => {
      const handleValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Combobox.Root
          multiple
          defaultValue={['apple', 'banana']}
          onValueChange={handleValueChange}
        >
          <Combobox.Input />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip>banana</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      await focus(screen.getByTestId('chip-apple'));
      await user.keyboard('{Delete}');

      expect(handleValueChange).toHaveBeenCalledWith(['banana'], expect.anything());
    });

    it('focuses the next chip after removing a chip rendered from the value', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple defaultValue={['apple', 'banana', 'cherry']}>
          <Combobox.Chips>
            <Combobox.Value>
              {(value: string[]) => (
                <For each={value}>
                  {(item) => <Combobox.Chip data-testid={`chip-${item}`}>{item}</Combobox.Chip>}
                </For>
              )}
            </Combobox.Value>
            <Combobox.Input />
          </Combobox.Chips>
        </Combobox.Root>
      ));

      await focus(screen.getByTestId('chip-banana'));
      await user.keyboard('{Delete}');

      expect(screen.getByTestId('chip-cherry')).toHaveFocus();
    });

    it('mirrors chip keyboard navigation in RTL mode', async () => {
      const user = setupUser();
      render(() => (
        <DirectionProvider direction="rtl">
          <Combobox.Root multiple defaultValue={['apple', 'banana']}>
            <Combobox.Chips>
              <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
              <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
              <Combobox.Input data-testid="input" />
            </Combobox.Chips>
          </Combobox.Root>
        </DirectionProvider>
      ));

      const chipApple = screen.getByTestId('chip-apple');
      const chipBanana = screen.getByTestId('chip-banana');
      const input = screen.getByTestId<HTMLInputElement>('input');

      await act(() => {
        input.focus();
        input.setSelectionRange(0, 0);
      });

      await user.keyboard('{ArrowRight}');
      expect(chipBanana).toHaveFocus();

      await user.keyboard('{ArrowRight}');
      expect(chipApple).toHaveFocus();

      await user.keyboard('{ArrowRight}');
      expect(input).toHaveFocus();

      await focus(chipApple);

      await user.keyboard('{ArrowLeft}');
      expect(chipBanana).toHaveFocus();

      await user.keyboard('{ArrowLeft}');
      expect(input).toHaveFocus();
    });

    it('should navigate through only rendered chips', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple defaultValue={['apple', 'banana', 'cherry']}>
          <Combobox.Chips>
            <Combobox.Value>
              {(value: string[]) => (
                <For each={value.slice(0, 2)}>
                  {(item) => <Combobox.Chip data-testid={`chip-${item}`}>{item}</Combobox.Chip>}
                </For>
              )}
            </Combobox.Value>
            <Combobox.Input data-testid="input" />
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chipBanana = screen.getByTestId('chip-banana');
      const input = screen.getByTestId<HTMLInputElement>('input');

      await act(() => {
        input.focus();
        input.setSelectionRange(0, 0);
      });

      await user.keyboard('{ArrowLeft}');
      expect(chipBanana).toHaveFocus();

      await user.keyboard('{ArrowRight}');
      expect(input).toHaveFocus();

      await focus(chipBanana);

      await user.keyboard('{ArrowRight}');
      expect(input).toHaveFocus();
    });

    it('should handle deletion when enabled', async () => {
      const handleValueChange = vi.fn();
      const user = setupUser();
      render(() => (
        <Combobox.Root
          multiple
          defaultValue={['apple', 'banana']}
          onValueChange={handleValueChange}
        >
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip-apple">apple</Combobox.Chip>
            <Combobox.Chip data-testid="chip-banana">banana</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chipApple = screen.getByTestId('chip-apple');

      // Focus the chip and delete it
      await focus(chipApple);
      await user.keyboard('{Backspace}');

      expect(handleValueChange.mock.calls.length).toBe(1);
      expect(handleValueChange.mock.calls[0][0]).toEqual(['banana']);
    });

    it('should focus input on mouse down when enabled', async () => {
      const user = setupUser();
      render(() => (
        <Combobox.Root multiple>
          <Combobox.Input data-testid="input" />
          <Combobox.Chips>
            <Combobox.Chip data-testid="chip">apple</Combobox.Chip>
          </Combobox.Chips>
        </Combobox.Root>
      ));

      const chip = screen.getByTestId('chip');
      const input = screen.getByTestId('input');

      await user.click(chip);
      expect(input).toHaveFocus();
    });
  });
});
