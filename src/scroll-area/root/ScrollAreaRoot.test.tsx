// Port of packages/react/src/scroll-area/root/ScrollAreaRoot.test.tsx
// Solid: `rerender`/`useState` become signals, `user.click` becomes `fireEvent.click`,
// `act`/`flushMicrotasks` become `flushMicrotasks()` below (microtasks, then a Solid flush), and so
// does the microtask drain of upstream's async `await render(...)` where parts mount from the
// viewport's mount-time `queueMicrotask(computeThumbPosition)`. Style
// numbers get explicit `px`, and clock fake timers become `vi.useFakeTimers()`.
// 'does not re-render parts on scroll when the corner size is unchanged': Solid has no re-renders,
// so the probe counts re-runs of an effect that reads the root context instead of React commits.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEffect, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { isJSDOM } from '../../base-utils/testUtils';
import { DirectionProvider } from '../../direction-provider';
import { ScrollArea } from '..';
import { SCROLL_TIMEOUT } from '../constants';
import { useScrollAreaRootContext } from './ScrollAreaRootContext';
import { describeConformance } from '../../../test/describeConformance';

const VIEWPORT_SIZE = 200;
const SCROLLABLE_CONTENT_SIZE = 1000;
const SCROLLBAR_WIDTH = 10;
const SCROLLBAR_HEIGHT = 10;

const px = (value: number) => `${value}px`;

function getAttributeFlags(element: Element, names: string[]) {
  return Object.fromEntries(names.map((name) => [name, element.hasAttribute(name)]));
}

async function flushMicrotasks() {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
    flush();
  }
}

async function withMockResizeObserver(run: (notifyResizeObserver: () => void) => Promise<void>) {
  const originalResizeObserver = window.ResizeObserver;
  const observers = new Set<ResizeObserverMock>();

  class ResizeObserverMock implements ResizeObserver {
    callback: ResizeObserverCallback;

    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }

    observe() {
      observers.add(this);
    }

    unobserve() {}

    disconnect() {
      observers.delete(this);
    }

    takeRecords() {
      return [];
    }
  }

  window.ResizeObserver = ResizeObserverMock;

  try {
    await run(() => {
      expect(observers.size).toBeGreaterThan(0);
      observers.forEach((observer) => observer.callback([], observer));
      flush();
    });
  } finally {
    window.ResizeObserver = originalResizeObserver;
  }
}

