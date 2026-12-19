// Port of packages/react/src/toggle-group/ToggleGroup.test.tsx
// Solid: rendered with `test-utils`; `setProps` becomes a signal. Dropped: the "nested in
// Toolbar.Group" transition case (Toolbar is ported separately). The `skipIf(isJSDOM)` groups run
// here with `fireEvent`: jsdom does not synthesize
// a click from Enter on a native button, so that click is dispatched by hand.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { DirectionProvider } from '../direction-provider';
import type { TextDirection } from '../direction-provider';
import { ToggleGroup } from '.';
import { Toggle } from '../toggle';
import type { Orientation } from '../internals/types';
import { describeConformance } from '../../test/describeConformance';

describe('<ToggleGroup />', () => {
  describeConformance((props) => <ToggleGroup {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render,
  }));

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a `group` and forwards the ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => <ToggleGroup aria-label="My Toggle Group" ref={(el) => (element = el)} />);

    const group = screen.queryByRole('group', { name: 'My Toggle Group' });
    expect(group).not.toBe(null);
    expect(element).toBe(group);
  });

  describe('uncontrolled', () => {
    it('pressed state', () => {
      render(() => (
        <ToggleGroup>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button1).toHaveAttribute('aria-pressed', 'false');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button1);

      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button1).toHaveAttribute('data-pressed');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button2);

      expect(button2).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('data-pressed');
      expect(button1).toHaveAttribute('aria-pressed', 'false');
    });

    it('prop: defaultValue', () => {
      render(() => (
        <ToggleGroup defaultValue={['two']}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button2).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('data-pressed');
      expect(button1).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button1);

      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button1).toHaveAttribute('data-pressed');
      expect(button2).toHaveAttribute('aria-pressed', 'false');
    });

    it('when Toggles omit value', () => {
      render(() => (
        <ToggleGroup>
          <Toggle />
          <Toggle value="" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button2).toHaveAttribute('aria-pressed', 'false');
      expect(button1).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button1);
      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button2);
      expect(button1).toHaveAttribute('aria-pressed', 'false');
      expect(button2).toHaveAttribute('aria-pressed', 'true');
    });

    it('should warn if Toggle value is not set and ToggleGroup value is defined', () => {
      vi.spyOn(console, 'error')
        .mockName('console.error')
        .mockImplementation(() => {});

      render(() => (
        <ToggleGroup defaultValue={['one']}>
          <Toggle />
          <Toggle />
        </ToggleGroup>
      ));

      expect(console.error).toHaveBeenCalledExactlyOnceWith(
        'Base UI: A `<Toggle>` component rendered in a `<ToggleGroup>` has no explicit `value` prop. This will cause issues between the Toggle Group and Toggle values. Provide the `<Toggle>` with a `value` prop matching the `<ToggleGroup>` values prop type.',
      );
    });
  });

  describe('controlled', () => {
    it('pressed state', () => {
      const [value, setValue] = createSignal(['two']);
      render(() => (
        <ToggleGroup value={value()}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button1).toHaveAttribute('aria-pressed', 'false');
      expect(button2).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('data-pressed');

      setValue(['one']);
      flush();

      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button1).toHaveAttribute('data-pressed');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      setValue(['two']);
      flush();

      expect(button2).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('data-pressed');
      expect(button1).toHaveAttribute('aria-pressed', 'false');
    });

    it('prop: value', () => {
      const onValueChange = vi.fn();
      const [value, setValue] = createSignal(['two']);
      render(() => (
        <ToggleGroup value={value()} onValueChange={onValueChange}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button2).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('data-pressed');
      expect(button1).toHaveAttribute('aria-pressed', 'false');

      // A click only requests the change.
      fireEvent.click(button1);
      expect(onValueChange.mock.calls[0][0]).toEqual(['one']);
      expect(button1).toHaveAttribute('aria-pressed', 'false');

      setValue(['one']);
      flush();

      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button1).toHaveAttribute('data-pressed');
      expect(button2).toHaveAttribute('aria-pressed', 'false');
    });
  });

  describe('prop: disabled', () => {
    it('can disable the whole group', () => {
      render(() => (
        <ToggleGroup disabled>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button1).toHaveAttribute('aria-disabled', 'true');
      expect(button1).toHaveAttribute('data-disabled');
      expect(button2).toHaveAttribute('aria-disabled', 'true');
      expect(button2).toHaveAttribute('data-disabled');
      expect(screen.getByRole('group')).toHaveAttribute('data-disabled');
    });

    it('can disable individual items', () => {
      render(() => (
        <ToggleGroup>
          <Toggle value="one" />
          <Toggle value="two" disabled />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button1).toHaveAttribute('aria-disabled', 'false');
      expect(button1).not.toHaveAttribute('data-disabled');
      expect(button2).toHaveAttribute('aria-disabled', 'true');
      expect(button2).toHaveAttribute('data-disabled');
    });
  });

  describe('prop: orientation', () => {
    it('vertical', () => {
      render(() => (
        <ToggleGroup orientation="vertical">
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const group = screen.queryByRole('group');
      expect(group).toHaveAttribute('data-orientation', 'vertical');
    });

    it('does not render aria-orientation on role="group"', () => {
      render(() => (
        <ToggleGroup orientation="horizontal">
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const group = screen.queryByRole('group');
      expect(group).not.toHaveAttribute('aria-orientation');
    });
  });

  describe('prop: multiple', () => {
    it('sets data-multiple only when true', () => {
      const [multiple, setMultiple] = createSignal<boolean | undefined>(undefined);
      render(() => (
        <ToggleGroup multiple={multiple()}>
          <Toggle value="one" />
        </ToggleGroup>
      ));

      const group = screen.getByRole('group');
      expect(group).not.toHaveAttribute('data-multiple');

      setMultiple(true);
      flush();
      expect(group).toHaveAttribute('data-multiple');

      setMultiple(false);
      flush();
      expect(group).not.toHaveAttribute('data-multiple');
    });

    it('multiple items can be pressed when true', () => {
      render(() => (
        <ToggleGroup multiple defaultValue={['one']}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button2);

      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'true');
    });

    it('only one item can be pressed when false', () => {
      render(() => (
        <ToggleGroup defaultValue={['one']}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button2);

      expect(button1).toHaveAttribute('aria-pressed', 'false');
      expect(button2).toHaveAttribute('aria-pressed', 'true');
    });

    it('when Toggles omit value', () => {
      render(() => (
        <ToggleGroup multiple>
          <Toggle value="" />
          <Toggle />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(button2).toHaveAttribute('aria-pressed', 'false');
      expect(button1).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button1);
      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(button2);
      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(button1);
      expect(button1).toHaveAttribute('aria-pressed', 'false');
      expect(button2).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('prop: multiple transitions', () => {
    it('preserves selection and roving focus when standalone', async () => {
      const [multiple, setMultiple] = createSignal(false);
      render(() => (
        <ToggleGroup data-testid="toggle-group" defaultValue={['one']} multiple={multiple()}>
          <Toggle value="one">One</Toggle>
          <Toggle value="two">Two</Toggle>
        </ToggleGroup>
      ));
      const group = screen.getByTestId('toggle-group');
      const [button1, button2] = screen.getAllByRole('button');

      expect(group).not.toHaveAttribute('data-multiple');
      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      button1.focus();
      fireEvent.keyDown(button1, { key: 'ArrowRight' });
      await Promise.resolve();
      expect(button2).toHaveFocus();

      fireEvent.click(button2);
      expect(button1).toHaveAttribute('aria-pressed', 'false');
      expect(button2).toHaveAttribute('aria-pressed', 'true');

      setMultiple(true);
      flush();
      expect(group).toHaveAttribute('data-multiple');

      fireEvent.click(button1);
      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(button2);
      expect(button1).toHaveAttribute('aria-pressed', 'true');
      expect(button2).toHaveAttribute('aria-pressed', 'false');

      setMultiple(false);
      flush();
      expect(group).not.toHaveAttribute('data-multiple');

      fireEvent.click(button2);
      expect(button1).toHaveAttribute('aria-pressed', 'false');
      expect(button2).toHaveAttribute('aria-pressed', 'true');

      button2.focus();
      fireEvent.keyDown(button2, { key: 'ArrowLeft' });
      await Promise.resolve();
      expect(button1).toHaveFocus();
    });
  });

  describe('keyboard interactions', () => {
    const arrowKeyCases: Array<{
      direction: TextDirection;
      orientation: Orientation;
      nextKey: string;
      prevKey: string;
      ignoredNextKey: string;
      ignoredPrevKey: string;
    }> = [
      {
        direction: 'ltr',
        orientation: 'horizontal',
        nextKey: 'ArrowRight',
        prevKey: 'ArrowLeft',
        ignoredNextKey: 'ArrowDown',
        ignoredPrevKey: 'ArrowUp',
      },
      {
        direction: 'ltr',
        orientation: 'vertical',
        nextKey: 'ArrowDown',
        prevKey: 'ArrowUp',
        ignoredNextKey: 'ArrowRight',
        ignoredPrevKey: 'ArrowLeft',
      },
      {
        direction: 'rtl',
        orientation: 'horizontal',
        nextKey: 'ArrowLeft',
        prevKey: 'ArrowRight',
        ignoredNextKey: 'ArrowDown',
        ignoredPrevKey: 'ArrowUp',
      },
      {
        direction: 'rtl',
        orientation: 'vertical',
        nextKey: 'ArrowDown',
        prevKey: 'ArrowUp',
        ignoredNextKey: 'ArrowLeft',
        ignoredPrevKey: 'ArrowRight',
      },
    ];

    // The composite root moves focus in a microtask after a key press.
    async function press(key: string) {
      fireEvent.keyDown(document.activeElement!, { key });
      await Promise.resolve();
      flush();
    }

    it.each(arrowKeyCases)(
      '$direction, orientation: $orientation moves focus with arrow keys',
      async ({ direction, orientation, nextKey, prevKey, ignoredNextKey, ignoredPrevKey }) => {
        render(() => (
          <DirectionProvider direction={direction}>
            <ToggleGroup orientation={orientation}>
              <Toggle value="one" />
              <Toggle value="two" />
              <Toggle value="three" />
            </ToggleGroup>
          </DirectionProvider>
        ));

        const [button1, button2, button3] = screen.getAllByRole('button');

        expect(button1).toHaveAttribute('tabindex', '0');
        expect(button2).toHaveAttribute('tabindex', '-1');
        button1.focus();
        flush();

        expect(button1).toHaveAttribute('tabindex', '0');
        expect(button1).toHaveFocus();

        await press(nextKey);

        expect(button2).toHaveAttribute('tabindex', '0');
        expect(button2).toHaveFocus();

        await press(nextKey);

        expect(button3).toHaveAttribute('tabindex', '0');
        expect(button3).toHaveFocus();

        // loop to the beginning
        await press(nextKey);

        expect(button1).toHaveAttribute('tabindex', '0');
        expect(button1).toHaveFocus();

        await press(prevKey);

        expect(button3).toHaveAttribute('tabindex', '0');
        expect(button3).toHaveFocus();

        await press(prevKey);

        expect(button2).toHaveAttribute('tabindex', '0');
        expect(button2).toHaveFocus();

        // keys from the other axis should not move focus
        await press(ignoredNextKey);

        expect(button2).toHaveAttribute('tabindex', '0');
        expect(button2).toHaveFocus();

        await press(ignoredPrevKey);

        expect(button2).toHaveAttribute('tabindex', '0');
        expect(button2).toHaveFocus();
      },
    );

    it('does not loop when loopFocus is false', async () => {
      render(() => (
        <ToggleGroup loopFocus={false}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');
      button1.focus();
      flush();
      await press('ArrowRight');
      expect(button2).toHaveFocus();
      await press('ArrowRight');
      expect(button2).toHaveFocus();
    });

    it('Home key moves focus to the first item', async () => {
      render(() => (
        <ToggleGroup>
          <Toggle value="one" />
          <Toggle value="two" />
          <Toggle value="three" />
        </ToggleGroup>
      ));

      const [button1, button2, button3] = screen.getAllByRole('button');

      button1.focus();
      flush();
      expect(button1).toHaveFocus();

      await press('ArrowRight');
      await press('ArrowRight');
      expect(button3).toHaveFocus();

      await press('Home');
      expect(button1).toHaveAttribute('tabindex', '0');
      expect(button1).toHaveFocus();

      await press('ArrowRight');
      expect(button2).toHaveFocus();

      await press('Home');
      expect(button1).toHaveAttribute('tabindex', '0');
      expect(button1).toHaveFocus();
    });

    it('End key moves focus to the last item', async () => {
      render(() => (
        <ToggleGroup>
          <Toggle value="one" />
          <Toggle value="two" />
          <Toggle value="three" />
        </ToggleGroup>
      ));

      const [button1, button2, button3] = screen.getAllByRole('button');

      button1.focus();
      flush();
      expect(button1).toHaveFocus();

      await press('End');
      expect(button3).toHaveAttribute('tabindex', '0');
      expect(button3).toHaveFocus();

      await press('ArrowLeft');
      expect(button2).toHaveFocus();

      await press('End');
      expect(button3).toHaveAttribute('tabindex', '0');
      expect(button3).toHaveFocus();
    });

    it('key: Space toggles the pressed state', () => {
      render(() => (
        <ToggleGroup>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1] = screen.getAllByRole('button');

      expect(button1).toHaveAttribute('aria-pressed', 'false');

      button1.focus();
      flush();

      // Composite items activate on Space keydown.
      fireEvent.keyDown(button1, { key: ' ' });
      fireEvent.keyUp(button1, { key: ' ' });

      expect(button1).toHaveAttribute('aria-pressed', 'true');

      fireEvent.keyDown(button1, { key: ' ' });
      fireEvent.keyUp(button1, { key: ' ' });

      expect(button1).toHaveAttribute('aria-pressed', 'false');
    });

    it('key: Enter toggles the pressed state', () => {
      render(() => (
        <ToggleGroup>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1] = screen.getAllByRole('button');
      button1.focus();
      flush();

      // A native button clicks itself on Enter (dispatched by hand in jsdom).
      fireEvent.keyDown(button1, { key: 'Enter' });
      fireEvent.click(button1);
      expect(button1).toHaveAttribute('aria-pressed', 'true');

      fireEvent.keyDown(button1, { key: 'Enter' });
      fireEvent.click(button1);
      expect(button1).toHaveAttribute('aria-pressed', 'false');
    });
  });

  describe('prop: onValueChange', () => {
    it('fires when an Item is clicked', () => {
      const onValueChange = vi.fn();

      render(() => (
        <ToggleGroup onValueChange={onValueChange}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(onValueChange.mock.calls.length).toBe(0);

      fireEvent.click(button1);

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.calls[0][0]).toEqual(['one']);

      fireEvent.click(button2);

      expect(onValueChange.mock.calls.length).toBe(2);
      expect(onValueChange.mock.calls[1][0]).toEqual(['two']);
    });

    it('does not change the value when the event is canceled', () => {
      const onValueChange = vi.fn((_value, eventDetails) => {
        eventDetails.cancel();
      });

      render(() => (
        <ToggleGroup onValueChange={onValueChange}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1] = screen.getAllByRole('button');

      fireEvent.click(button1);

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(button1).toHaveAttribute('aria-pressed', 'false');
    });

    it('fires when Space is pressed', () => {
      const onValueChange = vi.fn();

      render(() => (
        <ToggleGroup onValueChange={onValueChange}>
          <Toggle value="one" />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1, button2] = screen.getAllByRole('button');

      expect(onValueChange.mock.calls.length).toBe(0);

      button1.focus();
      flush();
      fireEvent.keyDown(button1, { key: ' ' });

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.calls[0][0]).toEqual(['one']);

      button2.focus();
      flush();
      fireEvent.keyDown(button2, { key: ' ' });

      expect(onValueChange.mock.calls.length).toBe(2);
      expect(onValueChange.mock.calls[1][0]).toEqual(['two']);
    });
  });
});
