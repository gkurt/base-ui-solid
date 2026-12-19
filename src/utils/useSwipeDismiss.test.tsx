// Port of packages/react/src/utils/useSwipeDismiss.test.tsx
//
// Differences from upstream:
// - Each upstream test component becomes a `SwipeBox` with the same options. Event inits keep
//   upstream's values; `pointer`/`touch` helpers only fill the shared fields.
// - Upstream `skipIf(isJSDOM)` cases run here: jsdom has no layout, so scroll containers stub
//   `scrollHeight`/`clientHeight` (`scrollWidth`/`clientWidth`) and `scrollTop`/`scrollLeft`, and
//   touches are plain touch-point objects (jsdom has no `Touch` constructor).
// - 'reports the swipe direction without re-rendering on pointer move' counts `getDragStyles`
//   evaluations instead of using `React.Profiler`.
// - 'keeps the drag transform on a render that lags behind the swiping state': Solid has no
//   lagging render; the case checks that `getDragStyles` follows `isSwipingRef` all the same.
// - 'snapshots swipeThreshold for the active gesture' runs once: the `strict` (StrictMode)
//   variant is React-only.
// - Solid-only: 'attaches handlers only while enabled'.
// - Velocity cases drop `vi.useFakeTimers()`: `firePointer` stamps every event, and no timers run.
import { describe, expect, it, vi } from 'vitest';
import type { JSX } from '@solidjs/web';
import { merge, omit, untrack } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { firePointer } from '../../test/pointer';
import { signal } from '../base-utils/signal';
import { useSwipeDismiss, type UseSwipeDismissOptions } from './useSwipeDismiss';

async function flushMicrotasks() {
  await Promise.resolve();
  flush();
}

function createTouch(target: EventTarget, point: { clientX: number; clientY: number }) {
  return { identifier: 1, target, ...point } as unknown as Touch;
}

function stubSize(element: HTMLElement, sizes: Record<string, number>) {
  Object.entries(sizes).forEach(([key, value]) => {
    Object.defineProperty(element, key, { value, configurable: true, writable: true });
  });
}

type SwipeBoxProps = Partial<UseSwipeDismissOptions> & {
  testId?: string;
  events?: 'pointer' | 'touch';
  style?: JSX.CSSProperties;
  children?: JSX.Element;
  onStyles?: () => void;
  onSwipe?: (swipe: ReturnType<typeof useSwipeDismiss>) => void;
};

function SwipeBox(props: SwipeBoxProps) {
  const ref = { current: null as HTMLElement | null };
  // `merge` keeps the options lazy, as consumers pass them.
  const swipe = useSwipeDismiss(
    merge(
      {
        enabled: true,
        directions: ['down'],
        elementRef: ref,
        movementCssVars: { x: '--x', y: '--y' },
      },
      omit(props, 'testId', 'events', 'style', 'children', 'onStyles', 'onSwipe'),
    ) as UseSwipeDismissOptions,
  );
  props.onSwipe?.(swipe);

  return (
    <div
      data-testid={props.testId ?? 'el'}
      ref={(el) => (ref.current = el)}
      style={(props.onStyles?.(), { ...swipe.getDragStyles(), ...props.style })}
      {...(props.events === 'touch' ? swipe.touchProps : swipe.pointerProps)}
    >
      {props.children}
    </div>
  );
}

const pointer = { pointerId: 1, bubbles: true, pointerType: 'mouse' };

function pointerDown(element: Element, init: PointerEventInit = {}) {
  fireEvent.pointerDown(element, {
    ...pointer,
    button: 0,
    buttons: 1,
    clientX: 0,
    clientY: 0,
    movementX: 0,
    movementY: 0,
    ...init,
  });
}

function pointerMove(element: Element, init: PointerEventInit = {}) {
  fireEvent.pointerMove(element, { ...pointer, buttons: 1, clientX: 0, clientY: 0, ...init });
}

function pointerUp(element: Element, init: PointerEventInit = {}) {
  fireEvent.pointerUp(element, { ...pointer, clientX: 0, clientY: 0, ...init });
}

