// Port of packages/react/src/scroll-area/thumb/ScrollAreaThumb.test.tsx `ReactDOM.flushSync` in
// user callbacks becomes a signal write plus `flush()`. The browser-only cases run against the
// emulated layout in `../test-layout`; "horizontal dragging" drives the thumb with `fireEvent`
// pointer events instead of `user.pointer`, which needs real hit testing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Errored, flush as solidFlush, Show } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { DirectionProvider } from '../../direction-provider';
import { ScrollArea } from '..';
import { SCROLL_TIMEOUT } from '../constants';
import { settle, useScrollAreaLayout } from '../test-layout';
import { describeConformance } from '../../../test/describeConformance';

function stubPointerCapture(thumb: HTMLElement) {
  Object.defineProperties(thumb, {
    setPointerCapture: { configurable: true, value: () => {} },
    hasPointerCapture: { configurable: true, value: () => false },
  });
}

describe('<ScrollArea.Thumb />', () => {
  describeConformance((props) => <ScrollArea.Thumb {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <ScrollArea.Root>
          <ScrollArea.Scrollbar keepMounted>{node()}</ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
    },
  }));

  useScrollAreaLayout();

  // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
  it('throws a descriptive error when rendered outside <ScrollArea.Scrollbar>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <ScrollArea.Root>
            <ScrollArea.Thumb />
          </ScrollArea.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'ScrollAreaScrollbarContext is missing. ScrollAreaScrollbar parts must be placed within <ScrollArea.Scrollbar>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('handles a thumb gesture when no viewport is mounted', () => {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Scrollbar keepMounted>
          <ScrollArea.Thumb data-testid="thumb" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    ));

    const thumb = screen.getByTestId('thumb');
    stubPointerCapture(thumb);

    fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(thumb, { clientY: 20, pointerId: 1, buttons: 1 });

    // Without a viewport there is nothing to scroll, so the drag never consumes the move.
    expect(thumb).not.toHaveAttribute('data-scrolling');
    expect(thumb.style.transform).toBe('');

    fireEvent.pointerUp(thumb, { pointerId: 1 });
    expect(thumb).not.toHaveAttribute('data-scrolling');
  });

  it('handles the scrollbar unmounting from a user pointer-move callback', () => {
    const [mounted, setMounted] = signal(true);

    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport data-testid="viewport" />
        <Show when={mounted()}>
          <ScrollArea.Scrollbar keepMounted data-testid="scrollbar">
            <ScrollArea.Thumb
              data-testid="thumb"
              onPointerMove={() => {
                setMounted(false);
                solidFlush();
              }}
            />
          </ScrollArea.Scrollbar>
        </Show>
      </ScrollArea.Root>
    ));

    const viewport = screen.getByTestId('viewport');
    const thumb = screen.getByTestId('thumb');
    Object.defineProperty(thumb, 'setPointerCapture', { configurable: true, value: () => {} });

    fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
    expect(() =>
      fireEvent.pointerMove(thumb, { clientY: 20, pointerId: 1, buttons: 1 }),
    ).not.toThrow();

    expect(screen.queryByTestId('scrollbar')).toBe(null);
    expect(viewport.scrollTop).toBe(0);
  });

  it('handles the viewport unmounting from a user pointer-up callback', () => {
    const [mounted, setMounted] = signal(true);

    render(() => (
      <ScrollArea.Root>
        <Show when={mounted()}>
          <ScrollArea.Viewport
            data-testid="viewport"
            style={{ 'scroll-snap-type': 'y mandatory' }}
          />
        </Show>
        <ScrollArea.Scrollbar keepMounted>
          <ScrollArea.Thumb
            data-testid="thumb"
            onPointerUp={() => {
              setMounted(false);
              solidFlush();
            }}
          />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    ));

    const viewport = screen.getByTestId('viewport');
    const thumb = screen.getByTestId('thumb');
    stubPointerCapture(thumb);

    fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
    expect(viewport.style.scrollSnapType).toBe('none');

    expect(() => fireEvent.pointerUp(thumb, { pointerId: 1 })).not.toThrow();
    expect(screen.queryByTestId('viewport')).toBe(null);
  });

  describe('horizontal dragging', () => {
    async function renderHorizontal(direction: 'ltr' | 'rtl') {
      render(() => (
        <DirectionProvider direction={direction}>
          <ScrollArea.Root style={{ width: '200px', height: '200px', direction }}>
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <div style={{ width: '1000px', height: '200px' }} />
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar
              orientation="horizontal"
              data-testid="scrollbar"
              keepMounted
              style={{ display: 'flex', width: '200px', height: '10px' }}
            >
              <ScrollArea.Thumb data-testid="thumb" />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        </DirectionProvider>
      ));
      await settle();

      const viewport = screen.getByTestId('viewport');
      const scrollbar = screen.getByTestId('scrollbar');
      const thumb = screen.getByTestId('thumb');
      expect(thumb.offsetWidth).toBeGreaterThan(0);

      return { scrollbar, thumb, viewport };
    }

    it('updates LTR scroll position and pointer capture state', async () => {
      const { scrollbar, thumb, viewport } = await renderHorizontal('ltr');
      const setPointerCapture = vi.spyOn(thumb, 'setPointerCapture').mockImplementation(() => {});
      vi.spyOn(thumb, 'hasPointerCapture').mockReturnValue(true);
      const releasePointerCapture = vi
        .spyOn(thumb, 'releasePointerCapture')
        .mockImplementation(() => {});
      const rect = thumb.getBoundingClientRect();
      const clientX = rect.left + rect.width / 2;
      const clientY = rect.top + rect.height / 2;

      fireEvent.pointerDown(thumb, { button: 0, buttons: 1, clientX, clientY, pointerId: 1 });
      fireEvent.pointerMove(thumb, { buttons: 1, clientX: clientX + 20, clientY, pointerId: 1 });

      expect(setPointerCapture).toHaveBeenCalledTimes(1);
      expect(viewport.scrollLeft).toBeGreaterThan(0);
      expect(scrollbar).toHaveAttribute('data-scrolling');

      fireEvent.pointerUp(thumb, { button: 0, clientX: clientX + 20, clientY, pointerId: 1 });

      expect(releasePointerCapture).toHaveBeenCalled();
    });

    it('uses the negative RTL range and clears scrolling on pointer cancel', async () => {
      const { scrollbar, thumb, viewport } = await renderHorizontal('rtl');
      const rect = thumb.getBoundingClientRect();
      const clientX = rect.left + rect.width / 2;
      const clientY = rect.top + rect.height / 2;

      fireEvent.pointerDown(thumb, { button: 0, buttons: 1, clientX, clientY, pointerId: 1 });
      fireEvent.pointerMove(thumb, { buttons: 1, clientX: clientX - 20, clientY, pointerId: 1 });

      expect(viewport.scrollLeft).toBeLessThan(0);
      expect(scrollbar).toHaveAttribute('data-scrolling');
      expect(() => fireEvent.pointerCancel(thumb, { pointerId: 1 })).not.toThrow();
      expect(scrollbar).not.toHaveAttribute('data-scrolling');
    });
  });

  it('clears scrolling state on pointer cancel without releasing stale capture', async () => {
    render(() => (
      <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
        <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
          <div style={{ width: '200px', height: '1000px' }} />
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar orientation="vertical" data-testid="scrollbar" keepMounted>
          <ScrollArea.Thumb data-testid="thumb" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    ));
    await settle();

    const viewport = screen.getByTestId('viewport');
    const scrollbar = screen.getByTestId('scrollbar');
    const thumb = screen.getByTestId('thumb');

    Object.defineProperties(viewport, {
      clientHeight: { configurable: true, value: 200 },
      scrollHeight: { configurable: true, value: 1000 },
      scrollTop: { configurable: true, writable: true, value: 0 },
    });

    Object.defineProperties(scrollbar, {
      offsetHeight: { configurable: true, value: 200 },
    });

    Object.defineProperties(thumb, {
      offsetHeight: { configurable: true, value: 40 },
      setPointerCapture: { configurable: true, value: () => {} },
      hasPointerCapture: { configurable: true, value: () => false },
      releasePointerCapture: {
        configurable: true,
        value: () => {
          throw new Error('releasePointerCapture should not be called');
        },
      },
    });

    fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(thumb, { clientY: 20, pointerId: 1, buttons: 1 });

    expect(scrollbar).toHaveAttribute('data-scrolling');

    expect(() => fireEvent.pointerCancel(thumb, { pointerId: 1 })).not.toThrow();

    expect(scrollbar).not.toHaveAttribute('data-scrolling');
  });

  it('ends a drag whose release was missed instead of scrolling on hover', async () => {
    render(() => (
      <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
        <ScrollArea.Viewport
          data-testid="viewport"
          style={{ width: '100%', height: '100%', 'scroll-snap-type': 'y mandatory' }}
        >
          <div style={{ width: '200px', height: '1000px' }} />
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar
          orientation="vertical"
          keepMounted
          style={{ width: '10px', height: '200px' }}
        >
          <ScrollArea.Thumb data-testid="thumb" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    ));
    await settle();

    const viewport = screen.getByTestId('viewport');
    const thumb = screen.getByTestId('thumb');
    expect(thumb.offsetHeight).toBeGreaterThan(0);

    // The missed-release scenario means no capture is ever in effect.
    stubPointerCapture(thumb);

    fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
    expect(viewport.style.scrollSnapType).toBe('none');

    fireEvent.pointerMove(thumb, { clientY: 20, pointerId: 1, buttons: 1 });
    expect(viewport.scrollTop).toBeGreaterThan(0);
    const scrolled = viewport.scrollTop;

    // A different pointer hovering over the thumb must not end the active drag.
    fireEvent.pointerMove(thumb, { clientY: 60, pointerId: 2, buttons: 0 });
    expect(viewport.scrollTop).toBe(scrolled);
    expect(viewport.style.scrollSnapType).toBe('none');

    fireEvent.pointerMove(thumb, { clientY: 60, pointerId: 1, buttons: 1 });
    expect(viewport.scrollTop).toBeGreaterThan(scrolled);
    const continuedScroll = viewport.scrollTop;
    expect(thumb).toHaveAttribute('data-scrolling');

    // The release never arrived (e.g. pointer capture was lost mid-drag), so
    // the first buttonless move must end the drag rather than scroll. It must
    // clear the scrolling state immediately like a real release, not leave it
    // lingering until the scroll timeout fires.
    fireEvent.pointerMove(thumb, { clientY: 100, pointerId: 1, buttons: 0 });
    expect(viewport.scrollTop).toBe(continuedScroll);
    expect(viewport.style.scrollSnapType).toBe('y mandatory');
    expect(thumb).not.toHaveAttribute('data-scrolling');

    fireEvent.pointerMove(thumb, { clientY: 140, pointerId: 1, buttons: 0 });
    expect(viewport.scrollTop).toBe(continuedScroll);
  });

  it('clears horizontal scrolling state on pointer cancel', async () => {
    render(() => (
      <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
        <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
          <div style={{ width: '1000px', height: '200px' }} />
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar orientation="horizontal" data-testid="scrollbar" keepMounted>
          <ScrollArea.Thumb data-testid="thumb" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    ));
    await settle();

    const viewport = screen.getByTestId('viewport');
    const scrollbar = screen.getByTestId('scrollbar');
    const thumb = screen.getByTestId('thumb');

    Object.defineProperties(viewport, {
      clientWidth: { configurable: true, value: 200 },
      scrollWidth: { configurable: true, value: 1000 },
      scrollLeft: { configurable: true, writable: true, value: 0 },
    });

    Object.defineProperties(scrollbar, {
      offsetWidth: { configurable: true, value: 200 },
    });

    Object.defineProperties(thumb, {
      offsetWidth: { configurable: true, value: 40 },
      setPointerCapture: { configurable: true, value: () => {} },
      hasPointerCapture: { configurable: true, value: () => false },
      releasePointerCapture: {
        configurable: true,
        value: () => {
          throw new Error('releasePointerCapture should not be called');
        },
      },
    });

    fireEvent.pointerDown(thumb, { button: 0, clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(thumb, { clientX: 20, pointerId: 1, buttons: 1 });

    expect(scrollbar).toHaveAttribute('data-scrolling');

    expect(() => fireEvent.pointerCancel(thumb, { pointerId: 1 })).not.toThrow();

    expect(scrollbar).not.toHaveAttribute('data-scrolling');
  });

  describe('scroll snap', () => {
    function defineThumbPointerCapture(thumb: HTMLElement) {
      let capturedId: number | null = null;
      Object.defineProperties(thumb, {
        setPointerCapture: {
          configurable: true,
          value: (pointerId: number) => {
            capturedId = pointerId;
          },
        },
        hasPointerCapture: {
          configurable: true,
          value: (pointerId: number) => pointerId === capturedId,
        },
        releasePointerCapture: {
          configurable: true,
          value: (pointerId: number) => {
            if (pointerId === capturedId) {
              capturedId = null;
            }
          },
        },
      });
      return {
        dropCapture() {
          capturedId = null;
        },
      };
    }

    function renderWithSnap() {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport
            data-testid="viewport"
            style={{ width: '100%', height: '100%', 'scroll-snap-type': 'y mandatory' }}
          >
            <div style={{ width: '200px', height: '1000px' }} />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" keepMounted>
            <ScrollArea.Thumb data-testid="thumb" />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
    }

    it('disables viewport scroll snap while dragging and restores it on release', () => {
      renderWithSnap();

      const viewport = screen.getByTestId('viewport');
      const thumb = screen.getByTestId('thumb');
      defineThumbPointerCapture(thumb);

      fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
      expect(viewport.style.scrollSnapType).toBe('none');

      fireEvent.pointerUp(thumb, { pointerId: 1 });
      expect(viewport.style.scrollSnapType).toBe('y mandatory');
    });

    it('restores viewport scroll snap on pointer cancel', () => {
      renderWithSnap();

      const viewport = screen.getByTestId('viewport');
      const thumb = screen.getByTestId('thumb');
      defineThumbPointerCapture(thumb);

      fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
      expect(viewport.style.scrollSnapType).toBe('none');

      fireEvent.pointerCancel(thumb, { pointerId: 1 });
      expect(viewport.style.scrollSnapType).toBe('y mandatory');
    });

    it('ignores a second pointer while a drag is active', () => {
      renderWithSnap();

      const viewport = screen.getByTestId('viewport');
      const thumb = screen.getByTestId('thumb');
      defineThumbPointerCapture(thumb);

      fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
      fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 2 });
      expect(viewport.style.scrollSnapType).toBe('none');

      fireEvent.pointerUp(thumb, { pointerId: 2 });
      expect(viewport.style.scrollSnapType).toBe('none');

      fireEvent.pointerUp(thumb, { pointerId: 1 });
      expect(viewport.style.scrollSnapType).toBe('y mandatory');
    });

    it('lets a new pointer take over when capture was silently dropped', () => {
      renderWithSnap();

      const viewport = screen.getByTestId('viewport');
      const thumb = screen.getByTestId('thumb');
      const capture = defineThumbPointerCapture(thumb);

      fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 });
      expect(viewport.style.scrollSnapType).toBe('none');

      // The browser dropped capture without delivering `pointerup` or
      // `pointercancel`, and the contact's id never reappears (e.g. a lost
      // touch), so a new pointer must be able to take over the latched drag.
      capture.dropCapture();

      fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 2 });
      fireEvent.pointerUp(thumb, { pointerId: 2 });
      expect(viewport.style.scrollSnapType).toBe('y mandatory');
    });

    it('ignores non-primary pointer presses', () => {
      renderWithSnap();

      const viewport = screen.getByTestId('viewport');
      const thumb = screen.getByTestId('thumb');
      const setPointerCapture = vi.fn();
      Object.defineProperty(thumb, 'setPointerCapture', {
        configurable: true,
        value: setPointerCapture,
      });

      fireEvent.pointerDown(thumb, { button: 2, clientY: 0, pointerId: 1 });

      expect(viewport.style.scrollSnapType).toBe('y mandatory');
      expect(setPointerCapture).not.toHaveBeenCalled();
    });
  });

  describe('thumb size and position', () => {
    function renderVertical(contentHeight: number) {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '200px', height: `${contentHeight}px` }} />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" data-testid="scrollbar" keepMounted>
            <ScrollArea.Thumb data-testid="thumb" />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
    }

    it('is hidden until the scrollbar has been measured', async () => {
      renderVertical(1000);

      expect(screen.getByTestId('thumb').style.visibility).toBe('hidden');

      await settle();

      expect(screen.getByTestId('thumb').style.visibility).toBe('');
    });

    it('never shrinks below MIN_THUMB_SIZE', async () => {
      renderVertical(100000);
      await settle();

      expect(screen.getByTestId('scrollbar').style.getPropertyValue('--scroll-area-thumb-height')).toBe(
        '16px',
      );
    });

    it('translates the thumb proportionally to the scroll position', async () => {
      renderVertical(1000);
      await settle();

      const viewport = screen.getByTestId('viewport');
      // 200px track, 40px thumb: 160px of travel over 800px of scroll.
      fireEvent.scroll(viewport, { target: { scrollTop: 400 } });

      expect(screen.getByTestId('thumb').style.transform).toBe('translate3d(0px, 80px, 0px)');
    });
  });

  describe('data-scrolling attribute', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    async function tick(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      flush();
    }

    it('adds [data-scrolling] attribute when viewport is scrolled in the correct direction', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" keepMounted>
            <ScrollArea.Thumb data-testid="vertical" />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal" keepMounted>
            <ScrollArea.Thumb data-testid="horizontal" />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
      await settle();

      const verticalThumb = screen.getByTestId('vertical');
      const horizontalThumb = screen.getByTestId('horizontal');
      const viewport = screen.getByTestId('viewport');

      expect(verticalThumb).not.toHaveAttribute('data-scrolling');
      expect(horizontalThumb).not.toHaveAttribute('data-scrolling');

      fireEvent.pointerEnter(viewport);
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      expect(verticalThumb).toHaveAttribute('data-scrolling', '');
      expect(horizontalThumb).not.toHaveAttribute('data-scrolling');

      await tick(SCROLL_TIMEOUT - 1);

      expect(verticalThumb).toHaveAttribute('data-scrolling', '');
      expect(horizontalThumb).not.toHaveAttribute('data-scrolling');

      fireEvent.pointerEnter(viewport);
      fireEvent.scroll(viewport, { target: { scrollLeft: 1 } });

      await tick(1);

      expect(verticalThumb).not.toHaveAttribute('data-scrolling');
      expect(horizontalThumb).toHaveAttribute('data-scrolling');

      await tick(SCROLL_TIMEOUT - 2);

      expect(verticalThumb).not.toHaveAttribute('data-scrolling');
      expect(horizontalThumb).toHaveAttribute('data-scrolling');

      await tick(1);

      expect(verticalThumb).not.toHaveAttribute('data-scrolling');
      expect(horizontalThumb).not.toHaveAttribute('data-scrolling');
    });
  });
});
