// Port of packages/react/src/navigation-menu/root/NavigationMenuRoot.test.tsx (the top-level
// cases; the 'nested popups' and 'nested menus' blocks are in NavigationMenuRoot.nested.test.tsx)
//
// Solid: rewritten against `test-utils`. `createRenderer({ clockOptions: { shouldAdvanceTime } })`
// becomes `vi.useFakeTimers({ shouldAdvanceTime: true })`, `clock.tick` becomes
// `vi.advanceTimersByTime` + `flush()`, `act(fn)` becomes `fn(); flush()`, and `setProps` /
// `rerender` become signals. `user-event` advances the fake clock. `React.createRef` becomes a
// `{ current }` object.
// The direct 'conformance' checks (element, ref, class, render function) stay alongside
// `describeConformance`.
// Dropped:
// - `skipIf(isJSDOM)` cases that need a real browser pointer (`user.hover` that moves through
//   real layout): 'blocks pointer events on sibling top-level triggers when opened through real
//   hover', 'restores hover open after a touch click closes outside', 'restores hover open after
//   touching a nested submenu trigger and closing outside'.
// - The NavigationMenu.List `render={<div />}` element form in 'scopes safePolygon pointer events
//   to the document for a custom list element' uses the `render` function form instead.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { cleanup, fireEvent, flush, render, screen, waitFor, within } from 'test-utils';
import { NavigationMenu } from '..';
import { DirectionProvider, type TextDirection } from '../../direction-provider';
import { Popover } from '../../popover';
import { PreviewCard } from '../../preview-card';
import { PATIENT_CLICK_THRESHOLD } from '../../internals/constants';
import { OPEN_DELAY } from '../utils/constants';
import { describeConformance } from '../../../test/describeConformance';

type FalsyNavigationMenuValue = 0 | '' | false;

const falsyNavigationMenuValueCases = [
  ['0', 0],
  ['empty string', ''],
  ['false', false],
] as const satisfies ReadonlyArray<[string, FalsyNavigationMenuValue]>;

async function flushMicrotasks() {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
  flush();
}

async function act(fn: () => unknown) {
  await fn();
  flush();
  await flushMicrotasks();
}

const clock = {
  tick(ms: number) {
    vi.advanceTimersByTime(ms);
    flush();
  },
  withFakeTimers(options: { shouldAdvanceTime?: boolean } = {}) {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: options.shouldAdvanceTime ?? false });
    });
    afterEach(async () => {
      // Unmount while the fake clock is still installed, so the timers scheduled while
      // unmounting run on it.
      cleanup();
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    });
  },
};

function setupUser() {
  return userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
}

function TestNavigationMenu(
  props: NavigationMenu.Root.Props & {
    keepMountedPortal?: boolean;
  },
) {
  return (
    <NavigationMenu.Root {...props}>
      <NavigationMenu.List>
        <NavigationMenu.Item value="item-1">
          <NavigationMenu.Trigger data-testid="trigger-1">Item 1</NavigationMenu.Trigger>
          <NavigationMenu.Content data-testid="popup-1">
            <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
            <NavigationMenu.Link href="#link-2">Link 2</NavigationMenu.Link>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
        <NavigationMenu.Item value="item-2">
          <NavigationMenu.Trigger data-testid="trigger-2">Item 2</NavigationMenu.Trigger>
          <NavigationMenu.Content data-testid="popup-2">
            <NavigationMenu.Link href="#link-3">Link 3</NavigationMenu.Link>
            <NavigationMenu.Link href="#link-4">Link 4</NavigationMenu.Link>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
      </NavigationMenu.List>

      <NavigationMenu.Portal keepMounted={props.keepMountedPortal ?? false}>
        <NavigationMenu.Positioner data-testid="top-level-positioner">
          <NavigationMenu.Popup data-testid="popup-root">
            <NavigationMenu.Viewport />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}

function TestNavigationMenuWithTopLevelLink(props: NavigationMenu.Root.Props = {}) {
  return (
    <NavigationMenu.Root {...props}>
      <NavigationMenu.List>
        <NavigationMenu.Item value="item-1">
          <NavigationMenu.Trigger data-testid="trigger-1">Item 1</NavigationMenu.Trigger>
          <NavigationMenu.Content data-testid="popup-1">
            <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
        <NavigationMenu.Item value="item-2">
          <NavigationMenu.Trigger data-testid="trigger-2">Item 2</NavigationMenu.Trigger>
          <NavigationMenu.Content data-testid="popup-2">
            <NavigationMenu.Link href="#link-2">Link 2</NavigationMenu.Link>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
        <NavigationMenu.Item>
          <NavigationMenu.Link href="#top-level-link" data-testid="top-level-link">
            Top level link
          </NavigationMenu.Link>
        </NavigationMenu.Item>
      </NavigationMenu.List>

      <NavigationMenu.Portal>
        <NavigationMenu.Positioner data-testid="top-level-positioner">
          <NavigationMenu.Popup>
            <NavigationMenu.Viewport />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}

function TestNavigationMenuWithDisabledTrigger(props: NavigationMenu.Root.Props = {}) {
  return (
    <NavigationMenu.Root {...props}>
      <NavigationMenu.List>
        <NavigationMenu.Item value="item-1">
          <NavigationMenu.Trigger data-testid="trigger-1" disabled>
            Item 1
          </NavigationMenu.Trigger>
          <NavigationMenu.Content data-testid="popup-1">
            <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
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
  );
}

function TestNavigationMenuOrientationAttributes() {
  return (
    <NavigationMenu.Root data-testid="top-level-root" defaultValue="item-1" orientation="vertical">
      <NavigationMenu.List data-testid="top-level-list">
        <NavigationMenu.Item value="item-1">
          <NavigationMenu.Trigger>Item 1</NavigationMenu.Trigger>
          <NavigationMenu.Content>
            <NavigationMenu.Root
              data-testid="nested-root"
              defaultValue="nested-item-1"
              orientation="vertical"
            >
              <NavigationMenu.List data-testid="nested-list">
                <NavigationMenu.Item value="nested-item-1">
                  <NavigationMenu.Trigger>Nested Item 1</NavigationMenu.Trigger>
                  <NavigationMenu.Content>
                    <NavigationMenu.Link href="#nested-link-1">Nested Link 1</NavigationMenu.Link>
                  </NavigationMenu.Content>
                </NavigationMenu.Item>
              </NavigationMenu.List>

              <NavigationMenu.Viewport />
            </NavigationMenu.Root>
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
  );
}

function mockBoundingClientRect(
  element: Element,
  rect: { x: number; y: number; width: number; height: number },
) {
  const domRect = {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.y,
    left: rect.x,
    right: rect.x + rect.width,
    bottom: rect.y + rect.height,
    toJSON: () => ({}),
  };

  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => domRect,
  });
}

