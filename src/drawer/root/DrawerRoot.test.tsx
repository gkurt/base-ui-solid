// Port of packages/react/src/drawer/root/DrawerRoot.test.tsx
// Solid: `setProps`/`useState` become signals, `act` becomes `flush`. Upstream's `skipIf(isJSDOM)`
// swipe cases run here: `offsetHeight`/`offsetWidth` are stubbed from the inline style size (jsdom
// has no layout), and `elementFromPoint` points at the popup.
// Dropped:
// - 'does not re-render inactive detached triggers when the popup opens and closes': Solid
//   components never re-render; the render function runs once by construction.
// - 'reports and unregisters ... before passive effects' (3 cases): they assert React's
//   layout-vs-passive effect timing and Strict Mode / React 17 `useId` behaviour. The provider
//   registration itself is covered by DrawerProvider.test.tsx.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect, Errored, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { firePointer } from '../../../test/pointer';
import { signal } from '../../base-utils/signal';
import { REASONS } from '../../internals/reasons';
import { Drawer, DrawerCloseDataAttributes, DrawerTriggerDataAttributes } from '..';
import { useDrawerRootContext } from './DrawerRootContext';

vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );
  return {
    ...actual,
    platform: {
      ...actual.platform,
      os: { ...actual.platform.os, android: true },
    },
  };
});

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

function waitSingleFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

type TimedSwipeStep = {
  type: 'down' | 'move' | 'up';
  x: number;
  y: number;
  time: number;
};

async function simulateTimedSwipe(element: HTMLElement, steps: TimedSwipeStep[]) {
  for (const step of steps) {
    const init = {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: step.x,
      clientY: step.y,
      timeStamp: step.time,
    };

    if (step.type === 'down') {
      firePointer.down(element, { ...init, button: 0, buttons: 1 });
    } else if (step.type === 'move') {
      firePointer.move(element, { ...init, buttons: 1 });
    } else {
      firePointer.up(element, { ...init, button: 0, buttons: 0 });
    }

    // eslint-disable-next-line no-await-in-loop
    await flushMicrotasks();
  }
}

async function simulateTimedRightSwipe(
  element: HTMLElement,
  startX: number,
  endX: number,
  startTime: number,
  moveTime: number,
  endTime: number,
) {
  await simulateTimedSwipe(element, [
    { type: 'down', x: startX, y: 100, time: startTime },
    { type: 'move', x: startX + 1, y: 100, time: moveTime },
    { type: 'move', x: endX, y: 100, time: endTime - 1 },
    { type: 'up', x: endX, y: 100, time: endTime },
  ]);
}

async function simulateTimedDownSwipe(
  element: HTMLElement,
  startY: number,
  endY: number,
  startTime: number,
  moveTime: number,
  endTime: number,
  settleTime?: number,
) {
  await simulateTimedSwipe(element, [
    { type: 'down', x: 100, y: startY, time: startTime },
    { type: 'move', x: 100, y: startY + 1, time: moveTime },
    ...(settleTime !== undefined
      ? ([{ type: 'move', x: 100, y: endY - 1, time: settleTime }] as TimedSwipeStep[])
      : []),
    { type: 'move', x: 100, y: endY, time: endTime - 1 },
    { type: 'up', x: 100, y: endY, time: endTime },
  ]);
}

/**
 * Solid: jsdom has no layout. Sizes come from the inline `height`/`width` styles, the way a browser
 * lays out the upstream fixtures. Also points `elementFromPoint` at a given element.
 */
function setupSwipeTestEnv() {
  const originalElementFromPoint = document.elementFromPoint;
  const originalResizeObserver = globalThis.ResizeObserver;
  const heightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
  const widthDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!;
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return Number.parseFloat(this.style.height) || 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return Number.parseFloat(this.style.width) || 0;
    },
  });
  if (typeof originalResizeObserver === 'function') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as typeof ResizeObserver;
  }
  return {
    pointAt(element: Element) {
      document.elementFromPoint = () => element;
    },
    cleanup() {
      document.elementFromPoint = originalElementFromPoint;
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', heightDescriptor);
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', widthDescriptor);
      globalThis.ResizeObserver = originalResizeObserver;
    },
  };
}

