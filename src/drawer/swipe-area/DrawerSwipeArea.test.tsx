// Port of packages/react/src/drawer/swipe-area/DrawerSwipeArea.test.tsx
// Solid: `setProps` becomes signals, `act` becomes `flush`. Touch points are plain objects (jsdom
// has no `Touch`), and sizes jsdom can't lay out are defined from refs as upstream does.
// Upstream's other `skipIf(isJSDOM)` cases run here with stand-ins: `emulateScrollContainer` gives
// scroll containers browser geometry (the flick cases), popup heights are defined from refs, and a
// stubbed `getAnimations` stands in for the CSS exit animation in the re-grab case.
// Dropped:
// - 'cancels an active opening gesture when the swipe area becomes disabled': its phase assertion
//   checks React's layout-vs-passive effect timing; the rest of the case is kept below.
// - 'registers the swipe area once a generated id becomes available' (React 17 `useId` fallback,
//   which resolves the id in an effect; Solid's `createUniqueId` is available at setup).
// - 'suppresses a trusted release click that arrives without a preceding pointerdown': needs
//   trusted input from `vitest/browser`, whose dispatch runs a microtask checkpoint after each
//   listener; jsdom can only dispatch untrusted events, without those checkpoints.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { firePointer } from '../../../test/pointer';
import { signal } from '../../base-utils/signal';
import { Drawer } from '..';
import { useDialogRootContext } from '../../dialog/root/DialogRootContext';
import type { DialogStore } from '../../dialog/store/DialogStore';
import { describeConformance } from '../../../test/describeConformance';

const useIdMockState = vi.hoisted(() => ({ returnUndefined: false }));
const eventUtilsMockState = vi.hoisted(() => ({ forceVirtualClick: false }));

vi.mock('../../base-utils/useId', async () => {
  const actual =
    await vi.importActual<typeof import('../../base-utils/useId')>('../../base-utils/useId');
  return {
    ...actual,
    useId(...args: Parameters<typeof actual.useId>) {
      const id = actual.useId(...args);
      return useIdMockState.returnUndefined ? () => undefined : id;
    },
  };
});

vi.mock('../../utils/popups/event', async () => {
  const actual = await vi.importActual<typeof import('../../utils/popups/event')>(
    '../../utils/popups/event',
  );
  return {
    ...actual,
    isVirtualClick(...args: Parameters<typeof actual.isVirtualClick>) {
      return eventUtilsMockState.forceVirtualClick || actual.isVirtualClick(...args);
    },
  };
});

type Point = {
  x: number;
  y: number;
};

type SwipeContext = {
  nextTimeStamp: () => number;
};

type SwipeOptions = {
  beforeRelease?: (context: SwipeContext) => Promise<unknown> | unknown;
  input?: 'pointer' | 'touch';
  pointerType?: 'mouse' | 'pen' | 'touch';
  timeStepMs?: number;
  startTimeMs?: number;
};

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

function createTouch(target: EventTarget, point: { clientX: number; clientY: number }) {
  return { identifier: 1, target, ...point } as unknown as Touch;
}

function dispatchTouchPointerEvent(
  element: Element,
  type: string,
  point: { clientX: number; clientY: number },
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerType: { value: 'touch' },
    pointerId: { value: 1 },
    button: { value: 0 },
    buttons: { value: type === 'pointerup' || type === 'pointercancel' ? 0 : 1 },
    clientX: { value: point.clientX },
    clientY: { value: point.clientY },
  });
  element.dispatchEvent(event);
  flush();
}

async function swipe(element: HTMLElement, start: Point, end: Point, options: SwipeOptions = {}) {
  const stepX = start.x + (end.x === start.x ? 0 : Math.sign(end.x - start.x));
  const stepY = start.y + (end.y === start.y ? 0 : Math.sign(end.y - start.y));
  const {
    beforeRelease,
    input = 'pointer',
    pointerType = 'mouse',
    timeStepMs = 16,
    startTimeMs = 1,
  } = options;
  let timeStamp = startTimeMs;
  const swipeContext: SwipeContext = {
    nextTimeStamp: () => {
      timeStamp += timeStepMs;
      return timeStamp;
    },
  };

  if (input === 'touch') {
    fireEvent.touchStart(element, {
      touches: [createTouch(element, { clientX: start.x, clientY: start.y })],
    });
    await flushMicrotasks();
    fireEvent.touchMove(element, {
      touches: [createTouch(element, { clientX: stepX, clientY: stepY })],
    });
    await flushMicrotasks();
    fireEvent.touchMove(element, {
      touches: [createTouch(element, { clientX: end.x, clientY: end.y })],
    });
    await flushMicrotasks();
    if (beforeRelease) {
      await beforeRelease({
        nextTimeStamp: () => {
          throw new Error('swipe(): `nextTimeStamp` is unavailable for touch input');
        },
      });
      await flushMicrotasks();
    }
    fireEvent.touchEnd(element, {
      changedTouches: [createTouch(element, { clientX: end.x, clientY: end.y })],
    });
    await flushMicrotasks();
    return;
  }

  firePointer.down(element, {
    button: 0,
    buttons: 1,
    pointerId: 1,
    clientX: start.x,
    clientY: start.y,
    pointerType,
    timeStamp,
  });
  await flushMicrotasks();

  timeStamp += timeStepMs;
  firePointer.move(element, {
    pointerId: 1,
    clientX: stepX,
    clientY: stepY,
    buttons: 1,
    pointerType,
    timeStamp,
  });
  await flushMicrotasks();

  timeStamp += timeStepMs;
  firePointer.move(element, {
    pointerId: 1,
    clientX: end.x,
    clientY: end.y,
    buttons: 1,
    pointerType,
    timeStamp,
  });
  await flushMicrotasks();

  if (beforeRelease) {
    await beforeRelease(swipeContext);
    await flushMicrotasks();
  }

  timeStamp += timeStepMs;
  firePointer.up(element, {
    pointerId: 1,
    clientX: end.x,
    clientY: end.y,
    pointerType,
    timeStamp,
  });
  await flushMicrotasks();
}