function mockAnimations(element: HTMLElement) {
  type MockAnimation = {
    finished: Promise<void>;
    resolveFinished: (() => void) | null;
  };

  function createAnimation(): MockAnimation {
    let resolveFinished: (() => void) | null = null;

    return {
      finished: new Promise<void>((resolve) => {
        resolveFinished = resolve;
      }),
      resolveFinished,
    };
  }

  let currentAnimation = createAnimation();
  let activeAnimations: MockAnimation[] = [];

  Object.defineProperty(element, 'getAnimations', {
    configurable: true,
    value: () =>
      activeAnimations.map((animation) => ({
        finished: animation.finished,
      })),
  });

  return {
    start() {
      currentAnimation = createAnimation();
      activeAnimations.push(currentAnimation);
      return currentAnimation;
    },
    finish(animation: MockAnimation = currentAnimation) {
      const finished = animation.finished;
      animation.resolveFinished?.();
      animation.resolveFinished = null;
      activeAnimations = activeAnimations.filter((item) => item !== animation);
      return finished;
    },
  };
}

/**
 * Renders `TestNavigationMenu` with a controlled `value` that the test changes, like upstream's
 * `rerender(<ControlledNavigationMenu value={...} />)`.
 */
function renderControlled(
  initialValue: string | null,
  props: Omit<NavigationMenu.Root.Props, 'value'> & { keepMountedPortal?: boolean } = {},
) {
  const [value, setValue] = createSignal<string | null>(initialValue);
  render(() => <TestNavigationMenu {...props} value={value()} />);
  return {
    async rerender(nextValue: string | null) {
      setValue(nextValue);
      flush();
      await flushMicrotasks();
    },
  };
}