describe('<ScrollArea.Root />', () => {
  describeConformance((props) => <ScrollArea.Root {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render,
  }));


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

    it('adds [data-scrolling] attribute when viewport is scrolled', async () => {
      render(() => (
        <ScrollArea.Root data-testid="root" style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      ));

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      expect(root).not.toHaveAttribute('data-scrolling');

      fireEvent.pointerEnter(viewport);
      fireEvent.scroll(viewport, { target: { scrollTop: 1 } });

      expect(root).toHaveAttribute('data-scrolling', '');

      await tick(SCROLL_TIMEOUT);

      expect(root).not.toHaveAttribute('data-scrolling');

      // Test horizontal scrolling
      fireEvent.pointerEnter(viewport);
      fireEvent.scroll(viewport, { target: { scrollLeft: 1 } });

      expect(root).toHaveAttribute('data-scrolling', '');

      await tick(SCROLL_TIMEOUT);

      expect(root).not.toHaveAttribute('data-scrolling');
    });
  });

  describe.skipIf(isJSDOM)('sizing', () => {
    it('recomputes thumb size when becoming visible without requiring scroll', async () => {
      function App() {
        const [visible, setVisible] = signal(false);

        return (
          <>
            <button type="button" onClick={() => setVisible(true)}>
              show
            </button>
            <div style={{ display: visible() ? 'block' : 'none' }}>
              <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
                <ScrollArea.Viewport
                  data-testid="viewport"
                  style={{ width: '100%', height: '100%' }}
                >
                  <div
                    style={{
                      width: px(SCROLLABLE_CONTENT_SIZE),
                      height: px(SCROLLABLE_CONTENT_SIZE),
                    }}
                  />
                </ScrollArea.Viewport>
                <ScrollArea.Scrollbar orientation="vertical" style={{ display: 'flex' }}>
                  <ScrollArea.Thumb data-testid="vertical-thumb" style={{ 'padding-block': '8px' }} />
                </ScrollArea.Scrollbar>
              </ScrollArea.Root>
            </div>
          </>
        );
      }

      render(() => <App />);

      fireEvent.click(screen.getByRole('button', { name: 'show' }));

      const verticalThumb = await screen.findByTestId('vertical-thumb');

      await waitFor(() => {
        expect(
          getComputedStyle(verticalThumb).getPropertyValue('--scroll-area-thumb-height'),
        ).not.toBe('0px');
      });
    });

    it('shows scrollbars after mount compute before the first ResizeObserver measurement', async () => {
      await withMockResizeObserver(async (notifyResizeObserver) => {
        render(() => (
          <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <div
                style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
              />
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar orientation="vertical" data-testid="vertical-scrollbar">
              <ScrollArea.Thumb data-testid="vertical-thumb" />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        ));

        const verticalScrollbar = await screen.findByTestId('vertical-scrollbar');

        await waitFor(() => {
          expect(getComputedStyle(verticalScrollbar).visibility).toBe('visible');
        });

        notifyResizeObserver();
        await flushMicrotasks();

        await waitFor(() => {
          expect(getComputedStyle(verticalScrollbar).visibility).toBe('visible');
        });
      });
    });

    it('shows keepMounted scrollbar track and thumb after mount compute', async () => {
      await withMockResizeObserver(async (notifyResizeObserver) => {
        render(() => (
          <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <div
                style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
              />
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar
              orientation="vertical"
              data-testid="vertical-scrollbar"
              keepMounted
            >
              <ScrollArea.Thumb data-testid="vertical-thumb" />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        ));

        const verticalScrollbar = await screen.findByTestId('vertical-scrollbar');
        const verticalThumb = await screen.findByTestId('vertical-thumb');

        await waitFor(() => {
          expect(getComputedStyle(verticalScrollbar).visibility).toBe('visible');
        });
        await waitFor(() => {
          expect(getComputedStyle(verticalThumb).visibility).toBe('visible');
        });

        notifyResizeObserver();
        await flushMicrotasks();

        await waitFor(() => {
          expect(getComputedStyle(verticalScrollbar).visibility).toBe('visible');
        });
        await waitFor(() => {
          expect(getComputedStyle(verticalThumb).visibility).toBe('visible');
        });
      });
    });

    it('recomputes corner size when content starts overflowing', async () => {
      await withMockResizeObserver(async (notifyResizeObserver) => {
        const [contentSize, setContentSize] = signal(VIEWPORT_SIZE / 2);

        render(() => (
          <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <div style={{ width: px(contentSize()), height: px(contentSize()) }} />
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar
              orientation="vertical"
              data-testid="scrollbar-vertical"
              style={{ width: '11px' }}
            >
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
            <ScrollArea.Scrollbar
              orientation="horizontal"
              data-testid="scrollbar-horizontal"
              style={{ height: '13px' }}
            >
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
            <ScrollArea.Corner data-testid="corner" />
          </ScrollArea.Root>
        ));

        notifyResizeObserver();
        await flushMicrotasks();

        expect(screen.queryByTestId('corner')).toBe(null);

        setContentSize(SCROLLABLE_CONTENT_SIZE);
        flush();

        notifyResizeObserver();
        await flushMicrotasks();

        await waitFor(() => {
          expect(screen.getByTestId('corner').style.width).toBe('11px');
        });
        await waitFor(() => {
          expect(screen.getByTestId('corner').style.height).toBe('13px');
        });
      });
    });

    it('clears corner, overflow attributes, and metrics when content stops overflowing', async () => {
      await withMockResizeObserver(async (notifyResizeObserver) => {
        function App() {
          const [contentSize, setContentSize] = signal(SCROLLABLE_CONTENT_SIZE);

          return (
            <>
              <button type="button" onClick={() => setContentSize(VIEWPORT_SIZE / 2)}>
                shrink
              </button>
              <ScrollArea.Root
                data-testid="root"
                style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
              >
                <ScrollArea.Viewport
                  data-testid="viewport"
                  style={{ width: '100%', height: '100%' }}
                >
                  <div style={{ width: px(contentSize()), height: px(contentSize()) }} />
                </ScrollArea.Viewport>
                <ScrollArea.Scrollbar
                  orientation="vertical"
                  keepMounted
                  style={{ width: px(SCROLLBAR_WIDTH) }}
                >
                  <ScrollArea.Thumb />
                </ScrollArea.Scrollbar>
                <ScrollArea.Scrollbar
                  orientation="horizontal"
                  keepMounted
                  style={{ height: px(SCROLLBAR_HEIGHT) }}
                >
                  <ScrollArea.Thumb />
                </ScrollArea.Scrollbar>
                <ScrollArea.Corner data-testid="corner" />
              </ScrollArea.Root>
            </>
          );
        }

        render(() => <App />);
        const root = screen.getByTestId('root');
        const viewport = screen.getByTestId('viewport');

        await waitFor(() => expect(root).toHaveAttribute('data-has-overflow-x'));
        await waitFor(() => expect(root).toHaveAttribute('data-has-overflow-y'));
        expect(screen.getByTestId('corner')).toBeInTheDocument();
        expect(viewport.style.getPropertyValue('--scroll-area-overflow-x-end')).not.toBe('0px');
        expect(viewport.style.getPropertyValue('--scroll-area-overflow-y-end')).not.toBe('0px');

        fireEvent.click(screen.getByRole('button', { name: 'shrink' }));
        notifyResizeObserver();
        await flushMicrotasks();

        await waitFor(() => expect(root).not.toHaveAttribute('data-has-overflow-x'));
        await waitFor(() => expect(root).not.toHaveAttribute('data-has-overflow-y'));
        expect(screen.queryByTestId('corner')).toBe(null);
        expect(viewport.style.getPropertyValue('--scroll-area-overflow-x-start')).toBe('0px');
        expect(viewport.style.getPropertyValue('--scroll-area-overflow-x-end')).toBe('0px');
        expect(viewport.style.getPropertyValue('--scroll-area-overflow-y-start')).toBe('0px');
        expect(viewport.style.getPropertyValue('--scroll-area-overflow-y-end')).toBe('0px');
      });
    });

    it('should correctly set thumb height and width based on scrollable content', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
            />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" data-testid="vertical-scrollbar">
            <ScrollArea.Thumb data-testid="vertical-thumb" />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal" data-testid="horizontal-scrollbar">
            <ScrollArea.Thumb data-testid="horizontal-thumb" />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
      await flushMicrotasks();

      const verticalThumb = screen.getByTestId('vertical-thumb');
      const horizontalThumb = screen.getByTestId('horizontal-thumb');

      const expectedThumbSize = `${(VIEWPORT_SIZE / SCROLLABLE_CONTENT_SIZE) * VIEWPORT_SIZE}px`;

      await waitFor(() => {
        expect(getComputedStyle(verticalThumb).getPropertyValue('--scroll-area-thumb-height')).toBe(
          expectedThumbSize,
        );
      });
      await waitFor(() => {
        expect(
          getComputedStyle(horizontalThumb).getPropertyValue('--scroll-area-thumb-width'),
        ).toBe(expectedThumbSize);
      });
    });

    it('should not add padding for overlay scrollbars', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
            />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar
            orientation="vertical"
            style={{ width: px(SCROLLBAR_WIDTH), height: '100%' }}
          />
          <ScrollArea.Scrollbar
            orientation="horizontal"
            style={{ height: px(SCROLLBAR_HEIGHT), width: '100%' }}
          />
        </ScrollArea.Root>
      ));

      const contentWrapper = screen.getByTestId('viewport').firstElementChild!;
      const style = getComputedStyle(contentWrapper);

      expect(style.paddingLeft).toBe('0px');
      expect(style.paddingRight).toBe('0px');
      expect(style.paddingBottom).toBe('0px');
    });

    it('accounts for scrollbar padding', async () => {
      const PADDING = 8;

      render(() => (
        <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
            />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar
            orientation="vertical"
            data-testid="vertical-scrollbar"
            style={{ 'padding-block': px(PADDING) }}
          >
            <ScrollArea.Thumb data-testid="vertical-thumb" />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar
            orientation="horizontal"
            data-testid="horizontal-scrollbar"
            style={{ 'padding-inline': px(PADDING) }}
          >
            <ScrollArea.Thumb data-testid="horizontal-thumb" />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
      await flushMicrotasks();

      const verticalThumb = screen.getByTestId('vertical-thumb');
      const horizontalThumb = screen.getByTestId('horizontal-thumb');

      const expectedThumbSize = `${(VIEWPORT_SIZE - PADDING * 2) * (VIEWPORT_SIZE / SCROLLABLE_CONTENT_SIZE)}px`;

      await waitFor(() => {
        expect(getComputedStyle(verticalThumb).getPropertyValue('--scroll-area-thumb-height')).toBe(
          expectedThumbSize,
        );
      });
      await waitFor(() => {
        expect(
          getComputedStyle(horizontalThumb).getPropertyValue('--scroll-area-thumb-width'),
        ).toBe(expectedThumbSize);
      });
    });

    it('accounts for scrollbar margin', async () => {
      const margin = 11;
      const viewportSize = 390;

      render(() => (
        <ScrollArea.Root style={{ width: px(viewportSize), height: px(viewportSize) }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
            />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar
            orientation="vertical"
            data-testid="vertical-scrollbar"
            style={{ 'margin-block': px(margin) }}
          >
            <ScrollArea.Thumb data-testid="vertical-thumb" />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar
            orientation="horizontal"
            data-testid="horizontal-scrollbar"
            style={{ 'margin-inline': px(margin) }}
          >
            <ScrollArea.Thumb data-testid="horizontal-thumb" />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
      await flushMicrotasks();

      const verticalThumb = screen.getByTestId('vertical-thumb');
      const horizontalThumb = screen.getByTestId('horizontal-thumb');
      const expectedThumbSize = `${(viewportSize - margin * 2) * (viewportSize / SCROLLABLE_CONTENT_SIZE)}px`;

      await waitFor(() => {
        expect(getComputedStyle(verticalThumb).getPropertyValue('--scroll-area-thumb-height')).toBe(
          expectedThumbSize,
        );
      });
      await waitFor(() => {
        expect(
          getComputedStyle(horizontalThumb).getPropertyValue('--scroll-area-thumb-width'),
        ).toBe(expectedThumbSize);
      });
    });

    it('accounts for thumb margin', async () => {
      const MARGIN = 8;

      render(() => (
        <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
            />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" data-testid="vertical-scrollbar">
            <ScrollArea.Thumb data-testid="vertical-thumb" style={{ 'margin-block': px(MARGIN) }} />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal" data-testid="horizontal-scrollbar">
            <ScrollArea.Thumb
              data-testid="horizontal-thumb"
              style={{ 'margin-inline': px(MARGIN) }}
            />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
      await flushMicrotasks();

      const verticalThumb = screen.getByTestId('vertical-thumb');
      const horizontalThumb = screen.getByTestId('horizontal-thumb');

      const expectedThumbSize = `${(VIEWPORT_SIZE - MARGIN * 2) * (VIEWPORT_SIZE / SCROLLABLE_CONTENT_SIZE)}px`;

      await waitFor(() => {
        expect(getComputedStyle(verticalThumb).getPropertyValue('--scroll-area-thumb-height')).toBe(
          expectedThumbSize,
        );
      });
      await waitFor(() => {
        expect(
          getComputedStyle(horizontalThumb).getPropertyValue('--scroll-area-thumb-width'),
        ).toBe(expectedThumbSize);
      });
    });
  });

  describe.skipIf(isJSDOM)('overflow data attributes', () => {
    it('recomputes horizontal overflow edges when direction changes', async () => {
      const [direction, setDirection] = signal<'ltr' | 'rtl'>('ltr');

      render(() => (
        <DirectionProvider direction={direction()}>
          <ScrollArea.Root
            data-testid="root"
            style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE), direction: direction() }}
          >
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <div style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(VIEWPORT_SIZE) }} />
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar orientation="horizontal">
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        </DirectionProvider>
      ));

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      await waitFor(() => expect(root).toHaveAttribute('data-has-overflow-x'));

      const maxScrollLeft = viewport.scrollWidth - viewport.clientWidth;

      fireEvent.scroll(viewport, {
        target: {
          scrollLeft: maxScrollLeft / 2,
        },
      });

      const xEdges = ['data-overflow-x-start', 'data-overflow-x-end'];

      await waitFor(() => {
        expect(getAttributeFlags(root, xEdges)).toEqual({
          'data-overflow-x-start': true,
          'data-overflow-x-end': true,
        });
      });

      setDirection('rtl');
      flush();

      viewport.scrollLeft = -maxScrollLeft;
      await flushMicrotasks();

      await waitFor(() => {
        expect(getAttributeFlags(root, xEdges)).toEqual({
          'data-overflow-x-start': true,
          'data-overflow-x-end': false,
        });
      });
    });

    it('measures content mounted after the viewport initial measurement', async () => {
      function App() {
        const [show, setShow] = signal(false);
        return (
          <ScrollArea.Root
            data-testid="root"
            style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
          >
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <Show when={show()}>
                <ScrollArea.Content>
                  <div
                    style={{
                      width: px(SCROLLABLE_CONTENT_SIZE),
                      height: px(SCROLLABLE_CONTENT_SIZE),
                    }}
                  />
                </ScrollArea.Content>
              </Show>
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar orientation="vertical">
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
            <button type="button" onClick={() => setShow(true)}>
              show
            </button>
          </ScrollArea.Root>
        );
      }

      render(() => <App />);

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      // Empty viewport: no overflow and kept out of tab order.
      await waitFor(() => {
        expect(root).not.toHaveAttribute('data-has-overflow-y');
      });
      expect(viewport).toHaveAttribute('tabindex', '-1');

      fireEvent.click(screen.getByText('show'));

      // Once oversized content mounts, overflow state and tab order must update.
      await waitFor(() => expect(root).toHaveAttribute('data-has-overflow-x'));
      await waitFor(() => expect(root).toHaveAttribute('data-has-overflow-y'));
      await waitFor(() => expect(viewport).toHaveAttribute('tabindex', '0'));
    });

    it('applies data attributes on root, viewport and scrollbars based on overflow and edges', async () => {
      render(() => (
        <ScrollArea.Root
          data-testid="root"
          style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
        >
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <ScrollArea.Content data-testid="content">
              <div
                style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
              />
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" data-testid="scrollbar-vertical">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal" data-testid="scrollbar-horizontal">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
      await flushMicrotasks();

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');
      const content = screen.getByTestId('content');
      const vScrollbar = screen.getByTestId('scrollbar-vertical');
      const hScrollbar = screen.getByTestId('scrollbar-horizontal');

      // Initial: at start (top/left)
      const allAttributes = [
        'data-has-overflow-x',
        'data-has-overflow-y',
        'data-overflow-x-start',
        'data-overflow-x-end',
        'data-overflow-y-start',
        'data-overflow-y-end',
      ];
      const atStart = {
        'data-has-overflow-x': true,
        'data-has-overflow-y': true,
        'data-overflow-x-start': false,
        'data-overflow-x-end': true,
        'data-overflow-y-start': false,
        'data-overflow-y-end': true,
      };

      await waitFor(() => {
        expect({
          root: getAttributeFlags(root, allAttributes),
          viewport: getAttributeFlags(viewport, allAttributes),
          content: getAttributeFlags(content, allAttributes),
          vScrollbar: getAttributeFlags(vScrollbar, [
            'data-has-overflow-y',
            'data-overflow-y-start',
            'data-overflow-y-end',
          ]),
          hScrollbar: getAttributeFlags(hScrollbar, [
            'data-has-overflow-x',
            'data-overflow-x-start',
            'data-overflow-x-end',
          ]),
        }).toEqual({
          root: atStart,
          viewport: atStart,
          content: atStart,
          vScrollbar: {
            'data-has-overflow-y': true,
            'data-overflow-y-start': false,
            'data-overflow-y-end': true,
          },
          hScrollbar: {
            'data-has-overflow-x': true,
            'data-overflow-x-start': false,
            'data-overflow-x-end': true,
          },
        });
      });

      // Scroll to middle
      const halfY = (viewport.scrollHeight - viewport.clientHeight) / 2;
      const halfX = (viewport.scrollWidth - viewport.clientWidth) / 2;
      fireEvent.scroll(viewport, {
        target: { scrollTop: halfY, scrollLeft: halfX },
      });
      await flushMicrotasks();

      expect(root).toHaveAttribute('data-overflow-y-start');
      expect(root).toHaveAttribute('data-overflow-y-end');
      expect(root).toHaveAttribute('data-overflow-x-start');
      expect(root).toHaveAttribute('data-overflow-x-end');

      expect(viewport).toHaveAttribute('data-overflow-y-start');
      expect(viewport).toHaveAttribute('data-overflow-y-end');
      expect(viewport).toHaveAttribute('data-overflow-x-start');
      expect(viewport).toHaveAttribute('data-overflow-x-end');
      expect(content).toHaveAttribute('data-overflow-y-start');
      expect(content).toHaveAttribute('data-overflow-y-end');
      expect(content).toHaveAttribute('data-overflow-x-start');
      expect(content).toHaveAttribute('data-overflow-x-end');

      expect(vScrollbar).toHaveAttribute('data-overflow-y-start');
      expect(vScrollbar).toHaveAttribute('data-overflow-y-end');
      expect(hScrollbar).toHaveAttribute('data-overflow-x-start');
      expect(hScrollbar).toHaveAttribute('data-overflow-x-end');

      // Scroll to end
      fireEvent.scroll(viewport, {
        target: {
          scrollTop: viewport.scrollHeight - viewport.clientHeight,
          scrollLeft: viewport.scrollWidth - viewport.clientWidth,
        },
      });
      await flushMicrotasks();

      expect(root).toHaveAttribute('data-overflow-y-start');
      expect(root).not.toHaveAttribute('data-overflow-y-end');
      expect(root).toHaveAttribute('data-overflow-x-start');
      expect(root).not.toHaveAttribute('data-overflow-x-end');

      expect(viewport).toHaveAttribute('data-overflow-y-start');
      expect(viewport).not.toHaveAttribute('data-overflow-y-end');
      expect(viewport).toHaveAttribute('data-overflow-x-start');
      expect(viewport).not.toHaveAttribute('data-overflow-x-end');
      expect(content).toHaveAttribute('data-overflow-y-start');
      expect(content).not.toHaveAttribute('data-overflow-y-end');
      expect(content).toHaveAttribute('data-overflow-x-start');
      expect(content).not.toHaveAttribute('data-overflow-x-end');

      expect(vScrollbar).toHaveAttribute('data-overflow-y-start');
      expect(vScrollbar).not.toHaveAttribute('data-overflow-y-end');
      expect(hScrollbar).toHaveAttribute('data-overflow-x-start');
      expect(hScrollbar).not.toHaveAttribute('data-overflow-x-end');
    });

    it('treats near-edge scroll offsets as fully scrolled', async () => {
      render(() => (
        <ScrollArea.Root
          data-testid="root"
          style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
        >
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <ScrollArea.Content data-testid="content">
              <div
                style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
              />
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" data-testid="scrollbar-vertical">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal" data-testid="scrollbar-horizontal">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      const maxScrollTop = viewport.scrollHeight - viewport.clientHeight;
      const maxScrollLeft = viewport.scrollWidth - viewport.clientWidth;

      fireEvent.scroll(viewport, {
        target: {
          scrollTop: maxScrollTop - 0.5,
          scrollLeft: maxScrollLeft - 0.5,
        },
      });
      await flushMicrotasks();

      expect(root).toHaveAttribute('data-overflow-y-start');
      expect(root).not.toHaveAttribute('data-overflow-y-end');
      expect(root).toHaveAttribute('data-overflow-x-start');
      expect(root).not.toHaveAttribute('data-overflow-x-end');
    });

    it('respects overflowEdgeThreshold and exposes scroll metrics', async () => {
      render(() => (
        <ScrollArea.Root
          data-testid="root"
          overflowEdgeThreshold={{ xStart: 20, yStart: 5 }}
          style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
        >
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <ScrollArea.Content data-testid="content">
              <div
                style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
              />
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" data-testid="scrollbar-vertical">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal" data-testid="scrollbar-horizontal">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

      fireEvent.scroll(viewport, {
        target: { scrollLeft: 15, scrollTop: 7 },
      });

      await waitFor(() => expect(viewport).not.toHaveAttribute('data-overflow-x-start'));
      expect(viewport).toHaveAttribute('data-overflow-y-start');

      fireEvent.scroll(viewport, {
        target: { scrollLeft: 35, scrollTop: 7 },
      });

      await waitFor(() => expect(viewport).toHaveAttribute('data-overflow-x-start'));

      const viewportStyle = viewport.style;
      const startPx = viewportStyle.getPropertyValue('--scroll-area-overflow-x-start');
      expect(startPx).toBe('35px');

      const horizontalEndPx = viewportStyle.getPropertyValue('--scroll-area-overflow-x-end');
      expect(horizontalEndPx).not.toBe('');
      expect(horizontalEndPx).not.toBe('0px');
    });

    it('applies numeric overflowEdgeThreshold to every edge', async () => {
      render(() => (
        <ScrollArea.Root
          data-testid="root"
          overflowEdgeThreshold={20}
          style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
        >
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <ScrollArea.Content>
              <div
                style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
              />
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

      await waitFor(() => expect(viewport).toHaveAttribute('data-has-overflow-x'));

      fireEvent.scroll(viewport, {
        target: { scrollLeft: 15, scrollTop: 15 },
      });

      expect(viewport).not.toHaveAttribute('data-overflow-x-start');
      expect(viewport).not.toHaveAttribute('data-overflow-y-start');
      expect(viewport).toHaveAttribute('data-overflow-x-end');
      expect(viewport).toHaveAttribute('data-overflow-y-end');

      fireEvent.scroll(viewport, {
        target: {
          scrollLeft: viewport.scrollWidth - viewport.clientWidth - 15,
          scrollTop: viewport.scrollHeight - viewport.clientHeight - 15,
        },
      });

      expect(viewport).toHaveAttribute('data-overflow-x-start');
      expect(viewport).toHaveAttribute('data-overflow-y-start');
      expect(viewport).not.toHaveAttribute('data-overflow-x-end');
      expect(viewport).not.toHaveAttribute('data-overflow-y-end');
    });

    it('recomputes overflow edges when overflowEdgeThreshold changes', async () => {
      const [yStart, setYStart] = signal(5);

      render(() => (
        <ScrollArea.Root
          data-testid="root"
          overflowEdgeThreshold={{ yStart: yStart() }}
          style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
        >
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <ScrollArea.Content>
              <div
                style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
              />
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

      fireEvent.scroll(viewport, { target: { scrollTop: 10 } });
      await waitFor(() => expect(viewport).toHaveAttribute('data-overflow-y-start'));

      // Raising the threshold above the current offset must clear the edge without a new scroll.
      setYStart(20);
      flush();
      await waitFor(() => expect(viewport).not.toHaveAttribute('data-overflow-y-start'));
    });

    it('does not add state attributes when content does not overflow', async () => {
      render(() => (
        <ScrollArea.Root
          data-testid="root"
          style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
        >
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <ScrollArea.Content data-testid="content">
              <div style={{ width: px(VIEWPORT_SIZE / 2), height: px(VIEWPORT_SIZE / 2) }} />
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" keepMounted data-testid="scrollbar-vertical">
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar
            orientation="horizontal"
            keepMounted
            data-testid="scrollbar-horizontal"
          >
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
      await flushMicrotasks();

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');
      const content = screen.getByTestId('content');
      const vScrollbar = screen.getByTestId('scrollbar-vertical');
      const hScrollbar = screen.getByTestId('scrollbar-horizontal');

      expect(root).not.toHaveAttribute('data-has-overflow-x');
      expect(root).not.toHaveAttribute('data-has-overflow-y');
      expect(root).not.toHaveAttribute('data-overflow-x-start');
      expect(root).not.toHaveAttribute('data-overflow-x-end');
      expect(root).not.toHaveAttribute('data-overflow-y-start');
      expect(root).not.toHaveAttribute('data-overflow-y-end');

      expect(viewport).not.toHaveAttribute('data-overflow-x-start');
      expect(viewport).not.toHaveAttribute('data-overflow-x-end');
      expect(viewport).not.toHaveAttribute('data-overflow-y-start');
      expect(viewport).not.toHaveAttribute('data-overflow-y-end');
      expect(content).not.toHaveAttribute('data-overflow-x-start');
      expect(content).not.toHaveAttribute('data-overflow-x-end');
      expect(content).not.toHaveAttribute('data-overflow-y-start');
      expect(content).not.toHaveAttribute('data-overflow-y-end');

      expect(vScrollbar).not.toHaveAttribute('data-overflow-y-start');
      expect(vScrollbar).not.toHaveAttribute('data-overflow-y-end');
      expect(hScrollbar).not.toHaveAttribute('data-overflow-x-start');
      expect(hScrollbar).not.toHaveAttribute('data-overflow-x-end');
    });

    it('correctly handles RTL', async () => {
      render(() => (
        <DirectionProvider direction="rtl">
          <ScrollArea.Root
            data-testid="root"
            style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE), direction: 'rtl' }}
          >
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
              <div style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: '200px' }} />
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar orientation="horizontal" data-testid="scrollbar-horizontal">
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        </DirectionProvider>
      ));

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      const maxScrollLeft = viewport.scrollWidth - viewport.clientWidth;
      fireEvent.scroll(viewport, {
        target: {
          scrollLeft: 0,
        },
      });

      await waitFor(() => expect(root).toHaveAttribute('data-has-overflow-x'));
      expect(root).not.toHaveAttribute('data-overflow-x-start');
      expect(root).toHaveAttribute('data-overflow-x-end');

      fireEvent.scroll(viewport, {
        target: {
          scrollLeft: -maxScrollLeft / 2,
        },
      });

      await waitFor(() => expect(root).toHaveAttribute('data-overflow-x-start'));
      expect(root).toHaveAttribute('data-overflow-x-end');

      fireEvent.scroll(viewport, {
        target: {
          scrollLeft: -maxScrollLeft,
        },
      });

      await waitFor(() => expect(root).toHaveAttribute('data-overflow-x-start'));
      expect(root).not.toHaveAttribute('data-overflow-x-end');
    });
  });

  describe.skipIf(isJSDOM)('context stability', () => {
    it('does not re-render parts on scroll when the corner size is unchanged', async () => {
      let commitCount = 0;
      function ContextProbe() {
        const context = useScrollAreaRootContext();
        // Solid: no re-renders; count re-runs of an effect that reads the context's sizes.
        createEffect(
          () => [context.cornerSize, context.thumbSize, context.hiddenState],
          () => {
            commitCount += 1;
          },
        );
        return null;
      }

      render(() => (
        <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
            />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" style={{ width: '10px' }}>
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal" style={{ height: '10px' }}>
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          <ScrollArea.Corner data-testid="corner" />
          <ContextProbe />
        </ScrollArea.Root>
      ));

      const viewport = screen.getByTestId('viewport');

      // Wait until both scrollbars are visible and the corner has been measured,
      // which is the precondition for the corner-size setter to run on scroll.
      await waitFor(() => expect(screen.getByTestId('corner').style.width).toBe('10px'));
      await flushMicrotasks();

      const countBeforeScroll = commitCount;

      // Scrolling does not change the corner size, so no scroll-area part should be notified.
      for (let i = 0; i < 3; i += 1) {
        fireEvent.scroll(viewport, { target: { scrollTop: 0, scrollLeft: 0 } });
      }

      expect(commitCount).toBe(countBeforeScroll);
    });
  });
});
