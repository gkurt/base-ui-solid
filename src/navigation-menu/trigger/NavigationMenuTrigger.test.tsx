// Port of packages/react/src/navigation-menu/trigger/NavigationMenuTrigger.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class,
// render function) stay alongside `describeConformance`. State changes (`useState`) become
// signals; `act(fn)` becomes `fn(); flush()`.
// `toBeVisible()` checks become presence checks: the positioner stays transparent until Floating
// UI's `computePosition` settles.
// `skipIf(isJSDOM)` cases run here where they don't depend on real layout, with fake timers and
// `fireEvent` hover sequences instead of `user.pointer`:
// - 'keeps focus on the trigger when opened with %s'
// - 'releases the pointer-events lock on the list when the open trigger unmounts'
// - 'releases the pointer-events lock when the pointer sweeps across a trigger without the menu
//   opening'
// Dropped (`skipIf(isJSDOM)`, they measure real layout or CSS transitions):
// - 'handles focus and positioner height', 'handles positioner width correctly' (computed
//   `--positioner-*` sizes from rendered text)
// - 'repositions the positioner when switching triggers via hover' (real bounding rects)
// - 'does not let a previously hovered trigger reapply popup sizes after a later switch',
//   'does not let interrupted mutation resizing reapply popup sizes after a later switch' (wait
//   for the CSS size transitions to finish; the popup-size transitions are covered in
//   NavigationMenuRoot.nested.test.tsx with stubbed sizes)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, Show } from 'solid-js';
import { cleanup, fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { NavigationMenu } from '..';
import { DirectionProvider } from '../../direction-provider';
import { OPEN_DELAY } from '../utils/constants';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
  flush();
}

function useFakeTimers() {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(async () => {
    cleanup();
    await vi.runOnlyPendingTimersAsync();
    vi.useRealTimers();
  });
}

function hover(element: Element) {
  fireEvent.mouseEnter(element);
  fireEvent.mouseMove(element);
  vi.advanceTimersByTime(OPEN_DELAY);
  flush();
}