async function dispatchTimedTouch(
  target: Element,
  type: 'touchstart' | 'touchmove' | 'touchend',
  point: { clientX: number; clientY: number },
  timeStamp: number,
) {
  const touch = { identifier: 1, target, ...point };
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    touches: { value: type === 'touchend' ? [] : [touch] },
    changedTouches: { value: [touch] },
    timeStamp: { value: timeStamp },
  });
  target.dispatchEvent(event);
  await flushMicrotasks();
}

/**
 * jsdom has no layout or scrolling. Gives a scroll container the geometry a browser lays out for
 * its inline sizes: integer `client*`/`scroll*` sizes, and a scroll position clamped to the
 * unrounded scroll range, negative when the scroll origin sits on the right (RTL, or a reversed
 * LTR row). CSS `zoom` is not modelled.
 */
function emulateScrollContainer(
  element: HTMLElement,
  geometry: {
    width: number;
    height: number;
    contentWidth?: number;
    contentHeight?: number;
    originOnRight?: boolean;
  },
) {
  const { width, height, contentWidth = width, contentHeight = height, originOnRight } = geometry;
  const rangeX = Math.max(0, contentWidth - width);
  const rangeY = Math.max(0, contentHeight - height);
  let scrollLeft = 0;
  let scrollTop = 0;
  Object.defineProperties(element, {
    clientWidth: { configurable: true, value: Math.round(width) },
    clientHeight: { configurable: true, value: Math.round(height) },
    scrollWidth: { configurable: true, value: Math.round(Math.max(width, contentWidth)) },
    scrollHeight: { configurable: true, value: Math.round(Math.max(height, contentHeight)) },
    scrollLeft: {
      configurable: true,
      get: () => scrollLeft,
      set: (value: number) => {
        scrollLeft = originOnRight
          ? Math.min(0, Math.max(-rangeX, value))
          : Math.min(rangeX, Math.max(0, value));
      },
    },
    scrollTop: {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = Math.min(rangeY, Math.max(0, value));
      },
    },
  });
}

function nextMacrotask() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

// A real outside press always begins with a `pointerdown`; the swipe-open guard relies on that
// fresh press to distinguish a deliberate dismissal from the `click` synthesized by the gesture's
// own `pointerup`.
function pressOutside(target: Element = document.body) {
  fireEvent.pointerDown(target, { button: 0, buttons: 1, pointerType: 'mouse' });
  fireEvent.pointerUp(target, { button: 0, buttons: 0, pointerType: 'mouse' });
  fireEvent.click(target);
}

function pressOutsideTouch(target: Element = document.body) {
  const touch = createTouch(target, { clientX: 0, clientY: 0 });
  fireEvent.pointerDown(target, { button: 0, buttons: 1, pointerId: 1, pointerType: 'touch' });
  fireEvent.touchStart(target, { touches: [touch] });
  fireEvent.touchEnd(target, { changedTouches: [touch], touches: [] });
  fireEvent.pointerUp(target, { button: 0, buttons: 0, pointerId: 1, pointerType: 'touch' });
  fireEvent.click(target);
}

function swipeUp(element: HTMLElement, startY: number, endY: number, options?: SwipeOptions) {
  return swipe(element, { x: 10, y: startY }, { x: 10, y: endY }, options);
}

function swipeLeft(element: HTMLElement, startX: number, endX: number, options?: SwipeOptions) {
  return swipe(element, { x: startX, y: 10 }, { x: endX, y: 10 }, options);
}

function defineSize(element: HTMLElement | null, size: { height?: number; width?: number }) {
  if (!element) {
    return;
  }
  if (size.height !== undefined) {
    Object.defineProperty(element, 'offsetHeight', { configurable: true, value: size.height });
  }
  if (size.width !== undefined) {
    Object.defineProperty(element, 'offsetWidth', { configurable: true, value: size.width });
  }
}

function StoreProbe(props: { storeRef: { current: DialogStore<unknown> | null } }) {
  props.storeRef.current = useDialogRootContext();
  return null;
}

