// Port of packages/react/src/tooltip/provider/TooltipProvider.test.tsx
//
// Solid: rewritten against `test-utils`; `advanceReactClock` becomes `vi.advanceTimersByTime` +
// `flush()`, `setProps` / `rerender` become signals and `key`ed lists become `<For>`.
// Dropped / changed:
// - 'waits for the opening delay after an Activity hides the provider during its timeout':
//   `React.Activity` has no Solid counterpart.
// - 'marks a tooltip opened from an adjacent one as instant until the group resets in Strict
//   Mode' runs without `React.StrictMode` (no Solid counterpart); the behaviour it checks is kept.
// - 'does not re-render an unrelated trigger when another tooltip takes over the group': a Solid
//   render function runs once, so the counter only shows the trigger was not re-created.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For, Show } from 'solid-js';
import { fireEvent, flush, render, resetBrowserPointer, screen } from 'test-utils';
import { Tooltip } from '..';
import { OPEN_DELAY } from '../utils/constants';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

const clock = {
  withFakeTimers() {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });
  },
};

describe('<Tooltip.Provider />', () => {
  // These tests drive hover with synthetic events, so a real pointer left resting on a trigger by
  // an earlier test would open a tooltip the fake clock never accounts for.
  beforeEach(resetBrowserPointer);

  async function tick(ms: number) {
    vi.advanceTimersByTime(ms);
    flush();
    await flushMicrotasks();
  }

  it.each([
    { name: 'moves from a standalone trigger', reopen: false },
    { name: 'reopens during the previous group timeout', reopen: true },
  ])('keeps the new group independent when a shared tooltip $name', async ({ reopen }) => {
    const user = userEvent.setup();
    const handle = Tooltip.createHandle();
    const firstGroup = () => (
      <>
        <Tooltip.Trigger handle={handle}>First</Tooltip.Trigger>
        <Tooltip.Root>
          <Tooltip.Trigger delay={0}>Other</Tooltip.Trigger>
        </Tooltip.Root>
      </>
    );
    render(() => (
      <>
        {reopen ? <Tooltip.Provider timeout={30000}>{firstGroup()}</Tooltip.Provider> : firstGroup()}
        <Tooltip.Provider>
          <Tooltip.Trigger handle={handle}>Second</Tooltip.Trigger>
        </Tooltip.Provider>
        <Tooltip.Root handle={handle} />
      </>
    ));
    const first = screen.getByRole('button', { name: 'First' });
    const second = screen.getByRole('button', { name: 'Second' });
    const other = screen.getByRole('button', { name: 'Other' });

    first.focus();
    flush();
    expect(first).toHaveAttribute('data-popup-open');
    if (reopen) {
      handle.close();
      flush();
    }
    expect(handle.isOpen).toBe(!reopen);

    second.focus();
    flush();
    expect(first).not.toHaveAttribute('data-popup-open');
    expect(second).toHaveAttribute('data-popup-open');

    await user.hover(other);
    expect(other).toHaveAttribute('data-popup-open');
    expect(second).toHaveAttribute('data-popup-open');
  });

  it('does not re-render an unrelated trigger when another tooltip takes over the group', async () => {
    const user = userEvent.setup();
    const onRender = vi.fn();
    render(() => (
      <Tooltip.Provider delay={0}>
        <For each={['One', 'Two']}>
          {(name) => (
            <Tooltip.Root>
              <Tooltip.Trigger>{name}</Tooltip.Trigger>
            </Tooltip.Root>
          )}
        </For>
        <Tooltip.Root>
          <Tooltip.Trigger
            render={(props) => {
              onRender();
              return <button {...props} />;
            }}
          >
            Three
          </Tooltip.Trigger>
        </Tooltip.Root>
      </Tooltip.Provider>
    ));
    const first = screen.getByRole('button', { name: 'One' });
    const second = screen.getByRole('button', { name: 'Two' });
    expect(onRender).toHaveBeenCalled();
    onRender.mockClear();

    await user.hover(first);
    expect(first).toHaveAttribute('data-popup-open');
    await user.hover(second);
    expect(second).toHaveAttribute('data-popup-open');
    expect(first).not.toHaveAttribute('data-popup-open');
    expect(onRender).not.toHaveBeenCalled();
  });

  describe('prop: delay', () => {
    clock.withFakeTimers();

    it('waits for the delay before showing the tooltip', async () => {
      render(() => (
        <Tooltip.Provider delay={10_000}>
          <Tooltip.Root>
            <Tooltip.Trigger />
            <Tooltip.Portal>
              <Tooltip.Positioner>
                <Tooltip.Popup>Content</Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      await flushMicrotasks();

      expect(screen.queryByText('Content')).toBe(null);

      await tick(1_000);

      expect(screen.queryByText('Content')).toBe(null);

      await tick(9_000);

      expect(screen.queryByText('Content')).not.toBe(null);
    });

    it('respects delay=0', async () => {
      render(() => (
        <Tooltip.Provider delay={0}>
          <Tooltip.Root>
            <Tooltip.Trigger />
            <Tooltip.Portal>
              <Tooltip.Positioner>
                <Tooltip.Popup>Content</Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      await flushMicrotasks();

      await tick(0);

      expect(screen.queryByText('Content')).not.toBe(null);
    });

    it('respects trigger delay prop over provider delay prop', async () => {
      render(() => (
        <Tooltip.Provider delay={10}>
          <Tooltip.Root>
            <Tooltip.Trigger delay={100} />
            <Tooltip.Portal>
              <Tooltip.Positioner>
                <Tooltip.Popup>Content</Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      await flushMicrotasks();

      expect(screen.queryByText('Content')).toBe(null);

      await tick(99);

      expect(screen.queryByText('Content')).toBe(null);

      await tick(1);

      expect(screen.queryByText('Content')).not.toBe(null);
    });
  });

  describe('prop: closeDelay', () => {
    clock.withFakeTimers();

    it('waits for the closeDelay before hiding the tooltip', async () => {
      render(() => (
        <Tooltip.Provider closeDelay={400}>
          <Tooltip.Root>
            <Tooltip.Trigger />
            <Tooltip.Portal>
              <Tooltip.Positioner>
                <Tooltip.Popup>Content</Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      await flushMicrotasks();

      await tick(OPEN_DELAY);

      expect(screen.queryByText('Content')).not.toBe(null);

      fireEvent.mouseLeave(trigger);

      await flushMicrotasks();

      await tick(300);

      expect(screen.queryByText('Content')).not.toBe(null);

      await tick(300);

      expect(screen.queryByText('Content')).toBe(null);
    });

    it('uses the latest closeDelay after the prop updates', async () => {
      const [closeDelay, setCloseDelay] = createSignal(400);

      function Test(props: { closeDelay: number }) {
        return (
          <Tooltip.Provider closeDelay={props.closeDelay}>
            <Tooltip.Root>
              <Tooltip.Trigger />
              <Tooltip.Portal>
                <Tooltip.Positioner>
                  <Tooltip.Popup>Content</Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </Tooltip.Root>
          </Tooltip.Provider>
        );
      }

      render(() => <Test closeDelay={closeDelay()} />);

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      await flushMicrotasks();

      await tick(OPEN_DELAY);

      expect(screen.queryByText('Content')).not.toBe(null);

      setCloseDelay(1000);
      flush();

      fireEvent.mouseLeave(trigger);

      await flushMicrotasks();

      await tick(999);

      expect(screen.queryByText('Content')).not.toBe(null);

      await tick(1);

      expect(screen.queryByText('Content')).toBe(null);
    });
  });

  describe('prop: timeout', () => {
    clock.withFakeTimers();

    function TwoTooltips(props: { timeout: number; providerDelay?: number; triggerDelay?: number }) {
      return (
        <Tooltip.Provider delay={props.providerDelay ?? 100} timeout={props.timeout}>
          <For each={['One', 'Two']}>
            {(name) => (
              <Tooltip.Root>
                <Tooltip.Trigger delay={props.triggerDelay}>{name}</Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Positioner>
                    <Tooltip.Popup>{`Content ${name}`}</Tooltip.Popup>
                  </Tooltip.Positioner>
                </Tooltip.Portal>
              </Tooltip.Root>
            )}
          </For>
        </Tooltip.Provider>
      );
    }

    it('opens an adjacent tooltip instantly while the group is active', async () => {
      render(() => <TwoTooltips timeout={400} />);

      const first = screen.getByRole('button', { name: 'One' });
      const second = screen.getByRole('button', { name: 'Two' });

      fireEvent.mouseEnter(first);
      fireEvent.mouseMove(first);
      await flushMicrotasks();
      await tick(100);

      expect(screen.queryByText('Content One')).not.toBe(null);

      fireEvent.mouseLeave(first);
      fireEvent.mouseEnter(second);
      fireEvent.mouseMove(second);
      await flushMicrotasks();
      await tick(0);

      expect(screen.queryByText('Content Two')).not.toBe(null);
      expect(screen.queryByText('Content One')).toBe(null);
    });

    it('respects a trigger delay over delay=0 outside the instant phase', async () => {
      render(() => <TwoTooltips timeout={400} providerDelay={0} triggerDelay={100} />);

      const first = screen.getByRole('button', { name: 'One' });
      const second = screen.getByRole('button', { name: 'Two' });

      fireEvent.mouseEnter(first);
      fireEvent.mouseMove(first);
      await flushMicrotasks();

      await tick(99);
      expect(screen.queryByText('Content One')).toBe(null);

      await tick(1);
      expect(screen.queryByText('Content One')).not.toBe(null);

      fireEvent.mouseLeave(first);
      fireEvent.mouseEnter(second);
      fireEvent.mouseMove(second);
      await flushMicrotasks();
      await tick(0);

      expect(screen.queryByText('Content Two')).not.toBe(null);
      expect(screen.queryByText('Content One')).toBe(null);

      fireEvent.mouseLeave(second);
      await flushMicrotasks();
      await tick(400);

      fireEvent.mouseEnter(first);
      fireEvent.mouseMove(first);
      await flushMicrotasks();

      await tick(99);
      expect(screen.queryByText('Content One')).toBe(null);

      await tick(1);
      expect(screen.queryByText('Content One')).not.toBe(null);
    });

    function GroupedTooltips(props: { names: string[] }) {
      return (
        <Tooltip.Provider delay={100} timeout={400}>
          <For each={props.names}>
            {(name) => (
              <Tooltip.Root>
                <Tooltip.Trigger>{name}</Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Positioner>
                    <Tooltip.Popup data-testid={`popup-${name}`}>{`Content ${name}`}</Tooltip.Popup>
                  </Tooltip.Positioner>
                </Tooltip.Portal>
              </Tooltip.Root>
            )}
          </For>
        </Tooltip.Provider>
      );
    }

    async function hover(name: string) {
      const trigger = screen.getByRole('button', { name });
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
      await flushMicrotasks();
    }

    async function unhover(name: string) {
      fireEvent.mouseLeave(screen.getByRole('button', { name }));
      await flushMicrotasks();
    }

    it.each([
      { name: 'zero', timeout: 0 },
      { name: 'a shorter duration', timeout: 100 },
    ])(
      'applies the updated timeout when it changes to $name after closing',
      async ({ timeout }) => {
        const [timeoutProp, setTimeoutProp] = createSignal(400);
        render(() => <TwoTooltips timeout={timeoutProp()} />);

        await hover('One');
        await tick(100);
        expect(screen.queryByText('Content One')).not.toBe(null);

        await unhover('One');
        await tick(0);
        expect(screen.queryByText('Content One')).toBe(null);

        setTimeoutProp(timeout);
        flush();
        await tick(timeout);
        await hover('Two');
        await tick(0);
        expect(screen.queryByText('Content Two')).toBe(null);

        await tick(100);
        expect(screen.queryByText('Content Two')).not.toBe(null);
      },
    );

    it('keeps the group active for the updated timeout after it increases', async () => {
      const [timeoutProp, setTimeoutProp] = createSignal(400);
      render(() => <TwoTooltips timeout={timeoutProp()} />);

      await hover('One');
      await tick(100);
      expect(screen.queryByText('Content One')).not.toBe(null);

      await unhover('One');
      await tick(0);
      expect(screen.queryByText('Content One')).toBe(null);

      await tick(200);
      setTimeoutProp(1000);
      flush();
      await tick(999);
      expect(screen.queryByText('Content Two')).toBe(null);

      await hover('Two');
      await tick(0);
      expect(screen.queryByText('Content Two')).not.toBe(null);
    });

    it('keeps the group active when a closed tooltip unmounts', async () => {
      const [names, setNames] = createSignal(['One', 'Two', 'Three']);
      render(() => <GroupedTooltips names={names()} />);

      await hover('One');
      await tick(100);
      expect(screen.queryByText('Content One')).not.toBe(null);

      setNames(['One', 'Three']);
      flush();

      await unhover('One');
      await hover('Three');
      await tick(0);

      expect(screen.queryByText('Content Three')).not.toBe(null);
      expect(screen.queryByText('Content One')).toBe(null);
    });

    it('waits for the opening delay when the active trigger unmounts', async () => {
      const [showFirst, setShowFirst] = createSignal(true);

      function Test(props: { showFirst: boolean }) {
        return (
          <Tooltip.Provider delay={100} timeout={400}>
            <Tooltip.Root>
              <Show when={props.showFirst}>
                <Tooltip.Trigger>One</Tooltip.Trigger>
              </Show>
            </Tooltip.Root>
            <Tooltip.Root>
              <Tooltip.Trigger>Two</Tooltip.Trigger>
            </Tooltip.Root>
          </Tooltip.Provider>
        );
      }

      render(() => <Test showFirst={showFirst()} />);
      await hover('One');
      await tick(100);
      expect(screen.getByRole('button', { name: 'One' })).toHaveAttribute('data-popup-open');

      setShowFirst(false);
      flush();
      expect(screen.queryByRole('button', { name: 'One' })).toBe(null);
      const second = screen.getByRole('button', { name: 'Two' });
      await hover('Two');
      await tick(99);
      expect(second).not.toHaveAttribute('data-popup-open');
      await tick(1);
      expect(second).toHaveAttribute('data-popup-open');
    });

    it.each([
      { name: 'opens immediately', elapsed: 399, instant: true },
      { name: 'waits for the delay', elapsed: 400, instant: false },
    ])('$name $elapsed ms after the last closed tooltip unmounts', async ({ elapsed, instant }) => {
      const [names, setNames] = createSignal(['One', 'Two']);
      render(() => <GroupedTooltips names={names()} />);

      await hover('One');
      await tick(100);
      expect(screen.getByText('Content One')).toBeInTheDocument();
      await unhover('One');
      await tick(0);
      expect(screen.queryByText('Content One')).toBe(null);

      setNames(['Two']);
      flush();
      await tick(elapsed);
      await hover('Two');
      await tick(0);
      expect(screen.queryByText('Content Two') !== null).toBe(instant);
      await tick(100);
      expect(screen.getByText('Content Two')).toBeInTheDocument();
    });

    it('marks a tooltip opened from an adjacent one as instant until the group resets in Strict Mode', async () => {
      // Solid: no Strict Mode; the same sequence runs once.
      render(() => <GroupedTooltips names={['One', 'Two']} />);

      await hover('One');
      await tick(100);
      expect(screen.getByTestId('popup-One')).not.toHaveAttribute('data-instant');

      await unhover('One');
      await hover('Two');
      await tick(0);
      expect(screen.getByTestId('popup-Two')).toHaveAttribute('data-instant', 'delay');

      await unhover('Two');
      await tick(400);

      await hover('Two');
      await tick(100);
      expect(screen.getByTestId('popup-Two')).not.toHaveAttribute('data-instant');
    });

    it('requires the full delay again once the timeout elapses', async () => {
      render(() => <TwoTooltips timeout={400} />);

      const first = screen.getByRole('button', { name: 'One' });
      const second = screen.getByRole('button', { name: 'Two' });

      fireEvent.mouseEnter(first);
      fireEvent.mouseMove(first);
      await flushMicrotasks();
      await tick(100);

      expect(screen.queryByText('Content One')).not.toBe(null);

      fireEvent.mouseLeave(first);
      await flushMicrotasks();
      await tick(400);

      fireEvent.mouseEnter(second);
      fireEvent.mouseMove(second);
      await flushMicrotasks();

      expect(screen.queryByText('Content Two')).toBe(null);

      await tick(100);

      expect(screen.queryByText('Content Two')).not.toBe(null);
    });
  });
});