describe('<NavigationMenu.Root />', () => {
  describeConformance((props) => <NavigationMenu.Root {...props} />, () => ({
    refInstanceof: window.HTMLElement,
    render(node) {
      return render(node);
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  clock.withFakeTimers({ shouldAdvanceTime: true });

  describe('conformance', () => {
    it('renders a nav and forwards the ref', () => {
      const ref = vi.fn();
      render(() => <NavigationMenu.Root data-testid="root" ref={ref} class="root" />);
      const root = screen.getByTestId('root');
      expect(root.tagName).toBe('NAV');
      expect(root).toHaveClass('root');
      expect(ref).toHaveBeenCalledWith(root);
    });

    it('renders the `render` function with its props and state', () => {
      render(() => (
        <NavigationMenu.Root
          data-testid="root"
          render={(props, state) => (
            <div {...(props as any)} data-state-nested={String(state.nested)} />
          )}
        />
      ));
      const root = screen.getByTestId('root');
      expect(root.tagName).toBe('DIV');
      expect(root).toHaveAttribute('data-state-nested', 'false');
    });
  });

  it('does not apply aria-orientation to the top-level list or root element', async () => {
    render(() => <TestNavigationMenuOrientationAttributes />);

    expect(screen.getByTestId('top-level-root')).not.toHaveAttribute('aria-orientation');
    expect(screen.getByTestId('top-level-list')).not.toHaveAttribute('aria-orientation');
  });

  it('does not apply aria-orientation to nested lists or root elements', async () => {
    render(() => <TestNavigationMenuOrientationAttributes />);

    expect(screen.getByTestId('nested-root')).not.toHaveAttribute('aria-orientation');
    expect(screen.getByTestId('nested-list')).not.toHaveAttribute('aria-orientation');
  });

  describe('interactions', () => {
    it('opens on hover with mouse input', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(50);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    it('blocks pointer events on the list while traversing from a top-level trigger to the popup', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');
      const siblingTrigger = screen.getByTestId('trigger-2');
      const topLevelList = trigger.closest('ul') as HTMLElement;

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(50);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(topLevelList.style.pointerEvents).toBe('none');
      expect(document.body.style.pointerEvents).toBe('');
      expect(getComputedStyle(siblingTrigger).pointerEvents).toBe('none');

      fireEvent.mouseEnter(screen.getByTestId('top-level-positioner'));
      await flushMicrotasks();

      expect(topLevelList.style.pointerEvents).toBe('');
    });

    it('reapplies top-level safePolygon pointer events after returning from the popup and switching triggers', async () => {
      render(() => <TestNavigationMenuWithTopLevelLink />);
      const trigger1 = screen.getByTestId('trigger-1');
      const trigger2 = screen.getByTestId('trigger-2');
      const topLevelLink = screen.getByTestId('top-level-link');
      const topLevelList = trigger1.closest('ul') as HTMLElement;

      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      const positioner = screen.getByTestId('top-level-positioner');

      expect(topLevelList.style.pointerEvents).toBe('none');
      expect(document.body.style.pointerEvents).toBe('');
      expect(getComputedStyle(topLevelLink).pointerEvents).toBe('none');

      fireEvent.mouseEnter(positioner);
      await flushMicrotasks();

      expect(topLevelList.style.pointerEvents).toBe('');

      fireEvent.mouseLeave(positioner, { relatedTarget: trigger1 });
      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      await flushMicrotasks();

      expect(topLevelList.style.pointerEvents).toBe('none');
      expect(document.body.style.pointerEvents).toBe('');
      expect(getComputedStyle(topLevelLink).pointerEvents).toBe('none');

      fireEvent.mouseEnter(positioner);
      await flushMicrotasks();

      expect(topLevelList.style.pointerEvents).toBe('');

      fireEvent.mouseLeave(positioner, { relatedTarget: trigger2 });
      fireEvent.mouseEnter(trigger2);
      fireEvent.mouseMove(trigger2);
      await flushMicrotasks();

      expect(topLevelList.style.pointerEvents).toBe('none');
      expect(document.body.style.pointerEvents).toBe('');
      expect(getComputedStyle(topLevelLink).pointerEvents).toBe('none');
      expect(trigger2).toHaveAttribute('aria-expanded', 'true');
      expect(screen.queryByTestId('popup-2')).not.toBe(null);
    });

    it('keeps top-level safePolygon pointer events active when switching directly to a different trigger', async () => {
      render(() => <TestNavigationMenuWithTopLevelLink />);
      const trigger1 = screen.getByTestId('trigger-1');
      const trigger2 = screen.getByTestId('trigger-2');
      const topLevelLink = screen.getByTestId('top-level-link');
      const topLevelList = trigger1.closest('ul') as HTMLElement;

      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      fireEvent.mouseEnter(trigger2);
      fireEvent.mouseMove(trigger2);
      await flushMicrotasks();

      expect(topLevelList.style.pointerEvents).toBe('none');
      expect(document.body.style.pointerEvents).toBe('');
      expect(getComputedStyle(trigger1).pointerEvents).toBe('none');
      expect(getComputedStyle(topLevelLink).pointerEvents).toBe('none');
      expect(trigger1).toHaveAttribute('aria-expanded', 'false');
      expect(trigger2).toHaveAttribute('aria-expanded', 'true');
      expect(screen.queryByTestId('popup-2')).not.toBe(null);
    });

    it('clears top-level safePolygon pointer events on trigger pointerdown', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');
      const topLevelList = trigger.closest('ul') as HTMLElement;

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      expect(topLevelList.style.pointerEvents).toBe('none');

      fireEvent.pointerDown(trigger, { pointerType: 'mouse' });

      expect(topLevelList.style.pointerEvents).toBe('');
    });

    it('scopes safePolygon pointer events to the document for a custom list element', async () => {
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List
            render={(props) => <div {...(props as any)} data-testid="custom-list" />}
          >
            <NavigationMenu.Item value="item">
              <NavigationMenu.Trigger>Trigger 1</NavigationMenu.Trigger>
              <NavigationMenu.Content>Content 1</NavigationMenu.Content>
            </NavigationMenu.Item>
            <NavigationMenu.Item value="item-2">
              <NavigationMenu.Trigger>Trigger 2</NavigationMenu.Trigger>
              <NavigationMenu.Content>Content 2</NavigationMenu.Content>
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

      const trigger = screen.getByText('Trigger 1');
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      expect(document.body.style.pointerEvents).toBe('none');
      expect(screen.getByTestId('custom-list').style.pointerEvents).toBe('');

      fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
      expect(document.body.style.pointerEvents).toBe('');

      const secondTrigger = screen.getByText('Trigger 2');
      fireEvent.mouseEnter(secondTrigger);
      await flushMicrotasks();

      expect(secondTrigger).toHaveAttribute('aria-expanded', 'true');
      expect(document.body.style.pointerEvents).toBe('none');

      fireEvent.pointerDown(secondTrigger, { pointerType: 'mouse' });
      expect(document.body.style.pointerEvents).toBe('');
    });

    it('opens on click with mouse input', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    it('does not open on hover with touch input', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.pointerEnter(trigger, { pointerType: 'touch' });
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it.each([
      ['horizontal', 'right', 'left'],
      ['vertical', 'down', 'up'],
    ] as const)(
      'reports %s activation direction when switching in either direction',
      async (orientation, forwardDirection, backwardDirection) => {
        render(() => <TestNavigationMenu orientation={orientation} />);
        const trigger1 = screen.getByTestId('trigger-1');
        const trigger2 = screen.getByTestId('trigger-2');

        if (orientation === 'horizontal') {
          mockBoundingClientRect(trigger1, { x: 0, y: 0, width: 80, height: 32 });
          mockBoundingClientRect(trigger2, { x: 120, y: 0, width: 80, height: 32 });
        } else {
          mockBoundingClientRect(trigger1, { x: 0, y: 0, width: 80, height: 32 });
          mockBoundingClientRect(trigger2, { x: 0, y: 80, width: 80, height: 32 });
        }

        fireEvent.click(trigger1);
        await flushMicrotasks();

        fireEvent.click(trigger2);
        await flushMicrotasks();

        expect(screen.getByTestId('popup-2')).toHaveAttribute(
          'data-activation-direction',
          forwardDirection,
        );

        fireEvent.click(trigger1);
        await flushMicrotasks();

        expect(screen.getByTestId('popup-1')).toHaveAttribute(
          'data-activation-direction',
          backwardDirection,
        );
      },
    );

    it('opens on click with touch input', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.pointerDown(trigger, { pointerType: 'touch' });
      fireEvent.pointerUp(trigger, { pointerType: 'touch' });
      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    it('restores hover open after a quick click then trigger switch', async () => {
      const user = setupUser();
      render(() => <TestNavigationMenu />);
      const trigger1 = screen.getByTestId('trigger-1');
      const trigger2 = screen.getByTestId('trigger-2');

      await user.hover(trigger1);

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-1')).not.toBe(null);
      });

      await user.click(trigger1);
      await flushMicrotasks();

      await user.hover(trigger2);

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-2')).not.toBe(null);
      });

      await user.unhover(trigger2);

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-2')).toBe(null);
      });

      await user.hover(trigger1);

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-1')).not.toBe(null);
      });
    });

    it('closes after pointerdown on a link in a hover-open popup when pointer leaves', async () => {
      const user = setupUser();
      render(() => <TestNavigationMenu />);
      const trigger1 = screen.getByTestId('trigger-1');

      await user.hover(trigger1);

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-1')).not.toBe(null);
      });

      const popup1 = screen.getByTestId('popup-1');
      const link1 = within(popup1).getByText('Link 1');

      await user.hover(link1);
      fireEvent.pointerDown(link1, { pointerType: 'mouse' });
      await user.unhover(link1);

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-1')).toBe(null);
      });
    });

    it('does not close menu when clicking a different trigger with mouse', async () => {
      render(() => <TestNavigationMenu />);
      const trigger1 = screen.getByTestId('trigger-1');
      const trigger2 = screen.getByTestId('trigger-2');

      fireEvent.click(trigger1);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger1).toHaveAttribute('aria-expanded', 'true');

      fireEvent.click(trigger2);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(trigger1).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('popup-2')).not.toBe(null);
      expect(trigger2).toHaveAttribute('aria-expanded', 'true');
    });

    it('does not close menu when clicking a different trigger on touch', async () => {
      render(() => <TestNavigationMenu />);
      const trigger1 = screen.getByTestId('trigger-1');
      const trigger2 = screen.getByTestId('trigger-2');

      fireEvent.click(trigger1);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger1).toHaveAttribute('aria-expanded', 'true');

      fireEvent.pointerDown(trigger2, { pointerType: 'touch' });
      fireEvent.pointerUp(trigger2, { pointerType: 'touch' });
      fireEvent.click(trigger2);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(trigger1).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('popup-2')).not.toBe(null);
      expect(trigger2).toHaveAttribute('aria-expanded', 'true');
    });

    it('returns focus to trigger when closing menu', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <button data-testid="first" />
          <TestNavigationMenu />
          <button data-testid="last" />
        </div>
      ));

      const trigger = screen.getByTestId('trigger-1');

      await user.click(trigger);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);

      const link = screen.getByRole('link', { name: 'Link 1' });
      await act(() => link.focus());
      expect(link).toHaveFocus();

      await user.keyboard('{Escape}');

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-1')).toBe(null);
      });
      expect(trigger).toHaveFocus();
    });

    it('respects focus outside when clicking menu', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <button data-testid="first" />
          <TestNavigationMenu />
          <button data-testid="last" />
        </div>
      ));

      const trigger = screen.getByTestId('trigger-1');
      const last = screen.getByTestId('last');

      await user.click(trigger);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveFocus();

      await user.click(screen.getByTestId('last'));
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(last).toHaveFocus();
    });

    it('does not restore focus to the trigger when closed via hover', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      const popup = screen.getByTestId('popup-1');
      expect(trigger).toHaveAttribute('aria-expanded', 'true');

      fireEvent.mouseLeave(trigger);
      fireEvent.mouseLeave(popup);
      clock.tick(50);

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-1')).toBe(null);
      });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).not.toHaveFocus();
    });

    it('does not restore focus to the trigger when focus moves outside', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <button data-testid="first" />
          <TestNavigationMenu />
          <button data-testid="last" />
        </div>
      ));

      const trigger = screen.getByTestId('trigger-1');
      const last = screen.getByTestId('last');

      await act(() => trigger.focus());

      await user.click(trigger);
      await user.tab();
      await user.tab();
      await user.tab();
      await user.tab();

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-1')).toBe(null);
      });
      expect(last).toHaveFocus();
      expect(trigger).not.toHaveFocus();
    });
  });

  describe('patient click threshold', () => {
    it('stays open if hovered then clicked within the patient threshold', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    it('closes if hovered then clicked after the patient threshold', async () => {
      render(() => <TestNavigationMenu />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');

      clock.tick(PATIENT_CLICK_THRESHOLD);

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
  });

  describe('prop: defaultValue', () => {
    it('should respect defaultValue', async () => {
      render(() => <TestNavigationMenu defaultValue="item-1" />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    it('disables popup and arrow transitions while a kept portal opens', async () => {
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <NavigationMenu.Item value="item-1">
              <NavigationMenu.Trigger data-testid="trigger-1">Item 1</NavigationMenu.Trigger>
              <NavigationMenu.Content>
                <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
              </NavigationMenu.Content>
            </NavigationMenu.Item>
          </NavigationMenu.List>
          <NavigationMenu.Portal keepMounted>
            <NavigationMenu.Positioner>
              <NavigationMenu.Popup data-testid="popup-root">
                <NavigationMenu.Arrow data-testid="arrow" />
                <NavigationMenu.Viewport />
              </NavigationMenu.Popup>
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));

      fireEvent.click(screen.getByTestId('trigger-1'));

      expect(screen.getByTestId('popup-root')).toHaveStyle({
        transition: 'none',
      });
      expect(screen.getByTestId('arrow')).toHaveStyle({
        transition: 'none',
      });

      await waitFor(() => {
        flush();
        expect(screen.getByTestId('popup-root')).not.toHaveStyle({
          transition: 'none',
        });
      });
      expect(screen.getByTestId('arrow')).not.toHaveStyle({
        transition: 'none',
      });
    });
  });

  describe('prop: onValueChange', () => {
    it('should call onValueChange when value changes', async () => {
      const onValueChange = vi.fn();
      render(() => <TestNavigationMenu onValueChange={onValueChange} />);
      const trigger1 = screen.getByTestId('trigger-1');
      const trigger2 = screen.getByTestId('trigger-2');

      fireEvent.click(trigger1);
      await flushMicrotasks();
      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.lastCall?.[0]).toBe('item-1');

      fireEvent.click(trigger2);
      await flushMicrotasks();
      expect(onValueChange.mock.calls.length).toBe(2);
      expect(onValueChange.mock.lastCall?.[0]).toBe('item-2');
    });

    it('does not open when onValueChange cancels the interaction', async () => {
      const onValueChange = vi.fn(
        (_nextValue: unknown, eventDetails: NavigationMenu.Root.ChangeEventDetails) => {
          eventDetails.cancel();
        },
      );
      render(() => <TestNavigationMenu onValueChange={onValueChange} />);

      fireEvent.click(screen.getByTestId('trigger-1'));
      await flushMicrotasks();

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(screen.getByTestId('trigger-1')).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('popup-1')).toBe(null);
    });

    it('does not emit a duplicate onValueChange when switching items via keyboard', async () => {
      const onValueChange = vi.fn();
      const user = setupUser();
      render(() => <TestNavigationMenu onValueChange={onValueChange} />);
      const trigger1 = screen.getByTestId('trigger-1');
      const trigger2 = screen.getByTestId('trigger-2');

      await user.click(trigger1);
      await flushMicrotasks();
      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.lastCall?.[0]).toBe('item-1');

      await act(() => {
        trigger1.focus();
      });
      await user.keyboard('{ArrowRight}');
      await flushMicrotasks();
      expect(trigger2).toHaveFocus();
      expect(onValueChange.mock.calls.filter((call) => call[0] === 'item-2')).toHaveLength(0);

      await user.keyboard('{ArrowDown}');
      await flushMicrotasks();

      expect(onValueChange.mock.calls.filter((call) => call[0] === 'item-2')).toHaveLength(1);
      expect(trigger2).toHaveAttribute('aria-expanded', 'true');
    });

    it.each(falsyNavigationMenuValueCases)(
      'treats a falsy item value (%s) as a valid open value',
      async (_label, itemValue) => {
        const onValueChange = vi.fn();
        render(() => (
          <NavigationMenu.Root<FalsyNavigationMenuValue> onValueChange={onValueChange}>
            <NavigationMenu.List>
              <NavigationMenu.Item value={itemValue}>
                <NavigationMenu.Trigger data-testid="trigger-0">Zero</NavigationMenu.Trigger>
                <NavigationMenu.Content data-testid="popup-0">
                  <NavigationMenu.Link href="#link-0">Zero link</NavigationMenu.Link>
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

        const trigger = screen.getByTestId('trigger-0');

        fireEvent.click(trigger);
        await flushMicrotasks();

        expect(onValueChange.mock.calls.length).toBe(1);
        expect(onValueChange.mock.lastCall?.[0]).toBe(itemValue);
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        expect(screen.queryByTestId('popup-0')).not.toBe(null);
      },
    );

    it('should be controlled by value prop', async () => {
      const { rerender } = renderControlled('item-1');

      let trigger1 = screen.getByTestId('trigger-1');
      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();
      expect(trigger1).toHaveAttribute('aria-expanded', 'true');

      await rerender('item-2');

      const trigger2 = screen.getByTestId('trigger-2');
      fireEvent.mouseLeave(trigger1);
      fireEvent.mouseEnter(trigger2);
      fireEvent.mouseMove(trigger2);
      await flushMicrotasks();

      trigger1 = screen.getByTestId('trigger-1');
      expect(trigger1).toHaveAttribute('aria-expanded', 'false');
      expect(trigger2).toHaveAttribute('aria-expanded', 'true');
    });

    async function expectPopupSizePreservedWhenControlledValueClosesExternally(
      keepMountedPortal = false,
    ) {
      const previousAnimationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
      const originalOffsetWidth = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        'offsetWidth',
      );
      const originalOffsetHeight = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        'offsetHeight',
      );
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      try {
        function isPopupOpen() {
          return screen.queryByTestId('popup-1')?.hasAttribute('data-open') ?? false;
        }

        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
          configurable: true,
          get() {
            if (this.getAttribute('data-testid') === 'popup-root') {
              return isPopupOpen() ? 675 : 0;
            }

            return originalOffsetWidth?.get?.call(this) ?? 0;
          },
        });
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
          configurable: true,
          get() {
            if (this.getAttribute('data-testid') === 'popup-root') {
              return isPopupOpen() ? 220 : 0;
            }

            return originalOffsetHeight?.get?.call(this) ?? 0;
          },
        });

        const { rerender } = renderControlled('item-1', { keepMountedPortal });
        await flushMicrotasks();

        const positioner = screen.getByTestId('top-level-positioner');
        const popupRoot = screen.getByTestId('popup-root');
        const animations = mockAnimations(popupRoot);

        animations.start();
        await rerender(null);

        expect(popupRoot).toHaveAttribute('data-ending-style');
        expect(popupRoot.style.getPropertyValue('--popup-width')).toBe('675px');
        expect(popupRoot.style.getPropertyValue('--popup-height')).toBe('220px');
        expect(positioner.style.getPropertyValue('--positioner-width')).toBe('675px');
        expect(positioner.style.getPropertyValue('--positioner-height')).toBe('220px');

        await act(async () => {
          animations.finish();
          await flushMicrotasks();
        });
      } finally {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = previousAnimationsDisabled;
        if (originalOffsetWidth) {
          Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originalOffsetWidth);
        } else {
          Reflect.deleteProperty(HTMLElement.prototype, 'offsetWidth');
        }
        if (originalOffsetHeight) {
          Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalOffsetHeight);
        } else {
          Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
        }
      }
    }

    it('preserves popup size when controlled value closes externally', async () => {
      await expectPopupSizePreservedWhenControlledValueClosesExternally();
    });

    it('preserves popup size when controlled value closes externally with keepMounted portal', async () => {
      await expectPopupSizePreservedWhenControlledValueClosesExternally(true);
    });

    it('clears activation direction when controlled value closes externally after switching triggers', async () => {
      const previousAnimationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      try {
        const { rerender } = renderControlled('item-1');

        const trigger1 = screen.getByTestId('trigger-1');
        const trigger2 = screen.getByTestId('trigger-2');

        mockBoundingClientRect(trigger1, { x: 0, y: 0, width: 80, height: 32 });
        mockBoundingClientRect(trigger2, { x: 120, y: 0, width: 80, height: 32 });

        fireEvent.click(trigger2);
        await rerender('item-2');

        expect(screen.getByTestId('popup-2')).toHaveAttribute('data-activation-direction', 'right');

        const exitingContent = screen.getByTestId('popup-2');
        const animations = mockAnimations(exitingContent);

        animations.start();
        await rerender(null);

        expect(exitingContent).toHaveAttribute('data-ending-style');
        expect(exitingContent).not.toHaveAttribute('data-activation-direction');

        await act(async () => {
          animations.finish();
          await flushMicrotasks();
        });
      } finally {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = previousAnimationsDisabled;
      }
    });
  });

  describe('prop: delay', () => {
    it('respects custom delay value', async () => {
      const customDelay = 100;
      render(() => <TestNavigationMenu delay={customDelay} />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(customDelay - 25);
      await flushMicrotasks();

      // Menu shouldn't be open yet since we're before the delay
      expect(screen.queryByTestId('popup-1')).toBe(null);

      clock.tick(50);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });
  });

  describe('prop: closeDelay', () => {
    it('respects custom closeDelay value', async () => {
      const customCloseDelay = 100;
      render(() => <TestNavigationMenu closeDelay={customCloseDelay} />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();
      expect(screen.queryByTestId('popup-1')).not.toBe(null);

      fireEvent.mouseLeave(trigger);
      clock.tick(customCloseDelay - 25);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).not.toBe(null);

      // Complete the closeDelay
      clock.tick(50);
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
  });

  describe('prop: disabled', () => {
    it('does not open on hover when the trigger is disabled', async () => {
      const onValueChange = vi.fn();
      render(() => <TestNavigationMenuWithDisabledTrigger onValueChange={onValueChange} />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      clock.tick(OPEN_DELAY);
      await flushMicrotasks();

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('does not open on click when the trigger is disabled', async () => {
      const onValueChange = vi.fn();
      render(() => <TestNavigationMenuWithDisabledTrigger onValueChange={onValueChange} />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('does not open on touch when the trigger is disabled', async () => {
      const onValueChange = vi.fn();
      render(() => <TestNavigationMenuWithDisabledTrigger onValueChange={onValueChange} />);
      const trigger = screen.getByTestId('trigger-1');

      fireEvent.pointerDown(trigger, { pointerType: 'touch' });
      fireEvent.pointerUp(trigger, { pointerType: 'touch' });
      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('does not open via keyboard when the trigger is disabled', async () => {
      const onValueChange = vi.fn();
      const user = setupUser();
      render(() => <TestNavigationMenuWithDisabledTrigger onValueChange={onValueChange} />);
      const trigger = screen.getByTestId('trigger-1');

      await act(() => {
        trigger.focus();
      });
      await user.keyboard('{ArrowDown}');
      await flushMicrotasks();

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('popup-1')).toBe(null);
      expect(onValueChange).not.toHaveBeenCalled();
    });
  });

  describe('prop: actionsRef', () => {
    it('automatically unmounts with an actions ref and completes closing once', async () => {
      const actionsRef: { current: NavigationMenu.Root.Actions | null } = { current: null };
      const onOpenChangeComplete = vi.fn();

      const { rerender } = renderControlled('item-1', { actionsRef, onOpenChangeComplete });

      expect(actionsRef.current?.unmount).toBeTypeOf('function');
      expect(screen.queryByTestId('popup-root')).not.toBe(null);

      await rerender(null);
      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-root')).toBe(null);
      });
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);

      // Calling the action after the automatic unmount must not repeat the completion.
      await act(() => {
        actionsRef.current?.unmount();
      });
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });

    it('keeps the popup mounted until the unmount action completes closing', async () => {
      const actionsRef: { current: NavigationMenu.Root.Actions | null } = { current: null };
      const onOpenChangeComplete = vi.fn();

      const { rerender } = renderControlled('item-1', {
        actionsRef,
        onOpenChangeComplete,
        onValueChange: (value, details) => {
          if (value == null) {
            details.preventUnmountOnClose();
          }
        },
      });
      expect(screen.queryByTestId('popup-root')).not.toBe(null);

      // The controlled close never runs `onValueChange`, so it doesn't opt out on its own.
      await act(() => {
        actionsRef.current?.close();
      });
      await flushMicrotasks();
      expect(screen.queryByTestId('popup-root')).not.toBe(null);

      await rerender(null);
      await flushMicrotasks();
      expect(screen.queryByTestId('popup-root')).not.toBe(null);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);

      await act(() => {
        actionsRef.current?.unmount();
      });
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-root')).toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });

    it('closes through the `close` action so `onValueChange` can opt out', async () => {
      const actionsRef: { current: NavigationMenu.Root.Actions | null } = { current: null };
      const onValueChange = vi.fn();

      render(() => (
        <TestNavigationMenu
          defaultValue="item-1"
          actionsRef={actionsRef}
          onValueChange={onValueChange}
        />
      ));
      expect(screen.getByTestId('trigger-1')).toHaveAttribute('aria-expanded', 'true');

      await act(() => {
        actionsRef.current?.close();
      });

      expect(onValueChange).toHaveBeenCalledTimes(1);
      expect(onValueChange.mock.calls[0][0]).toBe(null);
      expect(onValueChange.mock.calls[0][1].reason).toBe('imperative-action');
      expect(screen.getByTestId('trigger-1')).toHaveAttribute('aria-expanded', 'false');
    });

    it('keeps the opt-out when the `close` action is called again while closed', async () => {
      const actionsRef: { current: NavigationMenu.Root.Actions | null } = { current: null };
      const onOpenChangeComplete = vi.fn();

      render(() => (
        <TestNavigationMenu
          defaultValue="item-1"
          actionsRef={actionsRef}
          onOpenChangeComplete={onOpenChangeComplete}
          onValueChange={(value, details) => {
            if (value == null) {
              details.preventUnmountOnClose();
            }
          }}
        />
      ));

      await act(() => {
        actionsRef.current?.close();
      });
      await act(() => {
        actionsRef.current?.close();
      });
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-root')).not.toBe(null);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);

      await act(() => {
        actionsRef.current?.unmount();
      });
      expect(screen.queryByTestId('popup-root')).toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });

    it('keeps the opt-out when focus leaves the trigger during a manual exit', async () => {
      const actionsRef: { current: NavigationMenu.Root.Actions | null } = { current: null };
      const onOpenChangeComplete = vi.fn();
      const user = setupUser();

      render(() => (
        <div>
          <TestNavigationMenu
            defaultValue="item-1"
            actionsRef={actionsRef}
            onOpenChangeComplete={onOpenChangeComplete}
            onValueChange={(value, details) => {
              if (value == null) {
                details.preventUnmountOnClose();
              }
            }}
          />
          <button data-testid="outside">Outside</button>
        </div>
      ));

      const trigger = screen.getByTestId('trigger-1');
      await act(() => trigger.focus());
      await act(() => {
        actionsRef.current?.close();
      });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('popup-root')).not.toBe(null);

      // The trigger's blur requests another close while the popup is still exiting.
      await user.click(screen.getByTestId('outside'));
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-root')).not.toBe(null);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);

      await act(() => {
        actionsRef.current?.unmount();
      });
      expect(screen.queryByTestId('popup-root')).toBe(null);
      expect(onOpenChangeComplete.mock.calls.filter(([open]) => !open)).toHaveLength(1);
    });

    it('ignores `unmount` while the popup is open', async () => {
      const actionsRef: { current: NavigationMenu.Root.Actions | null } = { current: null };
      const onOpenChangeComplete = vi.fn();
      render(() => (
        <TestNavigationMenu
          defaultValue="item-1"
          actionsRef={actionsRef}
          onOpenChangeComplete={onOpenChangeComplete}
        />
      ));
      const popup = screen.getByTestId('popup-root');

      await act(() => {
        actionsRef.current?.unmount();
      });

      expect(screen.getByTestId('popup-root')).toBe(popup);
      expect(onOpenChangeComplete).not.toHaveBeenCalledWith(false);
      expect(screen.getByTestId('trigger-1')).toHaveAttribute('aria-expanded', 'true');
    });

    it('still unmounts on a later close after `unmount` was called while open', async () => {
      const actionsRef: { current: NavigationMenu.Root.Actions | null } = { current: null };
      const onOpenChangeComplete = vi.fn();

      const { rerender } = renderControlled('item-1', { actionsRef, onOpenChangeComplete });

      // A stale exit-animation callback can call `unmount()` after a quick reopen.
      await act(() => {
        actionsRef.current?.unmount();
      });
      expect(screen.queryByTestId('popup-root')).not.toBe(null);

      await rerender(null);
      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('popup-root')).toBe(null);
      });
      expect(onOpenChangeComplete).toHaveBeenLastCalledWith(false);
    });

    it('unmounts immediately when called while the popup is closing', async () => {
      const previousAnimationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      try {
        const actionsRef: { current: NavigationMenu.Root.Actions | null } = { current: null };

        const { rerender } = renderControlled('item-1', {
          actionsRef,
          onValueChange: (value, details) => {
            if (value == null) {
              details.preventUnmountOnClose();
            }
          },
        });

        const popupRoot = screen.getByTestId('popup-root');
        const animations = mockAnimations(popupRoot);
        const closingAnimation = animations.start();

        await rerender(null);
        await flushMicrotasks();

        expect(popupRoot).toHaveAttribute('data-ending-style');

        await act(() => {
          actionsRef.current?.unmount();
        });
        await flushMicrotasks();

        expect(screen.queryByTestId('popup-root')).toBe(null);

        await act(async () => {
          animations.finish(closingAnimation);
          await flushMicrotasks();
        });
      } finally {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = previousAnimationsDisabled;
      }
    });
  });

  describe('prop: side', () => {
    it.each([
      ['left in LTR', 'ltr', 'left'],
      ['inline-start in LTR', 'ltr', 'inline-start'],
      ['inline-end in RTL', 'rtl', 'inline-end'],
    ] as const)(
      'pins the popup to the right edge when side is %s so it grows leftward',
      async (_label, direction, side) => {
        render(() => (
          <DirectionProvider direction={direction as TextDirection}>
            <NavigationMenu.Root>
              <NavigationMenu.List>
                <NavigationMenu.Item value="item-1">
                  <NavigationMenu.Trigger data-testid="trigger-1">Item 1</NavigationMenu.Trigger>
                  <NavigationMenu.Content>
                    <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
                  </NavigationMenu.Content>
                </NavigationMenu.Item>
              </NavigationMenu.List>
              <NavigationMenu.Portal>
                <NavigationMenu.Positioner side={side}>
                  <NavigationMenu.Popup data-testid="popup-root">
                    <NavigationMenu.Viewport />
                  </NavigationMenu.Popup>
                </NavigationMenu.Positioner>
              </NavigationMenu.Portal>
            </NavigationMenu.Root>
          </DirectionProvider>
        ));

        const trigger = screen.getByTestId('trigger-1');
        fireEvent.click(trigger);
        await flushMicrotasks();

        const popup = screen.getByTestId('popup-root');
        expect(popup).toHaveAttribute('data-side', side);
        expect(popup).toHaveStyle({ position: 'absolute', top: '0px', right: '0px' });
      },
    );
  });

  describe('tabbing', () => {
    it('moves focus through the menu correctly', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <button data-testid="first" />
          <TestNavigationMenu />
        </div>
      ));
      const trigger1 = screen.getByTestId('trigger-1');

      await act(() => trigger1.focus());

      fireEvent.click(trigger1);
      await flushMicrotasks();

      expect(screen.getByTestId('popup-1')).not.toBe(null);
      expect(trigger1).toHaveFocus();

      await user.tab();
      expect(screen.getByText('Link 1')).toHaveFocus();

      await user.tab();
      expect(screen.getByText('Link 2')).toHaveFocus();

      await user.tab();
      expect(screen.getByTestId('trigger-2')).toHaveFocus();

      fireEvent.click(screen.getByTestId('trigger-2'));
      await flushMicrotasks();

      expect(screen.getByTestId('popup-2')).not.toBe(null);

      await user.tab();
      expect(screen.getByText('Link 3')).toHaveFocus();

      await user.tab();
      expect(screen.getByText('Link 4')).toHaveFocus();

      await user.tab({ shift: true });
      await user.tab({ shift: true });
      await user.tab({ shift: true });

      expect(trigger1).toHaveFocus();
    });

    it('closes the menu when tabbing forward out', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <button data-testid="first" />
          <TestNavigationMenu />
          <button data-testid="last" />
        </div>
      ));
      const trigger = screen.getByTestId('trigger-1');

      await act(() => trigger.focus());
      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.getByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveFocus();

      await user.tab(); // Link 1
      await user.tab(); // Link 2
      await user.tab(); // trigger 2
      await user.tab(); // last
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).toBe(null);
    });

    it('closes after tabbing out of arbitrary tabbable content', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <NavigationMenu.Root>
            <NavigationMenu.List>
              <NavigationMenu.Item value="item">
                <NavigationMenu.Trigger>Trigger</NavigationMenu.Trigger>
                <NavigationMenu.Content>
                  <button>Action</button>
                </NavigationMenu.Content>
              </NavigationMenu.Item>
            </NavigationMenu.List>
            <NavigationMenu.Portal>
              <NavigationMenu.Positioner>
                <NavigationMenu.Popup data-testid="popup">
                  <NavigationMenu.Viewport />
                </NavigationMenu.Popup>
              </NavigationMenu.Positioner>
            </NavigationMenu.Portal>
          </NavigationMenu.Root>
          <button>After menu</button>
        </div>
      ));

      const trigger = screen.getByText('Trigger');
      await act(() => trigger.focus());
      fireEvent.click(trigger);
      await flushMicrotasks();

      await user.tab();
      expect(screen.getByText('Action')).toHaveFocus();

      await user.tab();
      await flushMicrotasks();
      expect(screen.getByText('After menu')).toHaveFocus();
      expect(screen.queryByTestId('popup')).toBe(null);
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it('returns focus to the trigger when no viewport focus guard is rendered', async () => {
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <NavigationMenu.Item value="item">
              <NavigationMenu.Trigger>Trigger</NavigationMenu.Trigger>
              <NavigationMenu.Content>Content</NavigationMenu.Content>
            </NavigationMenu.Item>
          </NavigationMenu.List>
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner>
              <NavigationMenu.Popup>Popup</NavigationMenu.Popup>
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));

      const trigger = screen.getByText('Trigger');
      await act(() => trigger.focus());
      fireEvent.click(trigger);
      await flushMicrotasks();

      const guards = trigger.parentElement?.querySelectorAll('[data-base-ui-focus-guard]');
      const afterTriggerGuard = guards?.[1] as HTMLElement;
      await act(() => afterTriggerGuard.focus());

      expect(trigger).toHaveFocus();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    it('returns to the last submenu item when shift+tabbing after tabbing out of it', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <button data-testid="first" />
          <TestNavigationMenu />
          <button data-testid="last" />
        </div>
      ));
      const trigger = screen.getByTestId('trigger-1');

      await act(() => trigger.focus());
      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.getByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveFocus();

      await user.tab();
      expect(screen.getByText('Link 1')).toHaveFocus();

      await user.tab();
      expect(screen.getByText('Link 2')).toHaveFocus();

      await user.tab();
      expect(screen.getByTestId('trigger-2')).toHaveFocus();

      await user.tab({ shift: true });
      expect(screen.getByText('Link 2')).toHaveFocus();
    });

    it('closes the menu when tabbing back out', async () => {
      const user = setupUser();
      render(() => (
        <div>
          <button data-testid="first" />
          <TestNavigationMenu />
        </div>
      ));
      const trigger = screen.getByTestId('trigger-1');

      await act(() => trigger.focus());
      fireEvent.click(trigger);
      await flushMicrotasks();

      expect(screen.getByTestId('popup-1')).not.toBe(null);
      expect(trigger).toHaveFocus();

      await user.tab();
      expect(screen.getByText('Link 1')).toHaveFocus();

      await user.tab({ shift: true }); // trigger 1
      await user.tab({ shift: true }); // first
      await flushMicrotasks();

      expect(screen.queryByTestId('popup-1')).toBe(null);
    });
  });

  describe('inside another popup', () => {
    function NavigationContent(props: { onClick: (event: MouseEvent) => void }) {
      return (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <NavigationMenu.Item>
              <NavigationMenu.Link href="#destination" onClick={props.onClick}>
                Destination
              </NavigationMenu.Link>
            </NavigationMenu.Item>
          </NavigationMenu.List>
        </NavigationMenu.Root>
      );
    }

    const cases: Array<{ name: string; App: (props: { children: JSX.Element }) => JSX.Element }> =
      [
        {
          name: 'Popover',
          App: (props) => (
            <Popover.Root defaultOpen>
              <Popover.Trigger>Open</Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner>
                  <Popover.Popup>{props.children}</Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          ),
        },
        {
          name: 'PreviewCard',
          App: (props) => (
            <PreviewCard.Root defaultOpen>
              <PreviewCard.Trigger href="#preview">Preview</PreviewCard.Trigger>
              <PreviewCard.Portal>
                <PreviewCard.Positioner>
                  <PreviewCard.Popup>{props.children}</PreviewCard.Popup>
                </PreviewCard.Positioner>
              </PreviewCard.Portal>
            </PreviewCard.Root>
          ),
        },
      ];

    it.each(cases)('renders a navigation landmark with working links inside $name', async ({ App }) => {
      const onClick = vi.fn((event: MouseEvent) => event.preventDefault());
      const user = setupUser();
      render(() => (
        <App>
          <NavigationContent onClick={onClick} />
        </App>
      ));
      await flushMicrotasks();

      const nav = screen.getByRole('navigation');
      expect(nav.tagName).toBe('NAV');
      const link = within(nav).getByRole('link', { name: 'Destination' });
      expect(link).toHaveAttribute('href', '#destination');
      await user.click(link);
      expect(onClick).toHaveBeenCalledTimes(1);
    });
  });
});

describe('initial open', () => {
  // A dedicated clock without `shouldAdvanceTime` so the one-frame instant reset
  // (scheduled via a zero-delay timeout) can be observed deterministically rather
  // than racing the assertion.
  clock.withFakeTimers();

  it('suppresses the positioner transition for the first frame while initially open', async () => {
    render(() => <TestNavigationMenu defaultValue="item-1" />);

    // While initially open, the positioner starts with its transition suppressed so a
    // default value does not animate in from the unpositioned portal state.
    const positioner = screen.getByTestId('top-level-positioner');
    expect(positioner).toHaveAttribute('data-instant');

    // The suppression is released on the next tick.
    clock.tick(0);
    await flushMicrotasks();
    expect(positioner).not.toHaveAttribute('data-instant');
  });
});
