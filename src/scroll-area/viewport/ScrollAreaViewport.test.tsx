// Port of packages/react/src/scroll-area/viewport/ScrollAreaViewport.test.tsx
// Solid: rendered with `test-utils`; `useState`/`flushSync` become signals and `flush`;
// `clock.withFakeTimers()` becomes `vi.useFakeTimers()`; `act` + `flushMicrotasks` become awaited
// microtasks and `flush`; `user.click` becomes `fireEvent.click`.
// Dropped: 'registers its CSS properties before layout effects in the same commit run' (React
// insertion-effect ordering; it also needs `vi.resetModules`, which would load a second Solid
// instance).
import type { CDPSession } from '@vitest/browser-playwright';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Errored, flush as solidFlush, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor, waitSingleFrame } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { isJSDOM } from '../../base-utils/testUtils';
import { platform } from '../../base-utils/platform';
import { ownerDocument } from '../../base-utils/owner';
import { DirectionProvider } from '../../direction-provider';
import { ScrollArea } from '..';
import { SCROLL_TIMEOUT } from '../constants';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  for (let i = 0; i < 5; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

function useFakeTimers() {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(async () => {
    await vi.runOnlyPendingTimersAsync();
    vi.useRealTimers();
  });
}

describe('<ScrollArea.Viewport />', () => {
  describeConformance((props) => <ScrollArea.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <ScrollArea.Root>{node()}</ScrollArea.Root>);
    },
  }));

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

  describe.skipIf(isJSDOM)('without the Web Animations API', () => {
    useFakeTimers();

    it('does not throw after mount', () => {
      render(() => (
        <ScrollArea.Root>
          <ScrollArea.Viewport
            ref={(node: HTMLDivElement) => {
              if (node) {
                Object.defineProperties(node, {
                  getAnimations: { configurable: true, value: undefined },
                });
              }
            }}
          />
        </ScrollArea.Root>
      ));

      expect(() => vi.runAllTimers()).not.toThrow();
    });
  });

  describe.skipIf(isJSDOM)('subtree animations', () => {
    afterEach(() => vi.restoreAllMocks());

    it.skipIf(!platform.engine.blink)(
      'releases a completed animation target while another animation is paused',
      async () => {
        const { cdp } = await import('vitest/browser');
        const session = cdp() as CDPSession;
        let targetRef: WeakRef<HTMLDivElement> | undefined;
        let animationsRead = false;

        render(() => (
          <ScrollArea.Root>
            <ScrollArea.Viewport
              data-testid="viewport"
              ref={(node: HTMLDivElement) => {
                if (!node || node.firstElementChild) {
                  return;
                }

                const target = ownerDocument(node).createElement('div');
                const pausedTarget = ownerDocument(node).createElement('div');
                node.append(target, pausedTarget);
                targetRef = new WeakRef(target);

                for (const element of [target, pausedTarget]) {
                  element
                    .animate({ opacity: [0, 1] }, { duration: 1000, fill: 'forwards' })
                    .pause();
                }

                // A spy would retain the Animation objects in its recorded results.
                const getAnimations = node.getAnimations.bind(node);
                node.getAnimations = (options) => {
                  animationsRead = true;
                  return getAnimations(options);
                };
              }}
            />
          </ScrollArea.Root>
        ));

        await waitFor(() => expect(animationsRead).toBe(true));

        const viewport = screen.getByTestId('viewport');
        viewport.firstElementChild!.getAnimations()[0].finish();
        await flushMicrotasks();
        viewport.firstElementChild!.remove();
        await waitSingleFrame();

        await session.send('HeapProfiler.collectGarbage');

        expect(targetRef!.deref()).toBeUndefined();
        expect(viewport.firstElementChild!.getAnimations()[0].playState).toBe('paused');
      },
    );

    it.each([
      ['no infinite animation', undefined],
      ['infinite iterations', { iterations: Infinity }],
      ['infinite duration', { duration: Infinity, iterations: 1 }],
    ] as const)(
      'recomputes overflow after a subtree animation finishes with %s',
      async (_description, infiniteTiming) => {
        vi.spyOn(ResizeObserver.prototype, 'observe').mockImplementation(() => {});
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
                if (node) {
                  Object.defineProperties(node, {
                    clientHeight: { configurable: true, value: 100 },
                    clientWidth: { configurable: true, value: 100 },
                    scrollHeight: { configurable: true, value: 100 },
                    scrollWidth: { configurable: true, get: () => scrollWidth },
                    getAnimations: { configurable: true, value: getAnimations },
                  });
                }
              }}
            />
            <ScrollArea.Scrollbar orientation="horizontal" keepMounted>
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        ));

        const root = screen.getByTestId('root');
        await waitFor(() => expect(getAnimations).toHaveBeenCalled());
        expect(root).not.toHaveAttribute('data-has-overflow-x');

        scrollWidth = 1000;
        resolveAnimation();
        await finished;
        await flushMicrotasks();

        await waitFor(() => expect(root).toHaveAttribute('data-has-overflow-x'));
      },
    );

    it('ignores an animation finishing after its viewport unmounts', async () => {
      let resolveAnimation: () => void = () => {};
      const finished = new Promise<void>((resolve) => {
        resolveAnimation = resolve;
      });
      const getAnimations = vi.fn(() => [{ finished }] as unknown as Animation[]);

      function App() {
        const [mounted, setMounted] = signal(true);

        return (
          <>
            <button type="button" onClick={() => setMounted(false)}>
              unmount
            </button>
            <ScrollArea.Root>
              <Show when={mounted()}>
                <ScrollArea.Viewport
                  data-testid="viewport"
                  ref={(node: HTMLDivElement) => {
                    if (node) {
                      Object.defineProperty(node, 'getAnimations', {
                        configurable: true,
                        value: getAnimations,
                      });
                    }
                  }}
                />
              </Show>
            </ScrollArea.Root>
          </>
        );
      }

      render(() => <App />);
      await waitFor(() => expect(getAnimations).toHaveBeenCalled());

      fireEvent.click(screen.getByRole('button', { name: 'unmount' }));
      expect(screen.queryByTestId('viewport')).toBe(null);

      resolveAnimation();
      await finished;
      await flushMicrotasks();
    });
  });

  describe('data-scrolling attribute', () => {
    useFakeTimers();

    async function tick(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      flush();
    }

    it('adds [data-scrolling] attribute when viewport is scrolled', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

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

    it('ignores data-scrolling during programmatic scroll', () => {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport
            data-testid="viewport"
            style={{ width: '100%', height: '100%', 'pointer-events': 'none' }}
          >
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

      // No user interaction before the scroll event, as with `scrollTo()`.
      // `pointer-events: none` isolates this from the browser's real pointer.
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      expect(viewport).not.toHaveAttribute('data-scrolling');
    });

    it('adds [data-scrolling] in touch modality even when the gesture delivers no events', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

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
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

      fireEvent.pointerDown(viewport, { pointerType: 'mouse' });

      await tick(200);
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      await tick(SCROLL_TIMEOUT);

      expect(viewport).not.toHaveAttribute('data-scrolling');
    });

    it('restores programmatic scroll suppression after modality flips back to mouse', async () => {
      render(() => (
        <ScrollArea.Root data-testid="root" style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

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
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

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

  describe.skipIf(isJSDOM)('overflow data attributes (viewport)', () => {
    const VIEWPORT_SIZE = 200;
    const SCROLLABLE_CONTENT_SIZE = 1000;

    it('applies data attributes on viewport', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: `${VIEWPORT_SIZE}px`, height: `${VIEWPORT_SIZE}px` }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{
                width: `${SCROLLABLE_CONTENT_SIZE}px`,
                height: `${SCROLLABLE_CONTENT_SIZE}px`,
              }}
            />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

      await waitFor(() => {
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
    });
  });

  describe.skipIf(isJSDOM)('viewport hidden at mount', () => {
    it('reads no viewport layout inside a content-visibility: hidden parent and measures once it is revealed', async () => {
      // Reading layout inside a skipped subtree forces the browser to lay it out.
      const scrollHeightGetter = vi.spyOn(Element.prototype, 'scrollHeight', 'get');
      const clientHeightGetter = vi.spyOn(Element.prototype, 'clientHeight', 'get');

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
      await waitSingleFrame();

      const viewport = screen.getByTestId('viewport');
      const viewportReads = () =>
        [...scrollHeightGetter.mock.contexts, ...clientHeightGetter.mock.contexts].filter(
          (element) => element === viewport,
        ).length;

      expect(viewportReads()).toBe(0);
      expect(viewport).not.toHaveAttribute('data-has-overflow-y');
      expect(screen.queryByTestId('scrollbar')).toBe(null);

      screen.getByTestId('container').style.setProperty('content-visibility', 'visible');

      await waitFor(() => {
        expect(viewport).toHaveAttribute('data-has-overflow-y');
      });
      expect(viewportReads()).toBeGreaterThan(0);
      expect(screen.getByTestId('scrollbar')).toBeVisible();
    });
  });

  // Only Safari reports an out-of-range `scrollTop`/`scrollLeft` while rubber-banding, and the
  // browser clamps the property on assignment, so the getter is mocked to emulate it against
  // real layout.
  describe.skipIf(isJSDOM)('overscroll feedback', () => {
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

      const viewport = screen.getByTestId('viewport') as HTMLDivElement;
      const scrollbar = screen.getByTestId('scrollbar');
      const thumb = screen.getByTestId('thumb');
      const axis = orientation === 'vertical' ? 'height' : 'width';
      await waitFor(() => expect(thumb.getBoundingClientRect()[axis]).toBeGreaterThan(0));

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
      await waitFor(() => expect(thumb.getBoundingClientRect().height).toBeLessThan(restingHeight));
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

      await waitFor(() => expect(thumb.getBoundingClientRect().height).toBeLessThan(restingHeight));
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
      await waitFor(() => expect(thumb.getBoundingClientRect().height).toBeLessThan(restingHeight));

      overscroll(viewport, 'scrollTop', 100);
      await waitFor(() =>
        expect(thumb.getBoundingClientRect().height).toBeCloseTo(restingHeight, 0),
      );
    });

    it('shrinks and pins the horizontal thumb to the inline start while overscrolling (LTR)', async () => {
      const { viewport, scrollbar, thumb } = await renderScrollArea('horizontal');

      const restingWidth = thumb.getBoundingClientRect().width;

      overscroll(viewport, 'scrollLeft', -50);

      await waitFor(() => expect(thumb.getBoundingClientRect().width).toBeLessThan(restingWidth));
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

      await waitFor(() => expect(thumb.getBoundingClientRect().width).toBeLessThan(restingWidth));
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

      await waitFor(() => expect(thumb.getBoundingClientRect().width).toBeLessThan(restingWidth));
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

      await waitFor(() => expect(thumb.getBoundingClientRect().width).toBeLessThan(restingWidth));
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
