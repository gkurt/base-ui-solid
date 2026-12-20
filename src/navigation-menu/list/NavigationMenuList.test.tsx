// Port of packages/react/src/navigation-menu/list/NavigationMenuList.test.tsx
//
// Solid: rewritten against `test-utils`.
// `setProps` becomes a signal. Composite roots move focus in a microtask, so keyboard steps await
// one before checking focus.
//
// Solid-only: 'active trigger switch' checks that the List's `useDismiss` and
// `useHoverPopupInteraction` follow the active trigger's store without being re-created (upstream
// re-runs the hooks with the new store, keeping their refs). Upstream has no such case.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { OPEN_DELAY } from '../utils/constants';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

describe('<NavigationMenu.List />', () => {
  describeConformance((props) => <NavigationMenu.List {...props} />, () => ({
    refInstanceof: window.HTMLUListElement,
    render(node) {
      return render(() => <NavigationMenu.Root>{node()}</NavigationMenu.Root>);
    },
  }));

  it('throws a descriptive error when rendered outside <NavigationMenu.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => render(() => <NavigationMenu.List />)).toThrow(
        'NavigationMenuRootContext is missing. Navigation Menu parts must be placed within <NavigationMenu.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('stops vertical navigation keys from escaping the list', () => {
    const handleKeyDown = vi.fn();
    render(() => (
      <div onKeyDown={handleKeyDown}>
        <NavigationMenu.Root orientation="vertical">
          <NavigationMenu.List data-testid="list">
            <NavigationMenu.Item>
              <NavigationMenu.Trigger>Item</NavigationMenu.Trigger>
            </NavigationMenu.Item>
          </NavigationMenu.List>
        </NavigationMenu.Root>
      </div>
    ));

    const trigger = screen.getByRole('button', { name: 'Item' });
    trigger.focus();

    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(handleKeyDown.mock.calls.length).toBe(0);

    fireEvent.keyDown(trigger, { key: 'PageDown' });
    expect(handleKeyDown.mock.calls.length).toBe(1);
  });

  describe('item removal', () => {
    function App(props: { showFirst: boolean }) {
      return (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <Show when={props.showFirst}>
              <NavigationMenu.Item>
                <NavigationMenu.Trigger data-testid="first">One</NavigationMenu.Trigger>
              </NavigationMenu.Item>
            </Show>
            <NavigationMenu.Item>
              <NavigationMenu.Trigger data-testid="middle">Two</NavigationMenu.Trigger>
            </NavigationMenu.Item>
            <NavigationMenu.Item>
              <NavigationMenu.Trigger data-testid="last">Three</NavigationMenu.Trigger>
            </NavigationMenu.Item>
          </NavigationMenu.List>
        </NavigationMenu.Root>
      );
    }

    it('navigates from the focused trigger after an earlier item is removed', async () => {
      const [showFirst, setShowFirst] = createSignal(true);
      render(() => <App showFirst={showFirst()} />);

      const first = screen.getByTestId('first');
      first.focus();
      flush();

      fireEvent.keyDown(first, { key: 'ArrowRight' });
      await flushMicrotasks();

      const middle = screen.getByTestId('middle');
      fireEvent.keyDown(middle, { key: 'ArrowRight' });
      await flushMicrotasks();

      const last = screen.getByTestId('last');
      expect(last).toHaveFocus();

      setShowFirst(false);
      flush();
      await flushMicrotasks();

      fireEvent.keyDown(last, { key: 'ArrowLeft' });
      await flushMicrotasks();

      expect(middle).toHaveFocus();
    });
  });

  describe('active trigger switch', () => {
    function App(props: {
      value?: string | null;
      onValueChange: (value: string | null) => void;
      closeDelay?: number;
    }) {
      return (
        <NavigationMenu.Root
          value={props.value}
          onValueChange={props.onValueChange}
          closeDelay={props.closeDelay}
        >
          <NavigationMenu.List>
            <NavigationMenu.Item value="item-1">
              <NavigationMenu.Trigger data-testid="trigger-1">Item 1</NavigationMenu.Trigger>
              <NavigationMenu.Content data-testid="popup-1">Content 1</NavigationMenu.Content>
            </NavigationMenu.Item>
            <NavigationMenu.Item value="item-2">
              <NavigationMenu.Trigger data-testid="trigger-2">Item 2</NavigationMenu.Trigger>
              <NavigationMenu.Content data-testid="popup-2">Content 2</NavigationMenu.Content>
            </NavigationMenu.Item>
          </NavigationMenu.List>
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner data-testid="positioner">
              <NavigationMenu.Popup>
                <NavigationMenu.Viewport />
              </NavigationMenu.Popup>
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      );
    }

    it('dismisses on an outside click whose press began before the active trigger switched', async () => {
      const [value, setValue] = createSignal<string | null>('item-1');
      const onValueChange = vi.fn((next: string | null) => setValue(next));
      render(() => <App value={value()} onValueChange={onValueChange} />);
      await flushMicrotasks();
      expect(screen.getByTestId('trigger-1')).toHaveAttribute('aria-expanded', 'true');

      // The press starts while item 1 is active, and the click lands after item 2 became active.
      fireEvent.pointerDown(document.body, { button: 0, pointerType: 'mouse' });
      fireEvent.mouseDown(document.body, { button: 0 });
      setValue('item-2');
      flush();
      await flushMicrotasks();
      expect(screen.getByTestId('trigger-2')).toHaveAttribute('aria-expanded', 'true');

      fireEvent.pointerUp(document.body, { button: 0, pointerType: 'mouse' });
      fireEvent.mouseUp(document.body, { button: 0 });
      fireEvent.click(document.body, { button: 0, detail: 1 });
      flush();
      await flushMicrotasks();

      expect(onValueChange).toHaveBeenLastCalledWith(null, expect.anything());
      expect(screen.getByTestId('trigger-2')).toHaveAttribute('aria-expanded', 'false');
    });

    it('closes on hover-out of the popup after the List moved to another trigger store', async () => {
      vi.useFakeTimers();
      try {
        const onValueChange = vi.fn();
        render(() => <App onValueChange={onValueChange} closeDelay={100} />);
        const trigger1 = screen.getByTestId('trigger-1');
        const trigger2 = screen.getByTestId('trigger-2');

        fireEvent.mouseEnter(trigger1);
        fireEvent.mouseMove(trigger1);
        vi.advanceTimersByTime(OPEN_DELAY);
        flush();
        await flushMicrotasks();
        expect(trigger1).toHaveAttribute('aria-expanded', 'true');

        // Item 1 closes by hover; Item 2 then opens by hover, so the List moves to its store.
        fireEvent.mouseLeave(trigger1, { relatedTarget: document.body });
        vi.advanceTimersByTime(100);
        flush();
        await flushMicrotasks();
        expect(trigger1).toHaveAttribute('aria-expanded', 'false');

        fireEvent.mouseEnter(trigger2);
        fireEvent.mouseMove(trigger2);
        vi.advanceTimersByTime(OPEN_DELAY);
        flush();
        await flushMicrotasks();
        expect(trigger2).toHaveAttribute('aria-expanded', 'true');

        const positioner = screen.getByTestId('positioner');
        fireEvent.mouseEnter(positioner, { relatedTarget: trigger2 });
        fireEvent.mouseLeave(positioner, { relatedTarget: document.body });
        vi.advanceTimersByTime(75);
        flush();
        expect(trigger2).toHaveAttribute('aria-expanded', 'true');

        vi.advanceTimersByTime(50);
        flush();
        await flushMicrotasks();
        expect(onValueChange).toHaveBeenLastCalledWith(null, expect.anything());
        expect(trigger2).toHaveAttribute('aria-expanded', 'false');
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