function SwipeOpenDrawer(props: { modal?: boolean; before?: boolean }) {
  return (
    <>
      {props.before && <button type="button">Outside</button>}
      <Drawer.Root modal={props.modal}>
        <Drawer.SwipeArea data-testid="swipe-area" />
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="popup" initialFocus={props.before ? false : undefined}>
              Drawer
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}

function mouseDrag(swipeArea: HTMLElement, points: Array<{ y: number; buttons?: number }>) {
  fireEvent.pointerDown(swipeArea, {
    button: 0,
    buttons: 1,
    pointerId: 1,
    clientX: 10,
    clientY: 120,
    pointerType: 'mouse',
  });
  for (const point of points) {
    fireEvent.pointerMove(swipeArea, {
      pointerId: 1,
      clientX: 10,
      clientY: point.y,
      buttons: point.buttons ?? 1,
      pointerType: 'mouse',
    });
  }
}

describe('<Drawer.SwipeArea />', () => {
  describeConformance((props) => <Drawer.SwipeArea {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) =>
      render(() => (
        <Drawer.Root>{node()}</Drawer.Root>
      )),
  }));

  it('opens the drawer when swiped in the open direction', async () => {
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    expect(swipeArea).toHaveAttribute('data-closed', '');

    await swipeUp(swipeArea, 120, 40);

    expect(swipeArea).toHaveAttribute('data-open', '');
  });

  it('does not open when the swipe direction never locks to the open direction', async () => {
    const handleOpenChange = vi.fn();

    render(() => (
      <Drawer.Root onOpenChange={handleOpenChange}>
        <Drawer.SwipeArea data-testid="swipe-area" />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    await swipe(swipeArea, { x: 10, y: 120 }, { x: 70, y: 118 });

    expect(swipeArea).toHaveAttribute('data-closed', '');
    expect(handleOpenChange).not.toHaveBeenCalled();
  });

  it('prevents default pointer down for non-touch swipes', () => {
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" />
      </Drawer.Root>
    ));

    const notCancelled = fireEvent.pointerDown(screen.getByTestId('swipe-area'), {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 10,
      clientY: 120,
      pointerType: 'mouse',
    });

    expect(notCancelled).toBe(false);
  });

  it('does not open the drawer when disabled', async () => {
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" disabled />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    await swipeUp(swipeArea, 120, 40);

    expect(swipeArea).toHaveAttribute('data-closed', '');
  });

  it('respects custom swipeDirection', async () => {
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" swipeDirection="left" />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    await swipeLeft(swipeArea, 120, 40);

    expect(swipeArea).toHaveAttribute('data-open', '');
  });

  it('synchronizes overshoot styles across the popup, backdrop, and provider indent', async () => {
    render(() => (
      <Drawer.Provider>
        <Drawer.Indent data-testid="indent" />
        <Drawer.Root>
          <Drawer.SwipeArea data-testid="swipe-area" swipeDirection="left" />
          <Drawer.Portal>
            <Drawer.Backdrop data-testid="backdrop" />
            <Drawer.Viewport>
              <Drawer.Popup
                data-testid="popup"
                ref={(element: HTMLDivElement) => defineSize(element, { height: 100, width: 100 })}
              >
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      </Drawer.Provider>
    ));

    const swipeArea = screen.getByTestId('swipe-area');
    const indent = screen.getByTestId('indent');

    await swipeLeft(swipeArea, 200, -50, {
      async beforeRelease({ nextTimeStamp }) {
        const popup = screen.getByTestId('popup');
        const backdrop = screen.getByTestId('backdrop');

        expect(
          Number.parseFloat(popup.style.getPropertyValue('--drawer-swipe-movement-x')),
        ).toBeCloseTo(-Math.sqrt(150));
        expect(popup.style.getPropertyValue('--drawer-swipe-movement-y')).toBe('0px');
        expect(popup.style.transition).toBe('none');
        expect(backdrop).toHaveAttribute('data-swiping', '');
        expect(backdrop.style.getPropertyValue('--drawer-height')).toBe('100px');
        expect(indent.style.getPropertyValue('--drawer-swipe-progress')).toBe('1');
        expect(indent.style.getPropertyValue('--drawer-height')).toBe('100px');

        firePointer.move(swipeArea, {
          buttons: 1,
          pointerId: 1,
          clientX: 200,
          clientY: 0,
          pointerType: 'mouse',
          timeStamp: nextTimeStamp(),
        });
        await flushMicrotasks();
        expect(indent.style.getPropertyValue('--drawer-swipe-progress')).toBe('0');
        expect(indent.style.getPropertyValue('--drawer-height')).toBe('');

        firePointer.move(swipeArea, {
          buttons: 1,
          pointerId: 1,
          clientX: -50,
          clientY: 0,
          pointerType: 'mouse',
          timeStamp: nextTimeStamp(),
        });
        await flushMicrotasks();
      },
    });

    expect(screen.getByTestId('backdrop')).not.toHaveAttribute('data-swiping');
    expect(screen.getByTestId('backdrop').style.getPropertyValue('--drawer-swipe-progress')).toBe(
      '0',
    );
    expect(indent.style.getPropertyValue('--drawer-swipe-progress')).toBe('0');
    expect(indent.style.getPropertyValue('--drawer-height')).toBe('');
  });

  it('opens from the rendered transform distance in either horizontal direction', async () => {
    render(() => (
      <Drawer.Root swipeDirection="left">
        <Drawer.SwipeArea data-testid="swipe-area" swipeDirection="right" />
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup
              data-testid="popup"
              style={{ transform: 'matrix(1, 0, 0, 1, 60, 0)' }}
              ref={(element: HTMLDivElement) => defineSize(element, { width: 100 })}
            >
              Drawer
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    await swipe(
      screen.getByTestId('swipe-area'),
      { x: 0, y: 10 },
      { x: 40, y: 10 },
      {
        beforeRelease() {
          expect(
            Number.parseFloat(
              screen.getByTestId('popup').style.getPropertyValue('--drawer-swipe-movement-x'),
            ),
          ).toBeCloseTo(-20);
        },
      },
    );

    expect(screen.getByTestId('swipe-area')).toHaveAttribute('data-open', '');
  });

  it('omits frontmost height when an opening drawer has no measured height', async () => {
    render(() => (
      <Drawer.Provider>
        <Drawer.Indent data-testid="indent" />
        <Drawer.Root>
          <Drawer.SwipeArea data-testid="swipe-area" swipeDirection="left" />
          <Drawer.Portal>
            <Drawer.Backdrop data-testid="backdrop" />
            <Drawer.Viewport>
              <Drawer.Popup
                ref={(element: HTMLDivElement) => defineSize(element, { height: 0, width: 100 })}
              >
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      </Drawer.Provider>
    ));

    await swipeLeft(screen.getByTestId('swipe-area'), 100, 40, {
      beforeRelease() {
        expect(screen.getByTestId('backdrop').style.getPropertyValue('--drawer-height')).toBe('');
        expect(screen.getByTestId('indent').style.getPropertyValue('--drawer-height')).toBe('');
      },
    });
  });

  it('does not apply or close swipe state when a controlled parent rejects opening', async () => {
    const handleOpenChange = vi.fn();
    render(() => (
      <Drawer.Root open={false} onOpenChange={handleOpenChange}>
        <Drawer.SwipeArea data-testid="swipe-area" />
        <Drawer.Portal keepMounted>
          <Drawer.Viewport>
            <Drawer.Popup
              data-testid="popup"
              ref={(element: HTMLDivElement) => defineSize(element, { height: 100 })}
            >
              Drawer
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    await swipeUp(screen.getByTestId('swipe-area'), 120, 110, {
      startTimeMs: 1000,
      timeStepMs: 1000,
    });

    expect(handleOpenChange).toHaveBeenCalledWith(true, expect.anything());
    expect(handleOpenChange).not.toHaveBeenCalledWith(false, expect.anything());
    expect(screen.getByTestId('popup')).not.toHaveAttribute('data-swiping');
    expect(screen.getByTestId('popup').style.getPropertyValue('--drawer-swipe-movement-y')).toBe(
      '0px',
    );
  });

  it('cancels an active opening gesture when the swipe area becomes disabled', async () => {
    const [disabled, setDisabled] = signal(false);
    render(() => (
      <Drawer.Provider>
        <Drawer.Root>
          <Drawer.SwipeArea data-testid="swipe-area" disabled={disabled()} />
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup
                data-testid="popup"
                ref={(element: HTMLDivElement) => defineSize(element, { height: 100 })}
              >
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      </Drawer.Provider>
    ));
    const swipeArea = screen.getByTestId('swipe-area');

    fireEvent.pointerDown(swipeArea, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 0,
      clientY: 100,
      pointerType: 'mouse',
    });
    fireEvent.pointerMove(swipeArea, {
      buttons: 1,
      pointerId: 1,
      clientX: 0,
      clientY: 99,
      pointerType: 'mouse',
    });
    fireEvent.pointerMove(swipeArea, {
      buttons: 1,
      pointerId: 1,
      clientX: 0,
      clientY: 60,
      pointerType: 'mouse',
    });
    await flushMicrotasks();
    expect(screen.getByTestId('popup')).toHaveAttribute('data-swiping', '');

    setDisabled(true);
    flush();
    expect(screen.getByTestId('popup')).not.toHaveAttribute('data-swiping');
    expect(swipeArea).toHaveAttribute('data-disabled', '');

    pressOutside();

    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });

  it('keeps the drawer open when the release click follows a mid-gesture disable', async () => {
    const [disabled, setDisabled] = signal(false);
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" disabled={disabled()} />
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="popup">Drawer</Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));
    const swipeArea = screen.getByTestId('swipe-area');

    fireEvent.pointerDown(swipeArea, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 0,
      clientY: 100,
      pointerType: 'mouse',
    });
    fireEvent.pointerMove(swipeArea, {
      buttons: 1,
      pointerId: 1,
      clientX: 0,
      clientY: 99,
      pointerType: 'mouse',
    });
    fireEvent.pointerMove(swipeArea, {
      buttons: 1,
      pointerId: 1,
      clientX: 0,
      clientY: 40,
      pointerType: 'mouse',
    });
    await flushMicrotasks();
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');

    setDisabled(true);
    flush();

    // The pointer is still down when `disabled` flips, so the gesture's eventual release
    // synthesizes a click with no fresh `pointerdown`. It must not dismiss the drawer the
    // gesture just opened.
    const releaseClick = new MouseEvent('click', { bubbles: true, detail: 1 });
    Object.defineProperty(releaseClick, 'pointerType', { value: 'mouse' });
    fireEvent(document.body, releaseClick);

    await nextMacrotask();
    flush();

    expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');

    pressOutside();

    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });

  it('does not prevent a non-cancelable pointer start', async () => {
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" />
      </Drawer.Root>
    ));

    const event = new Event('pointerdown', { bubbles: true, cancelable: false });
    Object.defineProperties(event, {
      pointerType: { value: 'mouse' },
      pointerId: { value: 1 },
      button: { value: 0 },
      buttons: { value: 1 },
      clientX: { value: 0 },
      clientY: { value: 0 },
    });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

    const dispatched = screen.getByTestId('swipe-area').dispatchEvent(event);
    await flushMicrotasks();
    expect(dispatched).toBe(true);
    expect(event.defaultPrevented).toBe(false);
    expect(preventDefaultSpy).not.toHaveBeenCalled();

    fireEvent.pointerCancel(screen.getByTestId('swipe-area'), {
      pointerType: 'mouse',
      pointerId: 1,
    });
    await flushMicrotasks();
  });

  it('ignores compatibility touch pointer gestures with real displacement', async () => {
    const handleOpenChange = vi.fn();
    render(() => (
      <Drawer.Root onOpenChange={handleOpenChange}>
        <Drawer.SwipeArea data-testid="swipe-area" />
      </Drawer.Root>
    ));
    const swipeArea = screen.getByTestId('swipe-area');

    dispatchTouchPointerEvent(swipeArea, 'pointerdown', { clientX: 0, clientY: 120 });
    dispatchTouchPointerEvent(swipeArea, 'pointermove', { clientX: 0, clientY: 40 });
    dispatchTouchPointerEvent(swipeArea, 'pointerup', { clientX: 0, clientY: 40 });
    dispatchTouchPointerEvent(swipeArea, 'pointercancel', { clientX: 0, clientY: 40 });
    await flushMicrotasks();
    expect(handleOpenChange).not.toHaveBeenCalled();

    fireEvent.pointerDown(swipeArea, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 10,
      clientY: 120,
      pointerType: 'mouse',
    });
    fireEvent.pointerCancel(swipeArea, {
      pointerId: 1,
      clientX: 10,
      clientY: 120,
      pointerType: 'mouse',
    });

    expect(swipeArea).toHaveAttribute('data-closed', '');
    expect(swipeArea).not.toHaveAttribute('data-swiping');
  });

  it('works before a generated swipe area id is available', async () => {
    useIdMockState.returnUndefined = true;

    try {
      render(() => (
        <Drawer.Root>
          <Drawer.SwipeArea data-testid="swipe-area" />
        </Drawer.Root>
      ));
      const swipeArea = screen.getByTestId('swipe-area');

      expect(swipeArea).not.toHaveAttribute('id');
      await swipeUp(swipeArea, 120, 40);
      expect(swipeArea).toHaveAttribute('data-open', '');
    } finally {
      useIdMockState.returnUndefined = false;
    }
  });

  it('follows a swipe area id change', () => {
    const storeRef: { current: DialogStore<unknown> | null } = { current: null };
    const [id, setId] = signal('first');

    render(() => (
      <Drawer.Root>
        <StoreProbe storeRef={storeRef} />
        <Drawer.SwipeArea data-testid="swipe-area" id={id()} />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');
    expect(storeRef.current!.context.triggerElements.getById('first')).toBe(swipeArea);

    setId('second');
    flush();

    expect(storeRef.current!.context.triggerElements.getById('first')).toBeUndefined();
    expect(storeRef.current!.context.triggerElements.getById('second')).toBe(swipeArea);
    expect(storeRef.current!.context.triggerElements.size).toBe(1);
  });

  it('opens the drawer when swiped with touch events', async () => {
    render(() => <SwipeOpenDrawer />);

    const swipeArea = screen.getByTestId('swipe-area');

    await swipeUp(swipeArea, 120, 40, { input: 'touch' });

    expect(swipeArea).toHaveAttribute('data-open', '');
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');
  });

  it('applies data-swiping during an active swipe gesture', async () => {
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    await swipeUp(swipeArea, 120, 40, {
      beforeRelease() {
        expect(swipeArea).toHaveAttribute('data-swiping', '');
      },
    });

    expect(swipeArea).not.toHaveAttribute('data-swiping');
  });

  it.each([
    ['a mouse', pressOutside],
    ['a touch', pressOutsideTouch],
  ])(
    're-enables outside press dismissal for %s outside press after opening by swipe',
    async (_name, press) => {
      render(() => <SwipeOpenDrawer />);

      const swipeArea = screen.getByTestId('swipe-area');

      await swipeUp(swipeArea, 120, 40, { input: 'touch' });

      expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');

      await nextMacrotask();
      flush();

      press();

      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      expect(swipeArea).toHaveAttribute('data-closed', '');
    },
  );

  it.each([
    { input: 'pointer' as const, pointerType: 'mouse' as const },
    { input: 'pointer' as const, pointerType: 'pen' as const },
    { input: 'touch' as const, pointerType: 'touch' as const },
  ])(
    'does not dismiss from the $pointerType/$input click synthesized by the swipe-open release',
    async ({ input, pointerType }) => {
      render(() => <SwipeOpenDrawer />);

      const swipeArea = screen.getByTestId('swipe-area');

      await swipeUp(swipeArea, 120, 40, { input, pointerType });

      expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');

      await nextMacrotask();
      flush();

      // Trailing synthesized click with no preceding fresh pointerdown.
      const releaseClick = new MouseEvent('click', { bubbles: true, detail: 1 });
      Object.defineProperty(releaseClick, 'pointerType', { value: pointerType });
      fireEvent(document.body, releaseClick);

      await nextMacrotask();
      flush();

      expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');
    },
  );

  it('allows a later click-only activation to dismiss after a swipe', async () => {
    const user = userEvent.setup();
    render(() => (
      <>
        <button type="button">Outside</button>
        <Drawer.Root modal={false}>
          <Drawer.SwipeArea data-testid="swipe-area" />
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup data-testid="popup" initialFocus={false}>
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      </>
    ));

    const outside = screen.getByRole('button', { name: 'Outside' });
    outside.focus();

    await swipeUp(screen.getByTestId('swipe-area'), 120, 40);
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');
    expect(outside).toHaveFocus();

    await user.keyboard('{Enter}');
    flush();

    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });

  it('allows a later pointerless virtual click to dismiss when the release has no click', async () => {
    render(() => <SwipeOpenDrawer modal={false} before />);

    await swipeUp(screen.getByTestId('swipe-area'), 120, 40, { input: 'touch' });
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');

    eventUtilsMockState.forceVirtualClick = true;
    try {
      const virtualClick = new MouseEvent('click', { bubbles: true, detail: 1 });
      Object.defineProperty(virtualClick, 'pointerType', { value: '' });
      fireEvent(screen.getByRole('button', { name: 'Outside' }), virtualClick);
    } finally {
      eventUtilsMockState.forceVirtualClick = false;
    }

    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });

  it.each([false, true])(
    're-enables outside press dismissal after an interrupted swipe-open gesture (context menu: %s)',
    async (contextMenu) => {
      render(() => <SwipeOpenDrawer />);

      const swipeArea = screen.getByTestId('swipe-area');

      mouseDrag(swipeArea, [{ y: 119 }, { y: 80 }]);
      await flushMicrotasks();

      expect(screen.getByTestId('popup')).toHaveAttribute('data-open', '');
      expect(swipeArea).toHaveAttribute('data-open', '');

      fireEvent.pointerMove(swipeArea, {
        pointerId: 1,
        clientX: 10,
        clientY: 60,
        buttons: 2,
        pointerType: 'mouse',
      });
      await flushMicrotasks();

      if (contextMenu) {
        fireEvent.contextMenu(swipeArea, { button: 2, clientX: 10, clientY: 60 });
      }

      await nextMacrotask();
      flush();

      pressOutside();

      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      expect(swipeArea).toHaveAttribute('data-closed', '');
    },
  );

  it('uses a size-based swipe threshold by default', async () => {
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" />
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="popup" style={{ height: '200px' }}>
              Drawer
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');
    const slowSwipe = {
      // Step the gesture past the flick-velocity window (`MAX_RELEASE_VELOCITY_AGE_MS`, 80ms) so
      // distance decides the outcome. Expressed on the swipe's own timeline rather than a real
      // sleep, which previously cleared the threshold by a single millisecond.
      timeStepMs: 100,
      async beforeRelease() {
        const popup = await screen.findByTestId('popup');
        Object.defineProperty(popup, 'offsetHeight', { value: 200, configurable: true });
      },
    };

    await swipeUp(swipeArea, 200, 130, slowSwipe);

    expect(swipeArea).toHaveAttribute('data-closed', '');

    await swipeUp(swipeArea, 200, 80, slowSwipe);

    expect(swipeArea).toHaveAttribute('data-open', '');
  });

  it('keeps the swipe-area movement on the popup when re-grabbed during close', async () => {
    // Regression guard for the swipe-area re-grab flash. When the swipe area drives the open, the
    // popup's `--drawer-swipe-movement-*` are written imperatively by `applySwipeMovement`, but
    // the viewport's open-reset effect would otherwise zero them
    // (`resetSwipe` -> `syncDragStyles(false)`) on the same commit that flips `open` true,
    // flashing the popup fully open for a frame. The shared `swipeAreaActiveRef` must make the
    // viewport skip that reset while the swipe area owns the gesture.
    //
    // The flash only reproduces on a *re-grab*, i.e. when the popup is already mounted as the open
    // commit lands. A real exit animation keeps the popup mounted (`mounted` stays true) through
    // the close, so the re-grab below drives a fresh open while it is still in the DOM.
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

    try {
      render(() => (
        <div>
          <Drawer.Root>
            <Drawer.SwipeArea data-testid="swipe-area" />
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup
                  data-testid="popup"
                  style={{ height: '200px' }}
                  ref={(element: HTMLDivElement) => {
                    defineSize(element, { height: 200 });
                    // jsdom runs no CSS animations: stands in for upstream's 200ms
                    // `[data-ending-style]` exit animation.
                    (element as any).getAnimations = () =>
                      element.hasAttribute('data-ending-style')
                        ? [
                            {
                              finished: new Promise<void>((resolve) => {
                                setTimeout(resolve, 200);
                              }),
                            },
                          ]
                        : [];
                  }}
                >
                  <Drawer.Close>Close</Drawer.Close>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.Root>
        </div>
      ));

      const swipeArea = screen.getByTestId('swipe-area');

      await swipeUp(swipeArea, 220, 20);
      expect(swipeArea).toHaveAttribute('data-open', '');

      const popup = screen.getByTestId('popup');

      // Begin closing; the exit animation keeps the popup mounted while it plays.
      screen.getByRole('button', { name: 'Close' }).click();
      flush();
      await waitFor(() => {
        expect(popup).toHaveAttribute('data-ending-style');
      });

      // Re-grab while the popup is still mounted mid-exit. A single move that locks the direction,
      // re-opens the drawer, and writes the movement (200 - 80 = 120px of remaining travel) on the
      // commit that flips `open` back to true.
      fireEvent.pointerDown(swipeArea, {
        button: 0,
        buttons: 1,
        pointerId: 1,
        clientX: 10,
        clientY: 120,
        pointerType: 'mouse',
      });
      await flushMicrotasks();

      fireEvent.pointerMove(swipeArea, {
        pointerId: 1,
        clientX: 10,
        clientY: 40,
        buttons: 1,
        pointerType: 'mouse',
      });
      await flushMicrotasks();

      expect(swipeArea).toHaveAttribute('data-open', '');
      // The viewport's open-reset must not have clobbered the swipe area's value back to `0px`.
      expect(popup.style.getPropertyValue('--drawer-swipe-movement-y')).toBe('120px');
    } finally {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    }
  });

  it('opens on a quick flick whose only move is already released (buttons: 0)', async () => {
    render(() => <SwipeOpenDrawer />);

    const swipeArea = screen.getByTestId('swipe-area');

    firePointer.down(swipeArea, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 10,
      clientY: 120,
      pointerType: 'mouse',
      timeStamp: 1,
    });
    await flushMicrotasks();

    firePointer.move(swipeArea, {
      pointerId: 1,
      clientX: 10,
      clientY: 40,
      buttons: 0,
      pointerType: 'mouse',
      timeStamp: 16,
    });
    await flushMicrotasks();

    // No trailing `pointerup` follows; the released move must finish the gesture by itself.
    expect(swipeArea).toHaveAttribute('data-open', '');
    expect(swipeArea).not.toHaveAttribute('data-swiping');

    pressOutside();

    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });

  it('commits a released-move quick flick exactly once when a real pointerup trails it', async () => {
    const handleOpenChange = vi.fn();

    render(() => (
      <Drawer.Root onOpenChange={handleOpenChange}>
        <Drawer.SwipeArea data-testid="swipe-area" />
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="popup">Drawer</Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    firePointer.down(swipeArea, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 10,
      clientY: 120,
      pointerType: 'mouse',
      timeStamp: 1,
    });
    await flushMicrotasks();

    firePointer.move(swipeArea, {
      pointerId: 1,
      clientX: 10,
      clientY: 40,
      buttons: 0,
      pointerType: 'mouse',
      timeStamp: 16,
    });
    await flushMicrotasks();

    expect(swipeArea).toHaveAttribute('data-open', '');
    expect(handleOpenChange).toHaveBeenCalledTimes(1);
    expect(handleOpenChange.mock.calls[0][0]).toBe(true);

    firePointer.up(swipeArea, {
      pointerId: 1,
      clientX: 10,
      clientY: 40,
      buttons: 0,
      pointerType: 'mouse',
      timeStamp: 32,
    });
    await flushMicrotasks();

    expect(swipeArea).toHaveAttribute('data-open', '');
    expect(swipeArea).not.toHaveAttribute('data-swiping');
    expect(handleOpenChange).toHaveBeenCalledTimes(1);
  });

  it('opens on a quick flick that lands its whole travel in a single touch move', async () => {
    render(() => (
      <Drawer.Root>
        <Drawer.SwipeArea data-testid="swipe-area" />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    fireEvent.touchStart(swipeArea, {
      touches: [createTouch(swipeArea, { clientX: 10, clientY: 120 })],
    });
    await flushMicrotasks();

    fireEvent.touchMove(swipeArea, {
      touches: [createTouch(swipeArea, { clientX: 10, clientY: 40 })],
    });
    await flushMicrotasks();

    fireEvent.touchEnd(swipeArea, {
      changedTouches: [createTouch(swipeArea, { clientX: 10, clientY: 40 })],
    });
    await flushMicrotasks();

    expect(swipeArea).toHaveAttribute('data-open', '');
  });

  it.each([
    { name: 'cancelable', cancelable: true },
    { name: 'non-cancelable', cancelable: false },
  ])(
    'opens on a single $name touch move flick inside a cross-axis scroll container',
    async ({ cancelable }) => {
      render(() => (
        <Drawer.Root>
          <div data-testid="scroll" style={{ width: '200px', 'overflow-x': 'auto' }}>
            <div style={{ width: '1000px' }}>
              <Drawer.SwipeArea data-testid="swipe-area" style={{ height: '200px' }} />
            </div>
          </div>
        </Drawer.Root>
      ));

      const scroll = screen.getByTestId('scroll');
      const swipeArea = screen.getByTestId('swipe-area');
      emulateScrollContainer(scroll, { width: 200, height: 200, contentWidth: 1000 });

      expect(scroll.scrollWidth).toBeGreaterThan(scroll.clientWidth);

      fireEvent.touchStart(swipeArea, {
        touches: [createTouch(swipeArea, { clientX: 10, clientY: 120 })],
      });
      fireEvent.touchMove(swipeArea, {
        cancelable,
        touches: [createTouch(swipeArea, { clientX: 10, clientY: 40 })],
      });
      fireEvent.touchEnd(swipeArea, {
        changedTouches: [createTouch(swipeArea, { clientX: 10, clientY: 40 })],
      });
      await flushMicrotasks();

      expect(swipeArea).toHaveAttribute('data-open', '');
    },
  );

  it.each([
    { name: 'a cross-axis scroll container', axis: 'x' },
    { name: 'a scroll container at its edge', axis: 'y' },
  ])('keeps the velocity of a single touch move flick inside $name', async ({ axis }) => {
    const horizontal = axis === 'x';
    render(() => (
      <Drawer.Root>
        <div
          data-testid="scroll"
          style={
            horizontal
              ? { width: '200px', 'overflow-x': 'auto' }
              : { height: '200px', 'overflow-y': 'auto' }
          }
        >
          <div style={horizontal ? { width: '1000px' } : { height: '1000px' }}>
            <Drawer.SwipeArea
              data-testid="swipe-area"
              style={{ height: horizontal ? '200px' : '1000px' }}
            />
          </div>
        </div>
      </Drawer.Root>
    ));

    const scroll = screen.getByTestId('scroll');
    const swipeArea = screen.getByTestId('swipe-area');
    emulateScrollContainer(
      scroll,
      horizontal
        ? { width: 200, height: 200, contentWidth: 1000 }
        : { width: 320, height: 200, contentHeight: 1000 },
    );
    // Only the same-axis container can scroll to the edge the swipe leaves from.
    scroll.scrollTop = scroll.scrollHeight;
    expect(scroll.scrollTop > 0).toBe(!horizontal);

    // A 20px flick stays below the 40px distance threshold, so only its velocity can open it.
    await dispatchTimedTouch(swipeArea, 'touchstart', { clientX: 10, clientY: 150 }, 1);
    await dispatchTimedTouch(swipeArea, 'touchmove', { clientX: 10, clientY: 130 }, 17);
    expect(swipeArea).toHaveAttribute('data-open', '');

    await dispatchTimedTouch(swipeArea, 'touchend', { clientX: 10, clientY: 130 }, 33);

    expect(swipeArea).toHaveAttribute('data-open', '');
  });

  it.each([
    { name: 'opens from the left edge', dir: 'rtl', scrollLeft: -800, dx: 20, open: true },
    {
      name: 'opens from the left edge with fractional content',
      dir: 'rtl',
      width: 999.5,
      scrollLeft: -800,
      tolerance: 1,
      dx: 20,
      open: true,
    },
    { name: 'opens from the right edge', dir: 'rtl', scrollLeft: 0, dx: -20, open: true },
    {
      name: 'stays closed at the opposite edge with 1px of overflow',
      dir: 'rtl',
      width: 201,
      scrollLeft: 0,
      dx: 20,
      open: false,
    },
    { name: 'stays closed midway', dir: 'rtl', scrollLeft: -400, dx: 20, open: false },
    {
      name: 'opens at the left edge of a reversed row',
      dir: 'rtl',
      reverse: true,
      scrollLeft: 0,
      dx: 20,
      open: true,
    },
    {
      name: 'opens at the fractional right edge of a reversed row',
      dir: 'rtl',
      reverse: true,
      // Chromium reports an 800px range but clamps scrollLeft to about 798.4px.
      zoom: 1.25,
      containerWidth: 200.4,
      width: 999.5,
      scrollLeft: 800,
      tolerance: 2,
      dx: -20,
      open: true,
    },
    {
      name: 'stays closed 2px before the right edge of a reversed row',
      dir: 'rtl',
      reverse: true,
      scrollLeft: 798,
      dx: -20,
      open: false,
    },
    {
      name: 'stays closed midway through a reversed row',
      dir: 'rtl',
      reverse: true,
      scrollLeft: 400,
      dx: -20,
      open: false,
    },
    {
      name: 'opens at the right edge of a reversed row',
      dir: 'ltr',
      reverse: true,
      scrollLeft: 0,
      dx: -20,
      open: true,
    },
    {
      name: 'stays closed midway through a reversed row',
      dir: 'ltr',
      reverse: true,
      scrollLeft: -400,
      dx: 20,
      open: false,
    },
  ])(
    '$name on a flick in a scroll container with dir="$dir"',
    async ({
      dir,
      containerWidth = 200,
      width = 1000,
      reverse,
      zoom,
      scrollLeft,
      tolerance = 0,
      dx,
      open,
    }) => {
      render(() => (
        <Drawer.Root swipeDirection={dx > 0 ? 'left' : 'right'}>
          <div
            data-testid="scroll"
            dir={dir as 'ltr' | 'rtl'}
            style={{
              width: `${containerWidth}px`,
              'overflow-x': 'auto',
              display: reverse ? 'flex' : 'block',
              zoom,
              'flex-direction': 'row-reverse',
            }}
          >
            <div style={{ width: `${width}px`, 'flex-shrink': 0 }}>
              <Drawer.SwipeArea data-testid="swipe-area" style={{ height: '200px' }} />
            </div>
          </div>
        </Drawer.Root>
      ));

      const scroll = screen.getByTestId('scroll');
      const swipeArea = screen.getByTestId('swipe-area');
      emulateScrollContainer(scroll, {
        width: containerWidth,
        height: 200,
        contentWidth: width,
        // The scroll origin sits on the right in RTL, and flips again in a reversed row.
        originOnRight: (dir === 'rtl') !== Boolean(reverse),
      });
      scroll.scrollLeft = scrollLeft;
      expect(Math.abs(scroll.scrollLeft - scrollLeft)).toBeLessThanOrEqual(tolerance);
      expect(swipeArea).not.toHaveAttribute('data-open');
      expect(swipeArea.style.touchAction).toBe('pan-y');

      const rect = scroll.getBoundingClientRect();
      const x = rect.left + 100;
      const y = rect.top + 100;
      // A 20px flick stays below the 40px distance threshold, so only its velocity can open it.
      await dispatchTimedTouch(swipeArea, 'touchstart', { clientX: x, clientY: y }, 1);
      await dispatchTimedTouch(swipeArea, 'touchmove', { clientX: x + dx, clientY: y }, 17);
      await dispatchTimedTouch(swipeArea, 'touchend', { clientX: x + dx, clientY: y }, 33);

      expect(swipeArea.hasAttribute('data-open')).toBe(open);
    },
  );

  it('does not open on an in-place press-release without movement', async () => {
    const handleOpenChange = vi.fn();

    render(() => (
      <Drawer.Root onOpenChange={handleOpenChange}>
        <Drawer.SwipeArea data-testid="swipe-area" />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    firePointer.down(swipeArea, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 10,
      clientY: 120,
      pointerType: 'mouse',
      timeStamp: 1,
    });
    await flushMicrotasks();

    firePointer.move(swipeArea, {
      pointerId: 1,
      clientX: 10,
      clientY: 120,
      buttons: 0,
      pointerType: 'mouse',
      timeStamp: 16,
    });
    await flushMicrotasks();

    firePointer.up(swipeArea, {
      pointerId: 1,
      clientX: 10,
      clientY: 120,
      buttons: 0,
      pointerType: 'mouse',
      timeStamp: 32,
    });
    await flushMicrotasks();

    expect(swipeArea).toHaveAttribute('data-closed', '');
    expect(handleOpenChange).not.toHaveBeenCalled();
  });

  it('does not open a horizontal drawer on a stationary pointer move', () => {
    const handleOpenChange = vi.fn();

    render(() => (
      <Drawer.Root onOpenChange={handleOpenChange}>
        <Drawer.SwipeArea data-testid="swipe-area" swipeDirection="left" />
      </Drawer.Root>
    ));

    const swipeArea = screen.getByTestId('swipe-area');

    fireEvent.pointerDown(swipeArea, {
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 100,
      clientY: 10,
      pointerType: 'mouse',
    });
    fireEvent.pointerMove(swipeArea, {
      buttons: 1,
      pointerId: 1,
      clientX: 100,
      clientY: 10,
      pointerType: 'mouse',
    });

    expect(handleOpenChange).not.toHaveBeenCalled();

    fireEvent.pointerUp(swipeArea, {
      pointerId: 1,
      clientX: 100,
      clientY: 10,
      pointerType: 'mouse',
    });

    expect(handleOpenChange).not.toHaveBeenCalled();
  });

  it('unregisters the swipe area when it unmounts', () => {
    const storeRef: { current: DialogStore<unknown> | null } = { current: null };
    const [show, setShow] = signal(true);
    render(() => (
      <Drawer.Root>
        <StoreProbe storeRef={storeRef} />
        <Show when={show()}>
          <Drawer.SwipeArea id="area" />
        </Show>
      </Drawer.Root>
    ));
    expect(storeRef.current!.context.triggerElements.getById('area')).not.toBeUndefined();
    setShow(false);
    flush();
    expect(storeRef.current!.context.triggerElements.getById('area')).toBeUndefined();
  });
});
