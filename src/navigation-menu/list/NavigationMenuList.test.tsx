// Port of packages/react/src/navigation-menu/list/NavigationMenuList.test.tsx
//
// Solid: rewritten against `test-utils`.
// `setProps` becomes a signal. Composite roots move focus in a microtask, so keyboard steps await
// one before checking focus.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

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
});
