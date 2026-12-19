// Port of packages/react/src/scroll-area/viewport/ScrollAreaViewport.test.tsx
// Dropped: "registers its CSS properties before layout effects in the same commit run" (React
// insertion-effect ordering; Solid registers them during setup, and `vi.resetModules` would load a
// second Solid instance); "releases a completed animation target while another animation is paused"
// (Chromium-only GC check over CDP). The browser-only blocks run against the emulated layout in
// `../test-layout`; a resize observation the browser delivers when content is revealed is delivered
// with `notifyResize()`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Errored, flush as solidFlush, Show } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { DirectionProvider } from '../../direction-provider';
import { ScrollArea } from '..';
import { SCROLL_TIMEOUT } from '../constants';
import {
  layoutGetterSpy,
  notifyResize,
  settle,
  skipInitialResizeObservation,
  useScrollAreaLayout,
} from '../test-layout';
import { describeConformance } from '../../../test/describeConformance';

describe('<ScrollArea.Viewport />', () => {
  describeConformance((props) => <ScrollArea.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <ScrollArea.Root>{node()}</ScrollArea.Root>);
    },
  }));

  useScrollAreaLayout();

  it('only hides scrollbars with ::-webkit-scrollbar where scrollbar-width is unsupported', () => {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport data-testid="viewport" />
      </ScrollArea.Root>
    ));

    const gatedRule =
      '@supports not (scrollbar-width:none){.base-ui-disable-scrollbar::-webkit-scrollbar{display:none}}';
    const styles = Array.from(
      document.querySelectorAll('style'),
      (element) => element.textContent,
    ).join('');

    expect(screen.getByTestId('viewport')).toHaveClass('base-ui-disable-scrollbar');
    expect(styles).toContain(`.base-ui-disable-scrollbar{scrollbar-width:none}${gatedRule}`);
    expect(styles.split(gatedRule).join('')).not.toContain('::-webkit-scrollbar');
  });

  it('does not use a presentational role on the focusable viewport', () => {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport tabindex={0} data-testid="viewport" />
      </ScrollArea.Root>
    ));

    const viewport = screen.getByTestId('viewport');

    expect(viewport).not.toHaveAttribute('role', 'presentation');
    expect(viewport).toHaveAttribute('tabindex', '0');
  });

  it('handles a user scroll callback unmounting the viewport', () => {
    const [mounted, setMounted] = signal(true);

    render(() => (
      <ScrollArea.Root>
        <Show when={mounted()}>
          <ScrollArea.Viewport
            data-testid="viewport"
            onScroll={() => {
              setMounted(false);
              solidFlush();
            }}
          />
        </Show>
      </ScrollArea.Root>
    ));

    expect(() => fireEvent.scroll(screen.getByTestId('viewport'))).not.toThrow();
    expect(screen.queryByTestId('viewport')).toBe(null);
  });

  describe('without the Web Animations API', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('does not throw after mount', () => {
      render(() => (
        <ScrollArea.Root>
          <ScrollArea.Viewport
            ref={(node: HTMLDivElement) => {
              Object.defineProperties(node, {
                getAnimations: { configurable: true, value: undefined },
              });
            }}
          />
        </ScrollArea.Root>
      ));

      expect(() => vi.runOnlyPendingTimers()).not.toThrow();
    });
  });

  describe('subtree animations', () => {
    it.each([
      ['no infinite animation', undefined],
      ['infinite iterations', { iterations: Infinity }],
      ['infinite duration', { duration: Infinity, iterations: 1 }],
    ] as const)(
      'recomputes overflow after a subtree animation finishes with %s',
      async (_description, infiniteTiming) => {
        skipInitialResizeObservation();
        let scrollWidth = 100;
        let resolveAnimation: () => void = () => {};
        const finished = new Promise<void>((resolve) => {
          resolveAnimation = resolve;
        });
        const getAnimations = vi.fn(
          () =>
            [
              { finished },
              ...(infiniteTiming
                ? [
                    {
                      finished: new Promise<void>(() => {}),
                      effect: { getTiming: () => infiniteTiming },
                    },
                  ]
                : []),
            ] as unknown as Animation[],
        );

        render(() => (
          <ScrollArea.Root data-testid="root">
            <ScrollArea.Viewport
              ref={(node: HTMLDivElement) => {
                Object.defineProperties(node, {
                  clientHeight: { configurable: true, value: 100 },
                  clientWidth: { configurable: true, value: 100 },
                  scrollHeight: { configurable: true, value: 100 },
                  scrollWidth: { configurable: true, get: () => scrollWidth },
                  getAnimations: { configurable: true, value: getAnimations },
                });
              }}
            />
            <ScrollArea.Scrollbar orientation="horizontal" keepMounted>
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        ));
        await settle();
        // The animation check waits a task.
        await new Promise((resolve) => setTimeout(resolve, 0));

        const root = screen.getByTestId('root');
        expect(getAnimations).toHaveBeenCalled();
        expect(root).not.toHaveAttribute('data-has-overflow-x');

        scrollWidth = 1000;
        resolveAnimation();
        await finished;
        await settle();

        expect(root).toHaveAttribute('data-has-overflow-x');
      },
    );

    it('ignores an animation finishing after its viewport unmounts', async () => {
      let resolveAnimation: () => void = () => {};
      const finished = new Promise<void>((resolve) => {
        resolveAnimation = resolve;
      });
      const getAnimations = vi.fn(() => [{ finished }] as unknown as Animation[]);
      const [mounted, setMounted] = signal(true);

      render(() => (
        <>
          <button type="button" onClick={() => setMounted(false)}>
            unmount
          </button>
          <ScrollArea.Root>
            <Show when={mounted()}>
              <ScrollArea.Viewport
                data-testid="viewport"
                ref={(node: HTMLDivElement) => {
                  Object.defineProperty(node, 'getAnimations', {
                    configurable: true,
                    value: getAnimations,
                  });
                }}
              />
            </Show>
          </ScrollArea.Root>
        </>
      ));
      await settle();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(getAnimations).toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'unmount' }));
      expect(screen.queryByTestId('viewport')).toBe(null);

      resolveAnimation();
      await finished;
      await settle();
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

    async function renderArea(viewportStyle: Record<string, string> = {}) {
      render(() => (
        <ScrollArea.Root data-testid="root" style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport
            data-testid="viewport"
            style={{ width: '100%', height: '100%', ...viewportStyle }}
          >
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));
      await settle();
      return { root: screen.getByTestId('root'), viewport: screen.getByTestId('viewport') };
    }

    it('adds [data-scrolling] attribute when viewport is scrolled', async () => {
      const { viewport } = await renderArea();

      expect(viewport).not.toHaveAttribute('data-scrolling');

      fireEvent.pointerEnter(viewport);
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      expect(viewport).toHaveAttribute('data-scrolling', '');

      await tick(SCROLL_TIMEOUT);

      expect(viewport).not.toHaveAttribute('data-scrolling');

      // Test horizontal scrolling
      fireEvent.pointerEnter(viewport);
      fireEvent.scroll(viewport, { target: { scrollLeft: 1 } });

      expect(viewport).toHaveAttribute('data-scrolling', '');

      await tick(SCROLL_TIMEOUT);

      expect(viewport).not.toHaveAttribute('data-scrolling');
    });

    it('ignores data-scrolling during programmatic scroll', async () => {
      const { viewport } = await renderArea({ 'pointer-events': 'none' });

      // No user interaction before the scroll event, as with `scrollTo()`.
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      expect(viewport).not.toHaveAttribute('data-scrolling');
    });

    it('adds [data-scrolling] in touch modality even when the gesture delivers no events', async () => {
      const { viewport } = await renderArea();

      // The initial touch is delivered normally and establishes touch modality.
      fireEvent.pointerDown(viewport, { pointerType: 'touch' });

      // A touch that catches an in-flight momentum scroll or rubber-band
      // bounce is consumed natively by WebKit: no touch/pointer events fire
      // for the whole gesture, only scroll events after an arbitrary pause.
      await tick(200);
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      expect(viewport).toHaveAttribute('data-scrolling', '');

      await tick(SCROLL_TIMEOUT);

      expect(viewport).not.toHaveAttribute('data-scrolling');
    });

    it('keeps ignoring programmatic scrolls in mouse modality', async () => {
      const { viewport } = await renderArea();

      fireEvent.pointerDown(viewport, { pointerType: 'mouse' });

      await tick(200);
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      await tick(SCROLL_TIMEOUT);

      expect(viewport).not.toHaveAttribute('data-scrolling');
    });

    it('restores programmatic scroll suppression after modality flips back to mouse', async () => {
      const { root, viewport } = await renderArea();

      fireEvent.pointerDown(viewport, { pointerType: 'touch' });
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      expect(viewport).toHaveAttribute('data-scrolling', '');

      await tick(SCROLL_TIMEOUT);

      expect(viewport).not.toHaveAttribute('data-scrolling');

      // A mouse pointermove on the root (not the viewport, whose own
      // handlers mark user interaction) switches back to mouse modality.
      fireEvent.pointerMove(root, { pointerType: 'mouse' });
      fireEvent.scroll(viewport, { target: { scrollTop: 2 } });

      expect(viewport).not.toHaveAttribute('data-scrolling');
    });

    it('removes [data-scrolling] after timeout', async () => {
      const { viewport } = await renderArea();

      // Start scrolling
      fireEvent.pointerEnter(viewport);
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      expect(viewport).toHaveAttribute('data-scrolling', '');

      // Wait less than timeout - should still be scrolling
      await tick(SCROLL_TIMEOUT - 1);

      expect(viewport).toHaveAttribute('data-scrolling', '');

      // Wait for remaining timeout
      await tick(1);

      expect(viewport).not.toHaveAttribute('data-scrolling');
    });
  });

  describe('overflow data attributes (viewport)', () => {
    it('applies data attributes on viewport', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));
      await settle();

      const viewport = screen.getByTestId('viewport');

      expect({
        hasOverflowX: viewport.hasAttribute('data-has-overflow-x'),
        hasOverflowY: viewport.hasAttribute('data-has-overflow-y'),
        overflowXStart: viewport.hasAttribute('data-overflow-x-start'),
        overflowXEnd: viewport.hasAttribute('data-overflow-x-end'),
        overflowYStart: viewport.hasAttribute('data-overflow-y-start'),
        overflowYEnd: viewport.hasAttribute('data-overflow-y-end'),
      }).toEqual({
        hasOverflowX: true,
        hasOverflowY: true,
        overflowXStart: false,
        overflowXEnd: true,
        overflowYStart: false,
        overflowYEnd: true,
      });
    });

    it('keeps an empty viewport out of the tab order', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '100px', height: '100px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));
      await settle();

      expect(screen.getByTestId('viewport')).toHaveAttribute('tabindex', '-1');
    });
  });

  describe('viewport hidden at mount', () => {
    it('reads no viewport layout inside a content-visibility: hidden parent and measures once it is revealed', async () => {
      // Reading layout inside a skipped subtree forces the browser to lay it out.
      // Solid: the emulated layout already spies on these getters.
      const scrollHeightGetter = layoutGetterSpy('scrollHeight');
      const clientHeightGetter = layoutGetterSpy('clientHeight');

      render(() => (
        <div data-testid="container" style={{ 'content-visibility': 'hidden' }}>
          <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <ScrollArea.Content>
                <div style={{ height: '1000px' }} />
              </ScrollArea.Content>
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar data-testid="scrollbar">
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        </div>
      ));
      await settle();

      const viewport = screen.getByTestId('viewport');
      const viewportReads = () =>
        [...scrollHeightGetter.mock.contexts, ...clientHeightGetter.mock.contexts].filter(
          (element) => element === viewport,
        ).length;

      expect(viewportReads()).toBe(0);
      expect(viewport).not.toHaveAttribute('data-has-overflow-y');
      expect(screen.queryByTestId('scrollbar')).toBe(null);

      screen.getByTestId('container').style.setProperty('content-visibility', 'visible');
      // The browser's resize observation of the revealed viewport.
      notifyResize();
      await settle();

      expect(viewport).toHaveAttribute('data-has-overflow-y');
      expect(viewportReads()).toBeGreaterThan(0);
      expect(screen.getByTestId('scrollbar')).toBeVisible();
    });
  });

  // Only Safari reports an out-of-range `scrollTop`/`scrollLeft` while rubber-banding, and the
  // browser clamps the property on assignment, so the getter is mocked to emulate it.
  describe('overscroll feedback', () => {
    const VIEWPORT_SIZE = 200;
    const CONTENT_SIZE = 1000;
    const MAX_SCROLL = CONTENT_SIZE - VIEWPORT_SIZE;

    async function renderScrollArea(
      orientation: 'vertical' | 'horizontal',
      textDirection: 'ltr' | 'rtl' = 'ltr',
    ) {
      render(() => (
        <DirectionProvider direction={textDirection}>
          <ScrollArea.Root
            style={{
              width: `${VIEWPORT_SIZE}px`,
              height: `${VIEWPORT_SIZE}px`,
              direction: textDirection,
            }}
          >
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <div
                style={{
                  width: orientation === 'horizontal' ? `${CONTENT_SIZE}px` : '100%',
                  height: orientation === 'vertical' ? `${CONTENT_SIZE}px` : '100%',
                }}
              />
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar orientation={orientation} data-testid="scrollbar" keepMounted>
              <ScrollArea.Thumb data-testid="thumb" />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        </DirectionProvider>
      ));
      await settle();

      const viewport = screen.getByTestId('viewport') as HTMLDivElement;
      const scrollbar = screen.getByTestId('scrollbar');
      const thumb = screen.getByTestId('thumb');
      const axis = orientation === 'vertical' ? 'height' : 'width';
      expect(thumb.getBoundingClientRect()[axis]).toBeGreaterThan(0);

      return { viewport, scrollbar, thumb };
    }

    function overscroll(viewport: HTMLDivElement, prop: 'scrollTop' | 'scrollLeft', value: number) {
      Object.defineProperty(viewport, prop, { configurable: true, get: () => value });
      fireEvent.scroll(viewport);
    }

    it('shrinks and pins the thumb to the start edge while overscrolling past the top', async () => {
      const { viewport, scrollbar, thumb } = await renderScrollArea('vertical');

      const restingHeight = thumb.getBoundingClientRect().height;

      overscroll(viewport, 'scrollTop', -50);

      // Shrinks, but damped by the content length rather than subtracting the raw pixels
      // (a 1:1 subtraction of 50px would collapse this thumb to its minimum size).
      expect(thumb.getBoundingClientRect().height).toBeLessThan(restingHeight);
      expect(thumb.getBoundingClientRect().height).toBeGreaterThan(restingHeight * 0.9);
      // Pinned to the top edge of the track.
      expect(thumb.getBoundingClientRect().top).toBeCloseTo(
        scrollbar.getBoundingClientRect().top,
        0,
      );
    });

    it('shrinks and pins the thumb to the end edge while overscrolling past the bottom', async () => {
      const { viewport, scrollbar, thumb } = await renderScrollArea('vertical');

      const restingHeight = thumb.getBoundingClientRect().height;

      overscroll(viewport, 'scrollTop', MAX_SCROLL + 50);

      expect(thumb.getBoundingClientRect().height).toBeLessThan(restingHeight);
      expect(thumb.getBoundingClientRect().height).toBeGreaterThan(restingHeight * 0.9);
      // Pinned to the bottom edge of the track.
      expect(thumb.getBoundingClientRect().bottom).toBeCloseTo(
        scrollbar.getBoundingClientRect().bottom,
        0,
      );
    });

    it('restores the resting thumb size once the viewport settles back into range', async () => {
      const { viewport, thumb } = await renderScrollArea('vertical');

      const restingHeight = thumb.getBoundingClientRect().height;

      overscroll(viewport, 'scrollTop', -50);
      expect(thumb.getBoundingClientRect().height).toBeLessThan(restingHeight);

      overscroll(viewport, 'scrollTop', 100);
      expect(thumb.getBoundingClientRect().height).toBeCloseTo(restingHeight, 0);
    });

    it('shrinks and pins the horizontal thumb to the inline start while overscrolling (LTR)', async () => {
      const { viewport, scrollbar, thumb } = await renderScrollArea('horizontal');

      const restingWidth = thumb.getBoundingClientRect().width;

      overscroll(viewport, 'scrollLeft', -50);

      expect(thumb.getBoundingClientRect().width).toBeLessThan(restingWidth);
      expect(thumb.getBoundingClientRect().width).toBeGreaterThan(restingWidth * 0.9);
      // Inline start is the left edge in LTR.
      expect(thumb.getBoundingClientRect().left).toBeCloseTo(
        scrollbar.getBoundingClientRect().left,
        0,
      );
    });

    it('shrinks and pins the horizontal thumb to the inline end while overscrolling (LTR)', async () => {
      const { viewport, scrollbar, thumb } = await renderScrollArea('horizontal');

      const restingWidth = thumb.getBoundingClientRect().width;

      overscroll(viewport, 'scrollLeft', MAX_SCROLL + 50);

      expect(thumb.getBoundingClientRect().width).toBeLessThan(restingWidth);
      expect(thumb.getBoundingClientRect().width).toBeGreaterThan(restingWidth * 0.9);
      // Inline end is the right edge in LTR.
      expect(thumb.getBoundingClientRect().right).toBeCloseTo(
        scrollbar.getBoundingClientRect().right,
        0,
      );
    });

    it('shrinks and pins the horizontal thumb to the inline start while overscrolling (RTL)', async () => {
      const { viewport, scrollbar, thumb } = await renderScrollArea('horizontal', 'rtl');

      const restingWidth = thumb.getBoundingClientRect().width;

      // RTL scrolls from 0 toward `-MAX_SCROLL`; overscrolling the inline start goes positive.
      overscroll(viewport, 'scrollLeft', 50);

      expect(thumb.getBoundingClientRect().width).toBeLessThan(restingWidth);
      expect(thumb.getBoundingClientRect().width).toBeGreaterThan(restingWidth * 0.9);
      // Inline start is the right edge in RTL.
      expect(thumb.getBoundingClientRect().right).toBeCloseTo(
        scrollbar.getBoundingClientRect().right,
        0,
      );
    });

    it('shrinks and pins the horizontal thumb to the inline end while overscrolling (RTL)', async () => {
      const { viewport, scrollbar, thumb } = await renderScrollArea('horizontal', 'rtl');

      const restingWidth = thumb.getBoundingClientRect().width;

      // RTL overscroll past the inline end goes beyond `-MAX_SCROLL`.
      overscroll(viewport, 'scrollLeft', -(MAX_SCROLL + 50));

      expect(thumb.getBoundingClientRect().width).toBeLessThan(restingWidth);
      expect(thumb.getBoundingClientRect().width).toBeGreaterThan(restingWidth * 0.9);
      // Inline end is the left edge in RTL.
      expect(thumb.getBoundingClientRect().left).toBeCloseTo(
        scrollbar.getBoundingClientRect().left,
        0,
      );
    });
  });

  // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
  it('throws a descriptive error when rendered outside <ScrollArea.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <ScrollArea.Viewport />
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'ScrollAreaRootContext is missing. ScrollArea parts must be placed within <ScrollArea.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