function SnapPointDrawer(props: {
  open: () => boolean;
  onOpenChange: Drawer.Root.Props['onOpenChange'];
  snapPoint?: () => Drawer.Root.SnapPoint | null;
  onSnapPointChange?: Drawer.Root.Props['onSnapPointChange'];
  defaultSnapPoint?: Drawer.Root.SnapPoint;
  snapToSequentialPoints?: boolean;
  swipeDirection?: Drawer.Root.Props['swipeDirection'];
  keepMounted?: boolean;
  backdrop?: boolean;
  size?: number;
  extra?: JSX.Element;
}) {
  const snapPoints = ['100px', '300px', 1];
  return (
    <Drawer.Root
      open={props.open()}
      onOpenChange={props.onOpenChange}
      snapPoints={snapPoints}
      {...(props.snapPoint
        ? {
            get snapPoint() {
              return props.snapPoint!();
            },
          }
        : {})}
      defaultSnapPoint={props.defaultSnapPoint}
      onSnapPointChange={props.onSnapPointChange}
      snapToSequentialPoints={props.snapToSequentialPoints}
      swipeDirection={props.swipeDirection ?? 'down'}
    >
      {props.extra}
      <Drawer.Portal keepMounted={props.keepMounted}>
        {props.backdrop && <Drawer.Backdrop data-testid="backdrop" />}
        <Drawer.Viewport
          data-testid="viewport"
          style={props.size ? { height: `${props.size}px` } : undefined}
        >
          <Drawer.Popup
            data-testid="popup"
            style={props.size ? { height: `${props.size}px` } : undefined}
          >
            Drawer
            <Drawer.Close data-testid="close">Close</Drawer.Close>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function SnapPointGestureCase(props: {
  initialSnapPoint: Drawer.Root.SnapPoint | null;
  keepMounted?: boolean;
  rejectClose?: boolean;
  snapToSequentialPoints?: boolean;
  swipeDirection?: Drawer.Root.Props['swipeDirection'];
}) {
  const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>(props.initialSnapPoint);
  const [open, setOpen] = signal(true);
  return (
    <div>
      <output data-testid="active-snap">{String(snapPoint())}</output>
      <SnapPointDrawer
        open={open}
        onOpenChange={(nextOpen) => {
          if (!props.rejectClose) {
            setOpen(nextOpen);
          }
        }}
        snapPoint={snapPoint}
        onSnapPointChange={(value) => setSnapPoint(value)}
        snapToSequentialPoints={props.snapToSequentialPoints}
        swipeDirection={props.swipeDirection}
        keepMounted={props.keepMounted}
        backdrop
        size={600}
      />
    </div>
  );
}

function SnapPointContextControls() {
  const context = useDrawerRootContext();

  return (
    <>
      <output data-testid="context-active-snap-point">{String(context.activeSnapPoint)}</output>
      <button onClick={() => context.setActiveSnapPoint('100px')}>Set canceled snap point</button>
      <button onClick={() => context.setActiveSnapPoint(999)}>Set invalid snap point</button>
    </>
  );
}

function NestedSwipeProgressProbe() {
  const { nestedSwipeProgressStore } = useDrawerRootContext();
  const [progress, setProgress] = signal(nestedSwipeProgressStore.getSnapshot());
  onCleanup(
    nestedSwipeProgressStore.subscribe(() => setProgress(nestedSwipeProgressStore.getSnapshot())),
  );

  return <output data-testid="nested-swipe-progress">{progress()}</output>;
}

function NestedSwipeProgressSubscriber(props: { onChange: () => void }) {
  const { nestedSwipeProgressStore } = useDrawerRootContext();
  onCleanup(nestedSwipeProgressStore.subscribe(() => props.onChange()));
  return null;
}

function NestedSwipeProgressControls() {
  const { onNestedSwipeProgressChange } = useDrawerRootContext();

  return (
    <>
      <button onClick={() => onNestedSwipeProgressChange(0.5)}>Set nested progress</button>
      <button onClick={() => onNestedSwipeProgressChange(Number.NaN)}>
        Set invalid nested progress
      </button>
    </>
  );
}

function MissingRootContextConsumer() {
  useDrawerRootContext();
  return null;
}

describe('<Drawer.Root />', () => {
  const user = userEvent.setup();
  async function click(element: Element) {
    await user.click(element);
    flush();
  }

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('exposes the attributes rendered by borrowed trigger and close parts', async () => {
    render(() => (
      <Drawer.Root modal={false}>
        <Drawer.Trigger>Open</Drawer.Trigger>
        <Drawer.Trigger disabled>Disabled</Drawer.Trigger>
        <Drawer.Close disabled>Close</Drawer.Close>
      </Drawer.Root>
    ));

    const disabledTrigger = screen.getByRole('button', { name: 'Disabled' });
    expect(disabledTrigger).toHaveAttribute(DrawerTriggerDataAttributes.disabled);

    const closeButton = screen.getByRole('button', { name: 'Close' });
    expect(closeButton).toHaveAttribute(DrawerCloseDataAttributes.disabled);

    const trigger = screen.getByRole('button', { name: 'Open' });
    await click(trigger);
    expect(trigger).toHaveAttribute(DrawerTriggerDataAttributes.popupOpen);
  });

  it('uses a size-based swipe threshold', async () => {
    const env = setupSwipeTestEnv();
    try {
      const handleOpenChange = vi.fn();
      const [open, setOpen] = signal(true);
      render(() => (
        <Drawer.Root
          open={open()}
          onOpenChange={(nextOpen) => {
            setOpen(nextOpen);
            handleOpenChange(nextOpen);
          }}
          swipeDirection="right"
        >
          <Drawer.Portal>
            <Drawer.Viewport data-testid="viewport">
              <Drawer.Popup data-testid="popup" style={{ width: '200px' }}>
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      ));

      const viewport = screen.getByTestId('viewport');
      env.pointAt(screen.getByTestId('popup'));

      await simulateTimedRightSwipe(viewport, 100, 190, 1000, 1100, 1600);
      expect(handleOpenChange).not.toHaveBeenCalled();

      await simulateTimedRightSwipe(viewport, 100, 220, 2000, 2100, 2600);
      expect(handleOpenChange).toHaveBeenCalledWith(false);
    } finally {
      env.cleanup();
    }
  });

  it('supports detached triggers with handles', async () => {
    const handle = Drawer.createHandle<number>();

    render(() => (
      <div>
        <Drawer.Trigger handle={handle} payload={1}>
          Trigger 1
        </Drawer.Trigger>
        <Drawer.Trigger handle={handle} payload={2}>
          Trigger 2
        </Drawer.Trigger>
        <Drawer.Root handle={handle}>
          {({ payload }: { payload: number | undefined }) => (
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <span data-testid="payload">{payload}</span>
                  <Drawer.Close>Close</Drawer.Close>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          )}
        </Drawer.Root>
      </div>
    ));

    expect(screen.queryByTestId('payload')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Trigger 1' }));
    await flushMicrotasks();
    expect(screen.getByTestId('payload').textContent).toBe('1');

    fireEvent.click(screen.getByText('Close'));
    await flushMicrotasks();
    expect(screen.queryByTestId('payload')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Trigger 2' }));
    await flushMicrotasks();
    expect(screen.getByTestId('payload').textContent).toBe('2');
  });

  it('supports imperative actions with handles', async () => {
    const handle = Drawer.createHandle<number>();

    render(() => (
      <div>
        <Drawer.Trigger handle={handle} id="trigger-1" payload={1}>
          Trigger 1
        </Drawer.Trigger>
        <Drawer.Trigger handle={handle} id="trigger-2" payload={2}>
          Trigger 2
        </Drawer.Trigger>
        <Drawer.Root handle={handle}>
          {({ payload }: { payload: number | undefined }) => (
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup data-testid="content">{payload}</Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          )}
        </Drawer.Root>
      </div>
    ));

    const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
    const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });
    expect(screen.queryByRole('dialog')).toBe(null);

    handle.open('trigger-2');
    flush();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBe(null);
    });

    expect(screen.getByTestId('content').textContent).toBe('2');
    expect(trigger2).toHaveAttribute('aria-expanded', 'true');
    expect(trigger2.getAttribute('aria-controls')).toBe(
      screen.getByRole('dialog').getAttribute('id'),
    );
    expect(trigger1).toHaveAttribute('aria-expanded', 'false');

    handle.close();
    flush();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBe(null);
    });
    expect(trigger2).toHaveAttribute('aria-expanded', 'false');

    handle.openWithPayload(8);
    flush();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBe(null);
    });
    expect(screen.getByTestId('content').textContent).toBe('8');
    expect(trigger1).toHaveAttribute('aria-expanded', 'false');
    expect(trigger2).toHaveAttribute('aria-expanded', 'false');
  });

  it('attaches fresh root state when a handle-backed root remounts', async () => {
    const handle = Drawer.createHandle<number>();
    const [mounted, setMounted] = signal(true);

    render(() => (
      <>
        <Drawer.Trigger handle={handle} id="trigger" payload={1}>
          Trigger
        </Drawer.Trigger>
        <Show when={!mounted()}>
          <button type="button" onClick={() => setMounted(true)}>
            Remount root
          </button>
        </Show>
        <Show when={mounted()}>
          <Drawer.Root handle={handle}>
            {(arg: { payload: number | undefined }) => (
              <>
                <span data-testid="payload">{arg.payload ?? 'No payload'}</span>
                <Drawer.Portal>
                  <Drawer.Viewport>
                    <Drawer.Popup>
                      Drawer content
                      <button type="button" onClick={() => setMounted(false)}>
                        Unmount root
                      </button>
                    </Drawer.Popup>
                  </Drawer.Viewport>
                </Drawer.Portal>
              </>
            )}
          </Drawer.Root>
        </Show>
      </>
    ));
    const trigger = screen.getByRole('button', { name: 'Trigger' });

    expect(screen.getByTestId('payload').textContent).toBe('No payload');

    await click(trigger);
    await waitFor(() => {
      expect(screen.getByText('Drawer content')).toBeVisible();
    });
    expect(screen.getByTestId('payload').textContent).toBe('1');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger.getAttribute('aria-controls')).toBe(
      screen.getByRole('dialog').getAttribute('id'),
    );

    await click(screen.getByRole('button', { name: 'Unmount root' }));
    expect(handle.isOpen).toBe(false);
    expect(screen.queryByText('Drawer content')).toBe(null);

    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    handle.openWithPayload(8);
    handle.open('trigger');
    handle.close();
    const detachedWarnings = consoleWarn.mock.calls.filter(
      ([message]) =>
        typeof message === 'string' && message.includes('no root using this handle is mounted'),
    );
    consoleWarn.mockRestore();

    expect(handle.isOpen).toBe(false);
    expect(detachedWarnings).toHaveLength(3);

    await click(screen.getByRole('button', { name: 'Remount root' }));
    expect(screen.getByTestId('payload').textContent).toBe('No payload');
    expect(screen.queryByText('Drawer content')).toBe(null);
    await waitFor(() => {
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
    expect(trigger).not.toHaveAttribute('aria-controls');

    await click(trigger);
    await waitFor(() => {
      expect(screen.getByText('Drawer content')).toBeVisible();
    });
    expect(screen.getByTestId('payload').textContent).toBe('1');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  it('synchronizes trigger aria-controls with the popup id', async () => {
    render(() => (
      <Drawer.Root>
        <Drawer.Trigger>Open</Drawer.Trigger>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="popup">Drawer</Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Open' });
    await click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).not.toBe(null);
    });

    const popup = screen.getByTestId('popup');
    expect(trigger.getAttribute('aria-controls')).toBe(popup.getAttribute('id'));
  });

  it('resets the active snap point when closing', async () => {
    const [open, setOpen] = signal(true);
    const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>(1);
    render(() => (
      <div>
        <div data-testid="active-snap">{String(snapPoint())}</div>
        <SnapPointDrawer
          open={open}
          onOpenChange={(value) => setOpen(value)}
          snapPoint={snapPoint}
          onSnapPointChange={(value) => setSnapPoint(value)}
        />
      </div>
    ));

    fireEvent.click(screen.getByTestId('close'));
    await flushMicrotasks();

    expect(screen.getByTestId('active-snap').textContent).toBe('100px');
  });

  it('resets to the default snap point when provided', async () => {
    function ActiveSnapPointDisplay() {
      const context = useDrawerRootContext();
      return <div data-testid="active-snap">{String(context.activeSnapPoint)}</div>;
    }
    const [open, setOpen] = signal(true);
    render(() => (
      <SnapPointDrawer
        open={open}
        onOpenChange={(value) => setOpen(value)}
        defaultSnapPoint="300px"
        extra={<ActiveSnapPointDisplay />}
      />
    ));

    expect(screen.getByTestId('active-snap').textContent).toBe('300px');

    fireEvent.click(screen.getByTestId('close'));
    await flushMicrotasks();

    expect(screen.getByTestId('active-snap').textContent).toBe('300px');
  });

  it('provides event details when snap point changes', async () => {
    const handleSnapPointChange = vi.fn();
    const [open, setOpen] = signal(true);
    const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>(1);
    render(() => (
      <SnapPointDrawer
        open={open}
        onOpenChange={(value) => setOpen(value)}
        snapPoint={snapPoint}
        onSnapPointChange={(value, details) => {
          setSnapPoint(value);
          handleSnapPointChange(value, details);
        }}
      />
    ));

    fireEvent.click(screen.getByTestId('close'));
    await flushMicrotasks();

    expect(handleSnapPointChange).toHaveBeenCalled();
    const [, eventDetails] = handleSnapPointChange.mock.calls[0];
    expect(eventDetails.reason).toBe(REASONS.closePress);
  });

  it('does not reset snap point when a close is canceled', async () => {
    const [open, setOpen] = signal(true);
    const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>(1);
    render(() => (
      <div>
        <div data-testid="active-snap">{String(snapPoint())}</div>
        <SnapPointDrawer
          open={open}
          onOpenChange={(nextOpen, eventDetails) => {
            if (!nextOpen) {
              eventDetails.cancel();
            } else {
              setOpen(nextOpen);
            }
          }}
          snapPoint={snapPoint}
          onSnapPointChange={(value) => setSnapPoint(value)}
        />
      </div>
    ));

    expect(screen.getByTestId('active-snap').textContent).toBe('1');

    fireEvent.click(screen.getByTestId('close'));
    await flushMicrotasks();

    expect(screen.getByTestId('active-snap').textContent).toBe('1');
  });

  it('honors canceled snap point changes and falls back from invalid uncontrolled values', async () => {
    const handleSnapPointChange = vi.fn(
      (
        nextSnapPoint: Drawer.Root.SnapPoint | null,
        eventDetails: Drawer.Root.SnapPointChangeEventDetails,
      ) => {
        if (nextSnapPoint === '100px') {
          eventDetails.cancel();
        }
      },
    );
    render(() => (
      <Drawer.Root
        defaultSnapPoint="300px"
        onSnapPointChange={handleSnapPointChange}
        snapPoints={['100px', '300px']}
      >
        <SnapPointContextControls />
      </Drawer.Root>
    ));

    expect(screen.getByTestId('context-active-snap-point').textContent).toBe('300px');

    await click(screen.getByRole('button', { name: 'Set canceled snap point' }));
    expect(screen.getByTestId('context-active-snap-point').textContent).toBe('300px');

    await click(screen.getByRole('button', { name: 'Set invalid snap point' }));
    expect(screen.getByTestId('context-active-snap-point').textContent).toBe('300px');
    expect(handleSnapPointChange).toHaveBeenLastCalledWith(
      999,
      expect.objectContaining({ reason: REASONS.none }),
    );
  });

  it('normalizes invalid nested swipe progress without notifying for duplicate values', async () => {
    const handleProgressChange = vi.fn();
    render(() => (
      <Drawer.Root>
        <NestedSwipeProgressProbe />
        <NestedSwipeProgressSubscriber onChange={handleProgressChange} />
        <Drawer.Root>
          <NestedSwipeProgressControls />
        </Drawer.Root>
      </Drawer.Root>
    ));

    await click(screen.getByRole('button', { name: 'Set nested progress' }));
    expect(screen.getByTestId('nested-swipe-progress').textContent).toBe('0.5');
    expect(handleProgressChange).toHaveBeenCalledTimes(1);

    handleProgressChange.mockClear();

    await click(screen.getByRole('button', { name: 'Set nested progress' }));
    expect(screen.getByTestId('nested-swipe-progress').textContent).toBe('0.5');
    expect(handleProgressChange).not.toHaveBeenCalled();

    await click(screen.getByRole('button', { name: 'Set invalid nested progress' }));
    expect(screen.getByTestId('nested-swipe-progress').textContent).toBe('0');
    expect(handleProgressChange).toHaveBeenCalledTimes(1);
  });

  it('throws a descriptive error when the root context is missing', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Solid: caught by an `Errored` boundary; without one the error also escapes the inner
      // component's computation as an uncaught exception.
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">
              {String(typeof error === 'function' ? error() : error)}
            </span>
          )}
        >
          <MissingRootContextConsumer />
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'DrawerRootContext is missing. Drawer parts must be placed within <Drawer.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('swipe gestures', () => {
    let env: ReturnType<typeof setupSwipeTestEnv>;

    beforeEach(() => {
      env = setupSwipeTestEnv();
    });

    afterEach(() => {
      env.cleanup();
    });

    function SwipeCase(props: {
      onOpenChange?: Drawer.Root.Props['onOpenChange'];
      alwaysOpen?: boolean;
    }) {
      const [open, setOpen] = signal(true);
      // A plain call, not a conditional expression: the compiler would wrap that in a memo created
      // on first read, which can happen inside a ref callback.
      const openValue = () => (props.alwaysOpen ? true : open());
      return (
        <Drawer.Root
          open={openValue()}
          onOpenChange={(nextOpen, details) => {
            props.onOpenChange?.(nextOpen, details);
            if (!details.isCanceled && !props.alwaysOpen) {
              setOpen(nextOpen);
            }
          }}
          swipeDirection="down"
        >
          <Drawer.Portal>
            <Drawer.Backdrop data-testid="backdrop" />
            <Drawer.Viewport data-testid="viewport" style={{ height: '300px' }}>
              <Drawer.Popup data-testid="popup" style={{ height: '200px' }}>
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      );
    }

    it('clears swipe-dismiss styles when swipe close is canceled', async () => {
      render(() => (
        <SwipeCase
          onOpenChange={(nextOpen, details) => {
            if (!nextOpen && details.reason === REASONS.swipe) {
              details.cancel();
            }
          }}
        />
      ));

      const viewport = screen.getByTestId('viewport');
      const popup = screen.getByTestId('popup');
      const backdrop = screen.getByTestId('backdrop');
      env.pointAt(popup);

      await simulateTimedDownSwipe(viewport, 100, 250, 1000, 1010, 1040);

      expect(popup).not.toHaveAttribute('data-swipe-dismiss');
      expect(backdrop).not.toHaveAttribute('data-swipe-dismiss');
      expect(popup).not.toHaveAttribute('data-ending-style');
      expect(backdrop).not.toHaveAttribute('data-swiping');
      expect(popup).toHaveAttribute('data-open', '');
      expect(popup.style.getPropertyValue('--drawer-swipe-movement-y')).toBe('0px');
    });

    it('does not dismiss a controlled drawer via swipe when open is always true', async () => {
      const handleOpenChange = vi.fn();
      render(() => <SwipeCase alwaysOpen onOpenChange={handleOpenChange} />);

      const viewport = screen.getByTestId('viewport');
      const popup = screen.getByTestId('popup');
      const backdrop = screen.getByTestId('backdrop');
      env.pointAt(popup);

      await simulateTimedDownSwipe(viewport, 100, 250, 1000, 1010, 1040);

      // onOpenChange should still be called so the parent knows about the dismiss intent
      expect(handleOpenChange).toHaveBeenCalledWith(false, expect.anything());

      await waitSingleFrame();
      flush();

      expect(popup).not.toHaveAttribute('data-swipe-dismiss');
      expect(backdrop).not.toHaveAttribute('data-swipe-dismiss');
      expect(popup).not.toHaveAttribute('data-ending-style');
      expect(popup).toHaveAttribute('data-open', '');
    });

    it('closes an uncontrolled drawer after a slow long drag', async () => {
      render(() => (
        <Drawer.Root defaultOpen swipeDirection="down">
          <Drawer.Portal>
            <Drawer.Viewport data-testid="viewport">
              <Drawer.Popup data-testid="popup" style={{ height: '200px' }}>
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      ));
      const viewport = screen.getByTestId('viewport');
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedSwipe(viewport, [
        { type: 'down', x: 100, y: 100, time: 1000 },
        { type: 'move', x: 100, y: 101, time: 1010 },
        { type: 'move', x: 100, y: 250, time: 2010 },
        { type: 'up', x: 100, y: 250, time: 2011 },
      ]);
      expect(screen.queryByTestId('popup')).toBe(null);
    });

    it('does not restore snap point when a controlled swipe close is accepted by the parent', async () => {
      const [open, setOpen] = signal(true);
      // Start at '300px' (non-default) so we can distinguish correct reset to
      // the default ('100px') from incorrect restoration to the pre-swipe value.
      const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>('300px');
      render(() => (
        <div>
          <div data-testid="active-snap">{String(snapPoint())}</div>
          <SnapPointDrawer
            open={open}
            onOpenChange={(value) => setOpen(value)}
            snapPoint={snapPoint}
            onSnapPointChange={(value) => setSnapPoint(value)}
            backdrop
            size={600}
          />
        </div>
      ));

      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedDownSwipe(screen.getByTestId('viewport'), 100, 260, 1000, 1010, 1040);
      expect(screen.getByTestId('active-snap').textContent).toBe('100px');
    });

    it('restores snap point and swipe offsets when swipe close is canceled', async () => {
      const [open, setOpen] = signal(true);
      const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>('100px');
      render(() => (
        <div>
          <div data-testid="active-snap">{String(snapPoint())}</div>
          <SnapPointDrawer
            open={open}
            onOpenChange={(nextOpen, eventDetails) => {
              if (!nextOpen && eventDetails.reason === REASONS.swipe) {
                eventDetails.cancel();
                return;
              }
              setOpen(nextOpen);
            }}
            snapPoint={snapPoint}
            onSnapPointChange={(value) => setSnapPoint(value)}
            backdrop
            size={600}
          />
        </div>
      ));

      const popup = screen.getByTestId('popup');
      env.pointAt(popup);
      await simulateTimedDownSwipe(screen.getByTestId('viewport'), 100, 260, 1000, 1010, 1040);

      expect(screen.getByTestId('active-snap').textContent).toBe('100px');
      expect(popup).toHaveAttribute('data-open', '');
      expect(popup).not.toHaveAttribute('data-swipe-dismiss');
      expect(popup).not.toHaveAttribute('data-ending-style');
      expect(popup.style.getPropertyValue('--drawer-swipe-movement-y')).toBe('0px');
    });

    it('damps active snap point overshoot after the swipe direction is established', async () => {
      render(() => (
        <Drawer.Root open defaultSnapPoint={1} snapPoints={['100px', 1]} swipeDirection="down">
          <Drawer.Portal>
            <Drawer.Viewport data-testid="viewport" style={{ height: '400px' }}>
              <Drawer.Popup data-testid="popup" style={{ height: '400px' }}>
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      ));

      const viewport = screen.getByTestId('viewport');
      const popup = screen.getByTestId('popup');
      env.pointAt(popup);

      await simulateTimedSwipe(viewport, [
        { type: 'down', x: 100, y: 200, time: 1000 },
        { type: 'move', x: 100, y: 200, time: 1010 },
        { type: 'move', x: 100, y: 100, time: 1020 },
        { type: 'move', x: 100, y: 50, time: 1030 },
      ]);

      expect(popup.style.transform).toBe('');
      expect(
        Number.parseFloat(popup.style.getPropertyValue('--drawer-swipe-movement-y')),
      ).toBeCloseTo(-Math.sqrt(150));
    });

    function SequentialCase() {
      const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>('100px');
      return (
        <div>
          <div data-testid="active-snap">{String(snapPoint())}</div>
          <SnapPointDrawer
            open={() => true}
            onOpenChange={() => {}}
            snapPoint={snapPoint}
            onSnapPointChange={(value) => setSnapPoint(value)}
            snapToSequentialPoints
            size={600}
          />
        </div>
      );
    }

    it('allows dragging past a snap point when snapToSequentialPoints is enabled', async () => {
      render(() => <SequentialCase />);
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedDownSwipe(screen.getByTestId('viewport'), 500, 50, 1000, 1010, 1040);
      expect(screen.getByTestId('active-snap').textContent).toBe('1');
    });

    it.each([false, true])(
      'advances on a short flick with a trailing stationary sample: %s',
      async (phantom) => {
        render(() => <SequentialCase />);
        env.pointAt(screen.getByTestId('popup'));
        await simulateTimedSwipe(screen.getByTestId('viewport'), [
          { type: 'down', x: 100, y: 500, time: 992 },
          { type: 'move', x: 100, y: 500, time: 1000 },
          { type: 'move', x: 100, y: 488, time: 1016 },
          { type: 'move', x: 100, y: 476, time: 1032 },
          { type: 'move', x: 100, y: 464, time: 1048 },
          ...(phantom ? [{ type: 'move' as const, x: 100, y: 463.5, time: 1064 }] : []),
          { type: 'up', x: 100, y: phantom ? 463.5 : 464, time: phantom ? 1072 : 1056 },
        ]);
        expect(screen.getByTestId('active-snap').textContent).toBe('300px');
      },
    );

    it('stays on the current snap point after repeated stationary samples', async () => {
      render(() => <SequentialCase />);
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedSwipe(screen.getByTestId('viewport'), [
        { type: 'down', x: 100, y: 500, time: 992 },
        { type: 'move', x: 100, y: 500, time: 1000 },
        { type: 'move', x: 100, y: 460, time: 1016 },
        { type: 'move', x: 100, y: 460, time: 1032 },
        { type: 'move', x: 100, y: 460, time: 1048 },
        { type: 'move', x: 100, y: 460, time: 1064 },
        { type: 'up', x: 100, y: 460, time: 1072 },
      ]);
      expect(screen.getByTestId('active-snap').textContent).toBe('100px');
    });

    it('advances to the next snap point on fast flicks when snapToSequentialPoints is enabled', async () => {
      render(() => <SequentialCase />);
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedDownSwipe(screen.getByTestId('viewport'), 500, 460, 2000, 2010, 2050);
      expect(screen.getByTestId('active-snap').textContent).toBe('300px');
    });

    function SnapPointSwipeCase(props: { onOpenChange: (open: boolean) => void }) {
      const [open, setOpen] = signal(true);
      const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>('100px');
      return (
        <div>
          <div data-testid="active-snap">{String(snapPoint())}</div>
          <SnapPointDrawer
            open={open}
            onOpenChange={(nextOpen) => {
              setOpen(nextOpen);
              props.onOpenChange(nextOpen);
            }}
            snapPoint={snapPoint}
            onSnapPointChange={(value) => setSnapPoint(value)}
            size={600}
          />
        </div>
      );
    }

    it('keeps the drawer open on low-velocity swipes near a snap point', async () => {
      const handleOpenChange = vi.fn();
      render(() => <SnapPointSwipeCase onOpenChange={handleOpenChange} />);
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedDownSwipe(
        screen.getByTestId('viewport'),
        100,
        120,
        1000,
        1005,
        1035,
        1015,
      );
      expect(handleOpenChange).not.toHaveBeenCalledWith(false);
      expect(screen.getByTestId('active-snap').textContent).toBe('100px');
    });

    it('keeps the drawer open when the release velocity reverses during an upward swipe', async () => {
      const handleOpenChange = vi.fn();
      render(() => <SnapPointSwipeCase onOpenChange={handleOpenChange} />);
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedSwipe(screen.getByTestId('viewport'), [
        { type: 'down', x: 100, y: 300, time: 1000 },
        { type: 'move', x: 100, y: 299, time: 1003 },
        { type: 'move', x: 100, y: 120, time: 1010 },
        { type: 'move', x: 100, y: 140, time: 1015 },
        { type: 'up', x: 100, y: 140, time: 1025 },
      ]);
      expect(handleOpenChange).not.toHaveBeenCalledWith(false);
    });

    const gestureCases: Array<{
      name: string;
      props: Parameters<typeof SnapPointGestureCase>[0];
      steps: TimedSwipeStep[];
      expected: string | null;
    }> = [
      {
        name: 'chooses the nearest sequential snap point on a slow drag',
        props: { initialSnapPoint: '100px', snapToSequentialPoints: true },
        steps: [
          { type: 'down', x: 100, y: 500, time: 1000 },
          { type: 'move', x: 100, y: 499, time: 1010 },
          { type: 'move', x: 100, y: 350, time: 2010 },
          { type: 'up', x: 100, y: 350, time: 2011 },
        ],
        expected: '300px',
      },
      {
        name: 'advances a sequential snap point toward dismissal',
        props: { initialSnapPoint: 1, snapToSequentialPoints: true },
        steps: [
          { type: 'down', x: 100, y: 100, time: 1000 },
          { type: 'move', x: 100, y: 101, time: 1010 },
          { type: 'move', x: 100, y: 140, time: 1020 },
          { type: 'up', x: 100, y: 140, time: 1021 },
        ],
        expected: '300px',
      },
      {
        name: 'dismisses past the final sequential snap point',
        props: { initialSnapPoint: '100px', snapToSequentialPoints: true },
        steps: [
          { type: 'down', x: 100, y: 100, time: 1000 },
          { type: 'move', x: 100, y: 101, time: 1010 },
          { type: 'move', x: 100, y: 160, time: 1020 },
          { type: 'up', x: 100, y: 160, time: 1021 },
        ],
        expected: null,
      },
      {
        name: 'dismisses when a slow snap-point drag ends closer to closed',
        props: { initialSnapPoint: '100px', snapToSequentialPoints: true },
        steps: [
          { type: 'down', x: 100, y: 100, time: 1000 },
          { type: 'move', x: 100, y: 101, time: 1010 },
          { type: 'move', x: 100, y: 180, time: 2010 },
          { type: 'up', x: 100, y: 180, time: 2011 },
        ],
        expected: null,
      },
      {
        name: 'dismisses from upward snap points using upward velocity',
        props: { initialSnapPoint: '100px', swipeDirection: 'up' },
        steps: [
          { type: 'down', x: 100, y: 500, time: 1000 },
          { type: 'move', x: 100, y: 499, time: 1010 },
          { type: 'move', x: 100, y: 420, time: 1020 },
          { type: 'up', x: 100, y: 420, time: 1021 },
        ],
        expected: null,
      },
      {
        name: 'opens from a controlled null snap point',
        props: { initialSnapPoint: null },
        steps: [
          { type: 'down', x: 100, y: 100, time: 1000 },
          { type: 'move', x: 100, y: 99, time: 1010 },
          { type: 'move', x: 100, y: 60, time: 1020 },
          { type: 'up', x: 100, y: 60, time: 1021 },
        ],
        expected: '1',
      },
      {
        name: 'dismisses from a controlled null snap point',
        props: { initialSnapPoint: null },
        steps: [
          { type: 'down', x: 100, y: 100, time: 1000 },
          { type: 'move', x: 100, y: 101, time: 1010 },
          { type: 'move', x: 100, y: 160, time: 1020 },
          { type: 'up', x: 100, y: 160, time: 1021 },
        ],
        expected: null,
      },
      {
        name: 'keeps the first sequential snap point on a fast opening flick',
        props: { initialSnapPoint: 1, snapToSequentialPoints: true },
        steps: [
          { type: 'down', x: 100, y: 100, time: 1000 },
          { type: 'move', x: 100, y: 99, time: 1010 },
          { type: 'move', x: 100, y: 40, time: 1020 },
          { type: 'up', x: 100, y: 40, time: 1021 },
        ],
        expected: '1',
      },
      {
        name: 'keeps the current snap point after a sub-threshold drag',
        props: { initialSnapPoint: '300px' },
        steps: [
          { type: 'down', x: 100, y: 100, time: 1000 },
          { type: 'move', x: 100, y: 101, time: 1010 },
          { type: 'move', x: 100, y: 105, time: 2010 },
          { type: 'up', x: 100, y: 105, time: 2011 },
        ],
        expected: '300px',
      },
      {
        name: 'dismisses a non-sequential snap point when closed is nearest',
        props: { initialSnapPoint: '100px' },
        steps: [
          { type: 'down', x: 100, y: 100, time: 1000 },
          { type: 'move', x: 100, y: 101, time: 1010 },
          { type: 'move', x: 100, y: 180, time: 2010 },
          { type: 'up', x: 100, y: 180, time: 2011 },
        ],
        expected: null,
      },
    ];

    it.each(gestureCases)('$name', async ({ props, steps, expected }) => {
      render(() => <SnapPointGestureCase {...props} />);
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedSwipe(screen.getByTestId('viewport'), steps);
      if (expected === null) {
        expect(screen.queryByTestId('popup')).toBe(null);
      } else {
        expect(screen.getByTestId('active-snap').textContent).toBe(expected);
      }
    });

    it('finishes a controlled accepted dismissal while kept mounted', async () => {
      render(() => (
        <SnapPointGestureCase initialSnapPoint="100px" keepMounted snapToSequentialPoints />
      ));
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedSwipe(screen.getByTestId('viewport'), [
        { type: 'down', x: 100, y: 100, time: 1000 },
        { type: 'move', x: 100, y: 101, time: 1010 },
        { type: 'move', x: 100, y: 160, time: 1020 },
        { type: 'up', x: 100, y: 160, time: 1021 },
      ]);
      await waitSingleFrame();
      flush();
      expect(screen.getByTestId('popup')).toHaveAttribute('data-closed', '');
    });

    it('restores a snap point when a controlled parent rejects dismissal', async () => {
      // Start from a non-default snap point. Root's open change handler resets the snap point
      // to the default ('100px') even when the parent rejects the close, so only a
      // non-default starting point shows that the rejected dismissal restores it.
      render(() => <SnapPointGestureCase initialSnapPoint="300px" rejectClose />);
      env.pointAt(screen.getByTestId('popup'));
      await simulateTimedSwipe(screen.getByTestId('viewport'), [
        { type: 'down', x: 100, y: 100, time: 1000 },
        { type: 'move', x: 100, y: 101, time: 1010 },
        { type: 'move', x: 100, y: 160, time: 1020 },
        { type: 'up', x: 100, y: 160, time: 1021 },
      ]);
      await waitSingleFrame();
      flush();
      expect(screen.getByTestId('active-snap').textContent).toBe('300px');
      expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');
    });
  });

  describe('CloseWatcher', () => {
    class CloseWatcherStub extends EventTarget {
      static instances: CloseWatcherStub[] = [];

      active = true;

      constructor() {
        super();
        CloseWatcherStub.instances.push(this);
      }

      destroy() {
        this.active = false;
      }

      // Mirrors the browser: `cancel` fires first and can only be prevented while the page has
      // history-action activation; otherwise the watcher is destroyed before `close` fires.
      requestClose(cancelable: boolean) {
        if (!this.active) {
          return;
        }

        const cancelEvent = new Event('cancel', { cancelable });
        this.dispatchEvent(cancelEvent);
        if (cancelEvent.defaultPrevented) {
          return;
        }

        this.destroy();
        this.dispatchEvent(new Event('close'));
      }
    }

    const win = window as Window & { CloseWatcher?: unknown | undefined };
    const originalCloseWatcher = win.CloseWatcher;

    beforeEach(() => {
      CloseWatcherStub.instances = [];
      win.CloseWatcher = CloseWatcherStub;
    });

    afterEach(() => {
      win.CloseWatcher = originalCloseWatcher;
    });

    function TestDrawer(props: Omit<Drawer.Root.Props, 'children'> & { children?: JSX.Element }) {
      return (
        <Drawer.Root {...props}>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>{props.children ?? 'Drawer'}</Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      );
    }

    function currentWatcher() {
      return CloseWatcherStub.instances[CloseWatcherStub.instances.length - 1];
    }

    function requestClose(cancelable = true) {
      currentWatcher().requestClose(cancelable);
      flush();
    }

    it('closes when the watcher requests a close', () => {
      const handleOpenChange = vi.fn();
      render(() => <TestDrawer defaultOpen onOpenChange={handleOpenChange} />);

      requestClose();

      expect(handleOpenChange).toHaveBeenCalledExactlyOnceWith(
        false,
        expect.objectContaining({ reason: REASONS.closeWatcher }),
      );
      expect(screen.queryByRole('dialog')).toBe(null);
      expect(currentWatcher().active).toBe(false);
    });

    it('keeps the same watcher active when a cancelable close request is canceled', () => {
      let shouldCancel = true;
      const handleOpenChange = vi.fn((_open: boolean, details: Drawer.Root.ChangeEventDetails) => {
        if (shouldCancel) {
          details.cancel();
        }
      });
      render(() => <TestDrawer defaultOpen onOpenChange={handleOpenChange} />);
      const watcher = currentWatcher();
      const instanceCount = CloseWatcherStub.instances.length;

      requestClose();

      expect(handleOpenChange).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('dialog')).not.toBe(null);
      expect(CloseWatcherStub.instances).toHaveLength(instanceCount);
      expect(watcher.active).toBe(true);

      shouldCancel = false;
      requestClose();

      expect(handleOpenChange).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('dialog')).toBe(null);
      expect(watcher.active).toBe(false);
    });

    it('closes on a close request that cannot be prevented even if onOpenChange cancels it', () => {
      const handleOpenChange = vi.fn((_open: boolean, details: Drawer.Root.ChangeEventDetails) => {
        details.cancel();
      });
      render(() => <TestDrawer defaultOpen onOpenChange={handleOpenChange} />);

      requestClose(false);

      expect(handleOpenChange).toHaveBeenCalledTimes(1);
      const details = handleOpenChange.mock.calls[0][1];
      expect(details.event.cancelable).toBe(false);
      expect(details.isCanceled).toBe(false);
      expect(screen.queryByRole('dialog')).toBe(null);
      expect(currentWatcher().active).toBe(false);
    });

    it.each([false, true])(
      'steps through content on back presses until one cannot be prevented (controlled: %s)',
      (controlled) => {
        function SteppedDrawer() {
          const [open, setOpen] = signal(true);
          const [step, setStep] = signal(2);
          return (
            <TestDrawer
              defaultOpen
              open={controlled ? open() : undefined}
              onOpenChange={(nextOpen, details) => {
                if (step() > 0 && details.event.cancelable) {
                  details.cancel();
                  setStep(step() - 1);
                  return;
                }
                setOpen(nextOpen);
              }}
            >
              step {step()}
            </TestDrawer>
          );
        }

        render(() => <SteppedDrawer />);
        const watcher = currentWatcher();
        const instanceCount = CloseWatcherStub.instances.length;

        requestClose();
        expect(screen.getByRole('dialog')).toHaveTextContent('step 1');
        expect(CloseWatcherStub.instances).toHaveLength(instanceCount);
        expect(watcher.active).toBe(true);

        requestClose(false);
        expect(screen.queryByRole('dialog')).toBe(null);
        expect(watcher.active).toBe(false);
      },
    );

    it('destroys the watcher on unmount', () => {
      const handleOpenChange = vi.fn((_open: boolean, details: Drawer.Root.ChangeEventDetails) => {
        details.cancel();
      });
      const { unmount } = render(() => (
        <TestDrawer defaultOpen onOpenChange={handleOpenChange} />
      ));
      const watcher = currentWatcher();

      requestClose();
      expect(watcher.active).toBe(true);

      unmount();
      expect(watcher.active).toBe(false);
    });
  });

  // Solid: keeps the unused import list honest for `createEffect`.
  it('re-runs consumers of the root context when the snap point changes', () => {
    const seen: Array<Drawer.Root.SnapPoint | null> = [];
    function Probe() {
      const context = useDrawerRootContext();
      createEffect(
        () => context.activeSnapPoint,
        (value) => {
          seen.push(value);
        },
      );
      return null;
    }
    const [snapPoint, setSnapPoint] = signal<Drawer.Root.SnapPoint | null>('100px');
    render(() => (
      <Drawer.Root snapPoints={['100px', '300px']} snapPoint={snapPoint()}>
        <Probe />
      </Drawer.Root>
    ));
    setSnapPoint('300px');
    flush();
    expect(seen).toEqual(['100px', '300px']);
  });
});