describe('useSwipeDismiss', () => {
  it('does not start swiping within a scrollable element when ignoreScrollableAncestors is true', async () => {
    const onSwipeStart = vi.fn();

    render(() => (
      <SwipeBox testId="root" ignoreScrollableAncestors onSwipeStart={onSwipeStart}>
        <div data-testid="scroll" style={{ 'overflow-y': 'auto', height: '100px' }}>
          <div style={{ height: '200px' }} />
        </div>
      </SwipeBox>
    ));

    const root = screen.getByTestId('root');
    const scroll = screen.getByTestId('scroll');
    stubSize(scroll, { scrollHeight: 200, clientHeight: 100 });

    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => scroll;

    try {
      pointerDown(scroll, { clientY: 100 });
      await flushMicrotasks();
      pointerMove(scroll, { clientY: 150, movementY: 50 });
      await flushMicrotasks();

      expect(onSwipeStart).not.toHaveBeenCalled();
      expect(root.style.getPropertyValue('--y')).toBe('0px');
    } finally {
      document.elementFromPoint = originalElementFromPoint;
    }
  });

  it('starts a touch swipe when the page scroller is `body`', async () => {
    const onSwipeStart = vi.fn();
    const { body } = document;
    const html = document.documentElement;
    const previousBodyStyle = body.style.cssText;
    const previousHtmlStyle = html.style.cssText;
    // A reset that turns `body` into a real scroll container instead of letting its overflow
    // propagate to the viewport.
    html.style.cssText = 'height: 100%; overflow-y: auto';
    body.style.cssText = 'height: 100%; overflow-y: auto';
    stubSize(body, { scrollHeight: 5000, clientHeight: 800, scrollTop: 0 });

    try {
      render(() => (
        <>
          <div style={{ height: '5000px' }} />
          <SwipeBox
            events="touch"
            onSwipeStart={onSwipeStart}
            style={{ position: 'fixed', inset: '0' }}
          />
        </>
      ));

      // Being at the start edge is what made the upward move fail: it can only pass the
      // scroll-edge gate when the container is scrolled to the end.
      expect(body.scrollTop).toBe(0);
      expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);

      const element = screen.getByTestId('el');
      fireEvent.touchStart(element, {
        touches: [createTouch(element, { clientX: 50, clientY: 300 })],
      });
      fireEvent.touchMove(element, {
        touches: [createTouch(element, { clientX: 50, clientY: 260 })],
      });

      expect(onSwipeStart).toHaveBeenCalledTimes(1);
    } finally {
      body.style.cssText = previousBodyStyle;
      html.style.cssText = previousHtmlStyle;
      ['scrollHeight', 'clientHeight', 'scrollTop'].forEach((key) => {
        delete (body as any)[key];
      });
    }
  });

  it('keeps gating on a scrollable descendant of the other axis when `body` scrolls the page', async () => {
    const onSwipeStart = vi.fn();
    const { body } = document;
    const html = document.documentElement;
    const previousBodyStyle = body.style.cssText;
    const previousHtmlStyle = html.style.cssText;
    html.style.cssText = 'height: 100%; overflow-y: auto';
    body.style.cssText = 'height: 100%; overflow-y: auto';
    stubSize(body, { scrollHeight: 5000, clientHeight: 800 });

    try {
      render(() => (
        <>
          <div style={{ height: '5000px' }} />
          <SwipeBox
            directions={['right']}
            events="touch"
            onSwipeStart={onSwipeStart}
            style={{ position: 'fixed', inset: '0' }}
          >
            <div
              data-testid="scroll"
              style={{
                'overflow-x': 'auto',
                'overflow-y': 'hidden',
                width: '100%',
                height: '100%',
              }}
            >
              <div style={{ width: '5000px', height: '20px' }} />
            </div>
          </SwipeBox>
        </>
      ));

      const scroll = screen.getByTestId('scroll');
      stubSize(scroll, { scrollWidth: 5000, clientWidth: 1000 });
      // Away from the start edge, so the horizontal scroller must refuse the rightward swipe.
      scroll.scrollLeft = 20;

      expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
      expect(scroll.scrollWidth).toBeGreaterThan(scroll.clientWidth);
      expect(scroll.scrollLeft).toBeGreaterThan(0);

      fireEvent.touchStart(scroll, {
        touches: [createTouch(scroll, { clientX: 50, clientY: 300 })],
      });
      fireEvent.touchMove(scroll, {
        touches: [createTouch(scroll, { clientX: 90, clientY: 300 })],
      });

      expect(onSwipeStart).not.toHaveBeenCalled();
    } finally {
      body.style.cssText = previousBodyStyle;
      html.style.cssText = previousHtmlStyle;
      ['scrollHeight', 'clientHeight'].forEach((key) => {
        delete (body as any)[key];
      });
    }
  });

  describe('touch arbitration over scroll containers', () => {
    function renderTouchSwipeBox(
      scrollAxis: 'x' | 'y',
      onSwipeStart: (event: PointerEvent | TouchEvent) => void,
    ) {
      const isHorizontal = scrollAxis === 'x';
      render(() => (
        <SwipeBox
          events="touch"
          onSwipeStart={onSwipeStart}
          style={{ position: 'fixed', top: '0', left: '0' }}
        >
          <div
            data-testid="scroll"
            style={{
              width: '200px',
              height: '200px',
              'overflow-x': isHorizontal ? 'auto' : 'hidden',
              'overflow-y': isHorizontal ? 'hidden' : 'auto',
            }}
          >
            <div
              style={{
                width: isHorizontal ? '1000px' : '20px',
                height: isHorizontal ? '20px' : '1000px',
              }}
            />
          </div>
        </SwipeBox>
      ));
      const scroll = screen.getByTestId('scroll');
      stubSize(scroll, {
        scrollWidth: isHorizontal ? 1000 : 200,
        clientWidth: 200,
        scrollHeight: isHorizontal ? 200 : 1000,
        clientHeight: 200,
      });
      return scroll;
    }

    function touchScroll(scroll: HTMLElement, points: Array<{ clientX: number; clientY: number }>) {
      const [startPoint, ...movePoints] = points;
      fireEvent.touchStart(scroll, { touches: [createTouch(scroll, startPoint)] });
      movePoints.forEach((point) => {
        fireEvent.touchMove(scroll, { touches: [createTouch(scroll, point)] });
      });
    }

    it('starts a vertical swipe over a horizontal scroller once the swipe axis passes the slop', async () => {
      const onSwipeStart = vi.fn();
      const scroll = renderTouchSwipeBox('x', onSwipeStart);

      fireEvent.touchStart(scroll, {
        touches: [createTouch(scroll, { clientX: 100, clientY: 100 })],
      });
      fireEvent.touchMove(scroll, {
        touches: [createTouch(scroll, { clientX: 101, clientY: 103 })],
      });

      expect(onSwipeStart).not.toHaveBeenCalled();

      fireEvent.touchMove(scroll, {
        touches: [createTouch(scroll, { clientX: 101, clientY: 120 })],
      });

      expect(onSwipeStart).toHaveBeenCalledTimes(1);
    });

    it('does not start a vertical swipe when a horizontal drag over a horizontal scroller wins the gesture', async () => {
      const onSwipeStart = vi.fn();
      const scroll = renderTouchSwipeBox('x', onSwipeStart);

      touchScroll(scroll, [
        { clientX: 100, clientY: 100 },
        { clientX: 120, clientY: 101 },
        { clientX: 140, clientY: 130 },
      ]);

      expect(onSwipeStart).not.toHaveBeenCalled();
    });

    it('starts the swipe from the start edge of a same-axis scroller on a move toward it', async () => {
      const onSwipeStart = vi.fn();
      const scroll = renderTouchSwipeBox('y', onSwipeStart);
      stubSize(scroll, { scrollTop: 0 });

      expect(scroll.scrollTop).toBe(0);

      fireEvent.touchStart(scroll, {
        touches: [createTouch(scroll, { clientX: 100, clientY: 100 })],
      });

      expect(onSwipeStart).not.toHaveBeenCalled();

      fireEvent.touchMove(scroll, {
        touches: [createTouch(scroll, { clientX: 100, clientY: 130 })],
      });

      expect(onSwipeStart).toHaveBeenCalledTimes(1);
    });

    it('does not start the swipe over a same-axis scroller away from its start edge', async () => {
      const onSwipeStart = vi.fn();
      const scroll = renderTouchSwipeBox('y', onSwipeStart);
      stubSize(scroll, { scrollTop: 50 });

      expect(scroll.scrollTop).toBe(50);

      touchScroll(scroll, [
        { clientX: 100, clientY: 100 },
        { clientX: 100, clientY: 130 },
        { clientX: 100, clientY: 160 },
      ]);

      expect(onSwipeStart).not.toHaveBeenCalled();
    });
  });

  it('does not prevent touch scrolling during swipe interactions', async () => {
    render(() => <SwipeBox />);
    const element = screen.getByTestId('el');

    pointerDown(element, { clientY: 100 });
    await flushMicrotasks();

    // First move establishes the baseline (iOS pointermove delay handling).
    pointerMove(element, { clientY: 100 });
    await flushMicrotasks();

    // Move up (unsupported) should not block the default touch scroll behavior.
    pointerMove(element, { clientY: 50, movementY: -50 });
    await flushMicrotasks();

    const touchMoveBefore = new Event('touchmove', { bubbles: true, cancelable: true });
    element.dispatchEvent(touchMoveBefore);
    expect(touchMoveBefore.defaultPrevented).toBe(false);

    // Once a supported direction is detected, touchmove should still not be prevented.
    pointerMove(element, { clientY: 150, movementY: 100 });
    await flushMicrotasks();

    const touchMoveAfter = new Event('touchmove', { bubbles: true, cancelable: true });
    element.dispatchEvent(touchMoveAfter);
    expect(touchMoveAfter.defaultPrevented).toBe(false);
  });

  it('fires onProgress relative to the element size', async () => {
    const onProgress = vi.fn();
    render(() => <SwipeBox testId="progress" directions={['right']} onProgress={onProgress} />);
    const element = screen.getByTestId('progress');
    stubSize(element, { offsetWidth: 200 });

    pointerDown(element);
    await flushMicrotasks();
    pointerMove(element);
    await flushMicrotasks();
    pointerMove(element, { clientX: 50, movementX: 50 });
    await flushMicrotasks();

    const progress = onProgress.mock.calls.at(-1)?.[0];
    expect(progress).toBeCloseTo(0.25, 2);
  });

  it('reports the swipe direction without re-rendering on pointer move', async () => {
    const onStyles = vi.fn();
    const onProgress = vi.fn();
    render(() => (
      <SwipeBox
        testId="progress"
        directions={['right']}
        onProgress={onProgress}
        onStyles={onStyles}
      />
    ));
    const element = screen.getByTestId('progress');
    const init = { pointerId: 1, pointerType: 'mouse', buttons: 1, clientY: 0 };

    firePointer.down(element, { ...init, clientX: 0, timeStamp: 10 });
    await flushMicrotasks();
    // The first move establishes the drag origin.
    firePointer.move(element, { ...init, clientX: 0, timeStamp: 20 });
    await flushMicrotasks();
    expect(element.style.transition).toBe('none');
    onStyles.mockClear();

    firePointer.move(element, { ...init, clientX: 50, timeStamp: 30 });
    await flushMicrotasks();

    expect(onProgress).toHaveBeenLastCalledWith(expect.any(Number), {
      deltaX: 50,
      deltaY: 0,
      direction: 'right',
    });
    expect(onStyles).not.toHaveBeenCalled();
  });

  it('continues firing onProgress when swipe progress is clamped', async () => {
    const onProgress = vi.fn();
    render(() => <SwipeBox testId="progress" directions={['right']} onProgress={onProgress} />);
    const element = screen.getByTestId('progress');
    stubSize(element, { offsetWidth: 200 });

    pointerDown(element);
    await flushMicrotasks();
    // Baseline move.
    pointerMove(element);
    await flushMicrotasks();
    pointerMove(element, { clientX: 50, movementX: 50 });
    await flushMicrotasks();

    const callsAfterForward = onProgress.mock.calls.length;

    // Move past the starting point in the opposite direction; progress is clamped to 0.
    pointerMove(element, { clientX: -10, movementX: -60 });
    await flushMicrotasks();

    const callsAfterReverse = onProgress.mock.calls.length;
    expect(callsAfterReverse).toBeGreaterThan(callsAfterForward);

    pointerMove(element, { clientX: -20, movementX: -10 });
    await flushMicrotasks();

    expect(onProgress.mock.calls.length).toBeGreaterThan(callsAfterReverse);
    expect(onProgress.mock.calls.at(-1)?.[0]).toBe(0);
  });

  it('applies exponential damping for opposite-direction movement', async () => {
    render(() => <SwipeBox />);
    const element = screen.getByTestId('el');

    pointerDown(element, { clientY: 100 });
    await flushMicrotasks();
    expect(element.style.transition).toBe('none');

    pointerMove(element, { clientY: 100 });
    await flushMicrotasks();
    pointerMove(element, { clientY: 50, movementY: -50 });
    await flushMicrotasks();

    expect(element.style.getPropertyValue('--y')).not.toBe('0px');
  });

  it('preserves inline transform and transition when resetting drag styles', async () => {
    let swipe!: ReturnType<typeof useSwipeDismiss>;
    render(() => (
      <>
        <button type="button" onClick={() => swipe.reset()}>
          Reset
        </button>
        <SwipeBox
          testId="styled"
          onSwipe={(value) => {
            swipe = value;
          }}
          style={{ transform: 'scale(0.9)', transition: 'opacity 200ms ease' }}
        />
      </>
    ));
    const element = screen.getByTestId('styled');
    const initialTransform = element.style.transform;
    const initialTransition = element.style.transition;

    async function moveTo(clientY: number, movementY: number) {
      pointerMove(element, { clientY, movementY });
      await flushMicrotasks();
    }

    expect(initialTransform).not.toBe('');
    expect(initialTransition).not.toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await flushMicrotasks();

    expect(element.style.transform).toBe(initialTransform);
    expect(element.style.transition).toBe(initialTransition);

    pointerDown(element);
    await flushMicrotasks();

    await moveTo(0, 0);
    await moveTo(12, 12);
    await moveTo(16, 4);

    pointerUp(element, { clientY: 16 });
    await flushMicrotasks();

    expect(element.style.transform).toBe(initialTransform);
    expect(element.style.transition).toBe(initialTransition);
  });

  it('applies the drag transform imperatively while swiping', async () => {
    render(() => <SwipeBox />);
    const element = screen.getByTestId('el');

    pointerDown(element);
    await flushMicrotasks();
    // The first move only establishes the drag baseline.
    pointerMove(element);
    await flushMicrotasks();
    pointerMove(element, { clientY: 40, movementY: 40 });
    await flushMicrotasks();

    expect(element.style.transition).toBe('none');
    expect(element.style.transform).toMatch(/translate3d\(0px, ?40px, ?0(?:px)?\)/);
    expect(element.style.getPropertyValue('--y')).toBe('40px');
  });

  it('keeps the drag transform on a render that lags behind the swiping state', async () => {
    let initialGetDragStyles: (() => JSX.CSSProperties) | undefined;

    render(() => (
      <SwipeBox
        onSwipe={(swipe) => {
          if (!untrack(() => swipe.swiping)) {
            initialGetDragStyles = swipe.getDragStyles;
          }
        }}
      />
    ));
    const element = screen.getByTestId('el');

    pointerDown(element);
    await flushMicrotasks();
    // The first move only establishes the drag baseline.
    pointerMove(element);
    await flushMicrotasks();
    pointerMove(element, { clientY: 40, movementY: 40 });
    await flushMicrotasks();

    // The gesture is active: `isSwipingRef` is true and the transform was written imperatively.
    expect(element.style.transition).toBe('none');

    expect(initialGetDragStyles).toBeDefined();
    const laggingStyles = initialGetDragStyles?.() ?? {};
    expect(laggingStyles.transition).toBe('none');
    expect(laggingStyles.transform).toMatch(/translate3d\(0px, ?40px, ?0(?:px)?\)/);
  });

  it('respects custom swipeThreshold', async () => {
    const onDismiss = vi.fn();
    render(() => <SwipeBox swipeThreshold={10} onDismiss={onDismiss} />);
    const element = screen.getByTestId('el');

    pointerDown(element);
    await flushMicrotasks();
    // Baseline move.
    pointerMove(element);
    await flushMicrotasks();
    // Move beyond the custom 10px threshold.
    pointerMove(element, { clientY: 20, movementY: 20 });
    await flushMicrotasks();
    pointerUp(element, { clientY: 20 });
    await flushMicrotasks();

    expect(onDismiss).toHaveBeenCalled();
  });

  it('snapshots swipeThreshold for the active gesture', async () => {
    const onDismiss = vi.fn();
    const [swipeThreshold, setSwipeThreshold] = signal(50);
    render(() => <SwipeBox swipeThreshold={swipeThreshold()} onDismiss={onDismiss} />);
    const element = screen.getByTestId('el');

    pointerDown(element);
    pointerMove(element);

    setSwipeThreshold(10);
    flush();

    pointerMove(element, { clientY: 20 });
    pointerUp(element, { clientY: 20 });

    expect(onDismiss).not.toHaveBeenCalled();

    pointerDown(element, { pointerId: 2 });
    pointerMove(element, { pointerId: 2 });
    pointerMove(element, { pointerId: 2, clientY: 20 });
    pointerUp(element, { pointerId: 2, clientY: 20 });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('fires onSwipingChange on start and end', async () => {
    const onSwipingChange = vi.fn();
    render(() => <SwipeBox testId="swiping" onSwipingChange={onSwipingChange} />);
    const element = screen.getByTestId('swiping');

    pointerDown(element);
    await flushMicrotasks();
    pointerUp(element);
    await flushMicrotasks();

    expect(onSwipingChange).toHaveBeenCalledTimes(2);
    expect(onSwipingChange).toHaveBeenNthCalledWith(1, true);
    expect(onSwipingChange).toHaveBeenLastCalledWith(false);
  });

  it('cancels pointer swipe when the primary mouse button is released without pointerup', async () => {
    const onDismiss = vi.fn();
    const onSwipingChange = vi.fn();
    render(() => (
      <SwipeBox testId="pointer-cancel" onDismiss={onDismiss} onSwipingChange={onSwipingChange} />
    ));
    const element = screen.getByTestId('pointer-cancel');

    pointerDown(element);
    await flushMicrotasks();
    pointerMove(element);
    await flushMicrotasks();
    pointerMove(element, { clientY: 12, movementY: 12 });
    await flushMicrotasks();

    expect(onSwipingChange).toHaveBeenCalledWith(true);
    expect(element.style.getPropertyValue('--y')).not.toBe('0px');

    pointerMove(element, { buttons: 0, clientY: 16, movementY: 4 });
    await flushMicrotasks();

    expect(onSwipingChange).toHaveBeenLastCalledWith(false);
    expect(element.style.getPropertyValue('--y')).toBe('0px');
    expect(onDismiss).not.toHaveBeenCalled();

    pointerMove(element, { buttons: 0, clientY: 40, movementY: 24 });
    await flushMicrotasks();

    expect(element.style.getPropertyValue('--y')).toBe('0px');
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('commits the swipe when the primary button is released past the threshold without pointerup', async () => {
    const onDismiss = vi.fn();
    const onCancel = vi.fn();
    render(() => <SwipeBox testId="flick-release" onDismiss={onDismiss} onCancel={onCancel} />);
    const element = screen.getByTestId('flick-release');

    pointerDown(element);
    await flushMicrotasks();
    // First move establishes the start position; the second provides the displacement.
    pointerMove(element);
    await flushMicrotasks();
    pointerMove(element, { clientY: 100 });
    await flushMicrotasks();

    // On a fast trackpad flick the click releases just before pointerup, producing a trailing
    // `buttons: 0` pointermove. It must commit the gesture (past the threshold here), not cancel it.
    pointerMove(element, { buttons: 0, clientY: 100 });
    await flushMicrotasks();

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('uses the final buttons:0 release move to decide dismissal when it crosses the threshold', async () => {
    const onDismiss = vi.fn();
    const onCancel = vi.fn();
    render(() => <SwipeBox testId="release-move" onDismiss={onDismiss} onCancel={onCancel} />);
    const element = screen.getByTestId('release-move');

    pointerDown(element);
    await flushMicrotasks();
    pointerMove(element);
    await flushMicrotasks();
    // Last pressed move stays just BELOW the 40px threshold.
    pointerMove(element, { clientY: 35 });
    await flushMicrotasks();
    // The trailing `buttons: 0` release move is the one that carries the threshold-crossing
    // displacement; it must be applied before the release is decided.
    pointerMove(element, { buttons: 0, clientY: 100 });
    await flushMicrotasks();

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('resets swiping when touch ends over a scrollable descendant', async () => {
    const onSwipingChange = vi.fn();
    render(() => (
      <SwipeBox testId="touch-root" events="touch" onSwipingChange={onSwipingChange}>
        <div data-testid="touch-scroll" style={{ 'overflow-y': 'auto', 'max-height': '40px' }}>
          <div style={{ height: '120px' }} />
        </div>
      </SwipeBox>
    ));

    const root = screen.getByTestId('touch-root');
    const scroll = screen.getByTestId('touch-scroll');
    stubSize(scroll, { scrollHeight: 120, clientHeight: 40 });

    fireEvent.touchStart(root, { touches: [createTouch(root, { clientX: 0, clientY: 0 })] });
    await flushMicrotasks();
    fireEvent.touchMove(root, { touches: [createTouch(root, { clientX: 0, clientY: 20 })] });
    await flushMicrotasks();
    fireEvent.touchEnd(scroll, {
      changedTouches: [createTouch(scroll, { clientX: 0, clientY: 20 })],
    });
    await flushMicrotasks();

    expect(onSwipingChange).toHaveBeenCalledTimes(2);
    expect(onSwipingChange).toHaveBeenNthCalledWith(1, true);
    expect(onSwipingChange).toHaveBeenLastCalledWith(false);
    expect(root.style.getPropertyValue('--y')).toBe('0px');
  });

  it('allows onRelease to override dismissal', async () => {
    const onDismiss = vi.fn();
    const onRelease = vi.fn((): false => false);
    render(() => (
      <SwipeBox testId="release" swipeThreshold={10} onDismiss={onDismiss} onRelease={onRelease} />
    ));
    const element = screen.getByTestId('release');

    pointerDown(element);
    await flushMicrotasks();
    pointerMove(element);
    await flushMicrotasks();
    pointerMove(element, { clientY: 20, movementY: 20 });
    await flushMicrotasks();
    pointerUp(element, { clientY: 20 });
    await flushMicrotasks();

    expect(onRelease).toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('dismisses in the direction onRelease returns when the gesture has no attributed direction', async () => {
    const onDismiss = vi.fn();
    const onRelease = vi.fn((): 'down' => 'down');
    render(() => (
      <SwipeBox
        testId="release"
        directions={['up', 'down']}
        onDismiss={onDismiss}
        onRelease={onRelease}
      />
    ));
    const element = screen.getByTestId('release');

    pointerDown(element);
    pointerMove(element);
    // Mostly horizontal, so neither `up` nor `down` is attributed.
    pointerMove(element, { clientX: 60, clientY: 5 });
    pointerUp(element, { clientX: 60, clientY: 5 });

    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(onRelease.mock.calls[0]).toEqual([expect.objectContaining({ direction: undefined })]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith(expect.anything(), { direction: 'down' });
  });

  describe('release velocity', () => {
    const down = { ...pointer, button: 0, buttons: 1, clientX: 0, clientY: 0 };
    const move = { ...pointer, buttons: 1, clientX: 0, clientY: 0 };
    const up = { ...pointer, clientX: 0, clientY: 0 };

    it('provides swipe velocity on release', async () => {
      const onRelease = vi.fn();
      render(() => <SwipeBox directions={['right']} onRelease={onRelease} />);
      const element = screen.getByTestId('el');

      firePointer.down(element, { ...down, timeStamp: 1000 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, timeStamp: 1100 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientX: 50, timeStamp: 1200 });
      await flushMicrotasks();
      firePointer.up(element, { ...up, clientX: 50, timeStamp: 1300 });
      await flushMicrotasks();

      const details = onRelease.mock.calls[0]?.[0];
      expect(details?.velocityX).toBeCloseTo(0.25, 2);
      expect(details?.velocityY).toBeCloseTo(0, 2);
    });

    it('provides release velocity from the latest swipe movement', async () => {
      const onRelease = vi.fn();
      render(() => <SwipeBox directions={['right']} onRelease={onRelease} />);
      const element = screen.getByTestId('el');

      firePointer.down(element, { ...down, timeStamp: 1000 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, timeStamp: 1100 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientX: 50, timeStamp: 1200 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientX: 70, timeStamp: 1216 });
      await flushMicrotasks();
      firePointer.up(element, { ...up, clientX: 70, timeStamp: 1224 });
      await flushMicrotasks();

      const details = onRelease.mock.calls[0]?.[0];
      expect(details?.releaseVelocityX).toBeCloseTo(1.25, 2);
      expect(details?.releaseVelocityY).toBeCloseTo(0, 2);
    });

    it.each([
      { trailingTime: 1040, releaseTime: 1048, expectedVelocity: 2.5 },
      { trailingTime: 1040, releaseTime: 1113, expectedVelocity: 0 },
      { trailingTime: 1113, releaseTime: 1121, expectedVelocity: 0 },
    ])(
      'handles a stationary move at $trailingTime and release at $releaseTime',
      async ({ trailingTime, releaseTime, expectedVelocity }) => {
        const onRelease = vi.fn();
        render(() => <SwipeBox onRelease={onRelease} />);
        const element = screen.getByTestId('el');

        firePointer.down(element, { ...down, timeStamp: 1000 });
        await flushMicrotasks();
        for (const [timeStamp, clientY] of [
          [1008, 20],
          [1016, 40],
          [1024, 60],
          [1032, 80],
        ]) {
          firePointer.move(element, { ...move, clientY, timeStamp });
          // eslint-disable-next-line no-await-in-loop
          await flushMicrotasks();
        }

        // Chrome on Android emits an effectively stationary sample right before `pointerup`.
        firePointer.move(element, { ...move, clientY: 80.5, timeStamp: trailingTime });
        await flushMicrotasks();
        firePointer.up(element, { ...up, clientY: 80.5, timeStamp: releaseTime });
        await flushMicrotasks();

        // Keep the last moving sample (20px / 8ms), unless it is older than 80ms.
        const details = onRelease.mock.calls[0]?.[0];
        expect(details?.releaseVelocityY).toBeCloseTo(expectedVelocity, 4);
        expect(details?.releaseVelocityX).toBeCloseTo(0, 2);
      },
    );

    it.each([
      {
        name: '60 Hz input',
        moves: [
          [1016, 14.4],
          [1032, 28.8],
          [1048, 43.2],
          [1064, 57.6],
        ],
        release: [1080, 57.6],
        expected: 0.9,
      },
      {
        name: '120 Hz input',
        moves: [
          [1008, 7.2],
          [1016, 14.4],
          [1024, 21.6],
          [1032, 28.8],
        ],
        release: [1040, 28.8],
        expected: 0.9,
      },
      {
        name: 'a slower final step',
        moves: [
          [1008, 10],
          [1016, 20],
          [1024, 30],
          [1032, 31],
        ],
        release: [1040, 31],
        expected: 0.125,
      },
      {
        name: 'a flick after a pause',
        moves: [
          [1008, 10],
          [1016, 20],
          [1216, 30],
          [1224, 40],
        ],
        release: [1232, 40],
        expected: 1.25,
      },
      {
        // 8px over 2ms is floored to 4ms.
        name: 'near-simultaneous samples',
        moves: [
          [1008, 10],
          [1010, 18],
        ],
        release: [1018, 18],
        expected: 2,
      },
    ])(
      'measures release velocity from the latest movement ($name)',
      async ({ moves, release, expected }) => {
        const onRelease = vi.fn();
        render(() => <SwipeBox onRelease={onRelease} />);
        const element = screen.getByTestId('el');

        firePointer.down(element, { ...down, timeStamp: 1000 });
        await flushMicrotasks();

        let lastY = 0;
        for (const [timeStamp, clientY] of moves) {
          firePointer.move(element, { ...move, clientY, movementY: clientY - lastY, timeStamp });
          lastY = clientY;
          // eslint-disable-next-line no-await-in-loop
          await flushMicrotasks();
        }

        firePointer.up(element, { ...up, clientY: release[1], timeStamp: release[0] });
        await flushMicrotasks();

        const details = onRelease.mock.calls[0]?.[0];
        expect(details?.releaseVelocityY).toBeCloseTo(expected, 4);
      },
    );

    it('keeps release velocity when moves arrive sparsely', async () => {
      const onRelease = vi.fn();
      render(() => <SwipeBox onRelease={onRelease} />);
      const element = screen.getByTestId('el');

      firePointer.down(element, { ...down, timeStamp: 1000 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientY: 20, timeStamp: 1060 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientY: 200, timeStamp: 1120 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientY: 200.5, timeStamp: 1128 });
      await flushMicrotasks();
      firePointer.up(element, { ...up, clientY: 200.5, timeStamp: 1136 });
      await flushMicrotasks();

      // Keep the last moving sample: 180px over 60ms.
      const details = onRelease.mock.calls[0]?.[0];
      expect(details?.releaseVelocityY).toBeCloseTo(3, 4);
    });

    it('measures release velocity from the first move rather than the press', async () => {
      const onRelease = vi.fn();
      render(() => <SwipeBox onRelease={onRelease} />);
      const element = screen.getByTestId('el');

      firePointer.down(element, { ...down, timeStamp: 1000 });
      await flushMicrotasks();
      // The first move arrives 200ms after the press and re-anchors the drag origin.
      firePointer.move(element, { ...move, clientY: 5, timeStamp: 1200 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientY: 15, timeStamp: 1208 });
      await flushMicrotasks();
      firePointer.up(element, { ...up, clientY: 15, timeStamp: 1216 });
      await flushMicrotasks();

      // 10px over 8ms. Measuring from the press would report 0.05.
      const details = onRelease.mock.calls[0]?.[0];
      expect(details?.releaseVelocityY).toBeCloseTo(1.25, 4);
    });

    it('decays release velocity while the pointer stays pinned', async () => {
      const onRelease = vi.fn();
      render(() => <SwipeBox onRelease={onRelease} />);
      const element = screen.getByTestId('el');

      firePointer.down(element, { ...down, timeStamp: 1000 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, timeStamp: 1000 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientY: 20, timeStamp: 1016 });
      await flushMicrotasks();

      // An off-screen mouse keeps emitting moves at the pinned coordinates.
      for (const timeStamp of [1032, 1048, 1064]) {
        firePointer.move(element, { ...move, clientY: 20, timeStamp });
        // eslint-disable-next-line no-await-in-loop
        await flushMicrotasks();
      }

      firePointer.up(element, { ...up, clientY: 20, timeStamp: 1072 });
      await flushMicrotasks();

      // Repeated stationary samples clear the velocity from the last movement.
      const details = onRelease.mock.calls[0]?.[0];
      expect(details?.releaseVelocityY).toBe(0);
    });

    it('does not report a previous gesture velocity for a release without movement', async () => {
      const onRelease = vi.fn();
      render(() => <SwipeBox onRelease={onRelease} />);
      const element = screen.getByTestId('el');

      firePointer.down(element, { ...down, timeStamp: 1000 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientY: 40, timeStamp: 1008 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientY: 120, timeStamp: 1016 });
      await flushMicrotasks();
      firePointer.up(element, { ...up, clientY: 120, timeStamp: 1024 });
      await flushMicrotasks();

      expect(onRelease.mock.calls[0]?.[0]?.releaseVelocityY).toBeGreaterThan(1);

      firePointer.down(element, { ...down, pointerId: 2, timeStamp: 5000 });
      await flushMicrotasks();
      firePointer.up(element, { ...up, pointerId: 2, timeStamp: 5016 });
      await flushMicrotasks();

      const secondRelease = onRelease.mock.calls[1]?.[0];
      expect(secondRelease?.releaseVelocityY).toBe(0);
    });

    it('clamps short swipe durations when computing velocity', async () => {
      const onRelease = vi.fn();
      render(() => <SwipeBox directions={['right']} onRelease={onRelease} />);
      const element = screen.getByTestId('el');

      firePointer.down(element, { ...down, timeStamp: 1000 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, timeStamp: 1005 });
      await flushMicrotasks();
      firePointer.move(element, { ...move, clientX: 30, timeStamp: 1010 });
      await flushMicrotasks();
      firePointer.up(element, { ...up, clientX: 30, timeStamp: 1015 });
      await flushMicrotasks();

      const details = onRelease.mock.calls[0]?.[0];
      expect(details?.velocityX).toBeCloseTo(0.6, 2);
      expect(details?.velocityY).toBeCloseTo(0, 2);
    });
  });

  // Solid-only: `enabled` is read lazily and the props follow it.
  it('attaches handlers only while enabled', async () => {
    const onSwipeStart = vi.fn();
    const [enabled, setEnabled] = signal(false);
    render(() => <SwipeBox enabled={enabled()} onSwipeStart={onSwipeStart} />);
    const element = screen.getByTestId('el');

    pointerDown(element);
    pointerUp(element);
    expect(onSwipeStart).not.toHaveBeenCalled();

    setEnabled(true);
    flush();

    pointerDown(element);
    expect(onSwipeStart).toHaveBeenCalledTimes(1);
  });

  it('ignores pointer interactions that were default prevented', async () => {
    const onSwipeStart = vi.fn();
    render(() => (
      <SwipeBox testId="root" onSwipeStart={onSwipeStart}>
        <div data-testid="child" onPointerDown={(event) => event.preventDefault()} />
      </SwipeBox>
    ));

    const root = screen.getByTestId('root');
    const child = screen.getByTestId('child');

    pointerDown(child, { clientY: 100 });
    await flushMicrotasks();
    pointerMove(child, { clientY: 150, movementY: 50 });
    await flushMicrotasks();

    expect(onSwipeStart).not.toHaveBeenCalled();
    expect(root.style.getPropertyValue('--y')).toBe('0px');
  });
});