describe('<NavigationMenu.Trigger />', () => {
  describeConformance((props) => <NavigationMenu.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render(node) {
      return render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <NavigationMenu.Item>{node()}</NavigationMenu.Item>
          </NavigationMenu.List>
        </NavigationMenu.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderTrigger(props: NavigationMenu.Trigger.Props) {
      return render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <NavigationMenu.Item>
              <NavigationMenu.Trigger data-testid="trigger" {...props} />
            </NavigationMenu.Item>
          </NavigationMenu.List>
        </NavigationMenu.Root>
      ));
    }

    it('renders a button and forwards the ref', () => {
      const ref = vi.fn();
      renderTrigger({ ref });
      const trigger = screen.getByTestId('trigger');
      expect(trigger).toBeInstanceOf(window.HTMLButtonElement);
      expect(trigger).toHaveAttribute('type', 'button');
      expect(ref).toHaveBeenCalledWith(trigger);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderTrigger({
        class: (state) => (state.open ? 'is-open' : 'is-closed'),
        style: { color: 'red' },
      });
      const trigger = screen.getByTestId('trigger');
      expect(trigger).toHaveClass('is-closed');
      expect(trigger.style.color).toBe('red');
    });

    it('renders the `render` function with its props and state', () => {
      renderTrigger({
        nativeButton: false,
        render: (props, state) => (
          <span {...(props as any)} data-state-open={String(state.open)} />
        ),
      });
      const trigger = screen.getByTestId('trigger');
      expect(trigger.tagName).toBe('SPAN');
      expect(trigger).toHaveAttribute('role', 'button');
      expect(trigger).toHaveAttribute('data-state-open', 'false');
    });
  });

  it('applies the data-disabled style hook only when disabled', () => {
    function App() {
      const [disabled, setDisabled] = createSignal(true);
      return (
        <div>
          <NavigationMenu.Root>
            <NavigationMenu.List>
              <NavigationMenu.Item>
                <NavigationMenu.Trigger disabled={disabled()} data-testid="trigger">
                  Overview
                </NavigationMenu.Trigger>
              </NavigationMenu.Item>
            </NavigationMenu.List>
          </NavigationMenu.Root>
          <button type="button" onClick={() => setDisabled(false)}>
            enable
          </button>
        </div>
      );
    }

    render(() => <App />);
    const trigger = screen.getByTestId('trigger');
    expect(trigger).toHaveAttribute('data-disabled', '');

    fireEvent.click(screen.getByText('enable'));
    flush();
    expect(trigger).not.toHaveAttribute('data-disabled');
  });

  it('opens a vertical menu with the mirrored arrow key in RTL mode', async () => {
    render(() => (
      <DirectionProvider direction="rtl">
        <NavigationMenu.Root orientation="vertical">
          <NavigationMenu.List>
            <NavigationMenu.Item>
              <NavigationMenu.Trigger>Overview</NavigationMenu.Trigger>
              <NavigationMenu.Content>
                <NavigationMenu.Link href="#">Quick Start</NavigationMenu.Link>
              </NavigationMenu.Content>
            </NavigationMenu.Item>
          </NavigationMenu.List>
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner>
              <NavigationMenu.Popup>
                <NavigationMenu.Viewport />
              </NavigationMenu.Popup>
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      </DirectionProvider>
    ));

    const trigger = screen.getByRole('button', { name: 'Overview' });
    trigger.focus();

    await userEvent.keyboard('{ArrowLeft}');
    flush();

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Quick Start' })).toBeInTheDocument();
    });
  });

  it.each([
    ['ArrowDown', '{ArrowDown}'],
    ['Enter', '{Enter}'],
    ['Space', ' '],
  ])('keeps focus on the trigger when opened with %s', async (_keyName, key) => {
    render(() => (
      <NavigationMenu.Root>
        <NavigationMenu.List>
          <NavigationMenu.Item>
            <NavigationMenu.Trigger>Overview</NavigationMenu.Trigger>
            <NavigationMenu.Content>
              <NavigationMenu.Link href="#quick-start">Quick Start</NavigationMenu.Link>
            </NavigationMenu.Content>
          </NavigationMenu.Item>
        </NavigationMenu.List>
        <NavigationMenu.Portal>
          <NavigationMenu.Positioner>
            <NavigationMenu.Popup>
              <NavigationMenu.Viewport />
            </NavigationMenu.Popup>
          </NavigationMenu.Positioner>
        </NavigationMenu.Portal>
      </NavigationMenu.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Overview' });
    trigger.focus();

    await userEvent.keyboard(key);
    flush();

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Quick Start' })).toBeInTheDocument();
    });
    await new Promise(requestAnimationFrame);
    flush();

    expect(trigger).toHaveFocus();
  });

  describe('pointer-events lock', () => {
    useFakeTimers();

    it('releases the pointer-events lock on the list when the open trigger unmounts', async () => {
      const [value, setValue] = createSignal<string | null>(null);
      const [aIsActive, setAIsActive] = createSignal(false);

      render(() => (
        <NavigationMenu.Root value={value()} onValueChange={(next) => setValue(next)}>
          <NavigationMenu.List data-testid="list">
            <Show
              when={aIsActive()}
              fallback={
                <NavigationMenu.Item value="a">
                  <NavigationMenu.Trigger>A</NavigationMenu.Trigger>
                  <NavigationMenu.Content>
                    <NavigationMenu.Link href="#a">A link</NavigationMenu.Link>
                  </NavigationMenu.Content>
                </NavigationMenu.Item>
              }
            >
              <NavigationMenu.Item value="a">
                <a href="#a">A active</a>
              </NavigationMenu.Item>
            </Show>
            <NavigationMenu.Item value="b">
              <NavigationMenu.Trigger>B</NavigationMenu.Trigger>
              <NavigationMenu.Content>
                <NavigationMenu.Link href="#b">B link</NavigationMenu.Link>
              </NavigationMenu.Content>
            </NavigationMenu.Item>
          </NavigationMenu.List>
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner>
              <NavigationMenu.Popup>
                <NavigationMenu.Viewport />
              </NavigationMenu.Popup>
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));

      const list = screen.getByTestId('list');
      const triggerA = screen.getByRole('button', { name: 'A' });

      // Opening A's flyout by hovering the trigger locks the list with `pointer-events: none`
      // (safe polygon), while the pointer stays on the trigger rather than the popup.
      hover(triggerA);
      await flushMicrotasks();
      expect(screen.getByRole('link', { name: 'A link' })).toBeInTheDocument();

      // Re-entering the trigger once the popup exists applies the lock.
      fireEvent.mouseEnter(triggerA);
      flush();
      expect(list.style.pointerEvents).toBe('none');

      // Drop A's trigger and close the menu in one update, while the pointer is still on the
      // trigger, so none of the trigger-scoped release paths run before the trigger unmounts.
      setValue(null);
      setAIsActive(true);
      flush();
      await flushMicrotasks();

      expect(list.style.pointerEvents).toBe('');
    });

    it('releases the pointer-events lock when the pointer sweeps across a trigger without the menu opening', async () => {
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List data-testid="list">
            <NavigationMenu.Item value="a">
              <NavigationMenu.Trigger>A</NavigationMenu.Trigger>
              <NavigationMenu.Content>
                <NavigationMenu.Link href="#a">A link</NavigationMenu.Link>
              </NavigationMenu.Content>
            </NavigationMenu.Item>
            <NavigationMenu.Item value="b">
              <NavigationMenu.Trigger>B</NavigationMenu.Trigger>
              <NavigationMenu.Content>
                <NavigationMenu.Link href="#b">B link</NavigationMenu.Link>
              </NavigationMenu.Content>
            </NavigationMenu.Item>
          </NavigationMenu.List>
          <NavigationMenu.Portal keepMounted>
            <NavigationMenu.Positioner>
              <NavigationMenu.Popup>
                <NavigationMenu.Viewport />
              </NavigationMenu.Popup>
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));

      const list = screen.getByTestId('list');
      const triggerA = screen.getByRole('button', { name: 'A' });

      // Sweep across the trigger and leave before the rest delay elapses, so the menu
      // never opens. `mouseenter` applies the safe-polygon pointer-events lock on the
      // list eagerly (the Portal is `keepMounted`, so the floating element exists while
      // closed); without an open -> close cycle nothing releases it.
      fireEvent.mouseEnter(triggerA);
      fireEvent.mouseMove(triggerA);
      flush();
      expect(list.style.pointerEvents).toBe('none');
      fireEvent.mouseLeave(triggerA);
      flush();
      vi.advanceTimersByTime(OPEN_DELAY);
      flush();
      await flushMicrotasks();

      expect(list.style.pointerEvents).toBe('');
      expect(screen.queryByRole('link', { name: 'A link' })).toBe(null);
    });
  });
});
