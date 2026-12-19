// Port of packages/react/src/scroll-area/root/ScrollAreaRoot.test.tsx The browser-only blocks
// (sizing, overflow data attributes, context stability) run against the emulated layout in
// `../test-layout`; `ResizeObserver` deliveries that a browser makes on its own are delivered with
// `notifyResize()`. "context stability" counts re-runs of an effect that reads the root context
// (Solid has no re-renders) instead of React commits.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEffect, Show } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { DirectionProvider } from '../../direction-provider';
import { ScrollArea } from '..';
import { SCROLL_TIMEOUT } from '../constants';
import { useScrollAreaRootContext } from './ScrollAreaRootContext';
import {
  notifyResize,
  settle,
  skipInitialResizeObservation,
  useScrollAreaLayout,
} from '../test-layout';
import { describeConformance } from '../../../test/describeConformance';

const VIEWPORT_SIZE = 200;
const SCROLLABLE_CONTENT_SIZE = 1000;
const SCROLLBAR_WIDTH = 10;
const SCROLLBAR_HEIGHT = 10;

const px = (value: number) => `${value}px`;

function getAttributeFlags(element: Element, names: string[]) {
  return Object.fromEntries(names.map((name) => [name, element.hasAttribute(name)]));
}

// jsdom doesn't inherit custom properties into the computed style, so the thumb-size variable is
// read from the scrollbar that sets it (the thumb's `var()` reads the inherited value).
function thumbSizeVar(thumb: HTMLElement, name: string) {
  return (
    thumb.style.getPropertyValue(name) || thumb.parentElement!.style.getPropertyValue(name)
  );
}

describe('<ScrollArea.Root />', () => {
  describeConformance((props) => <ScrollArea.Root {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render,
  }));

  useScrollAreaLayout();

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
      await settle();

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

  describe('sizing', () => {
    it('recomputes thumb size when becoming visible without requiring scroll', async () => {
      const [visible, setVisible] = signal(false);

      render(() => (
        <>
          <button type="button" onClick={() => setVisible(true)}>
            show
          </button>
          <div style={{ display: visible() ? 'block' : 'none' }}>
            <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
              <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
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
      ));
      await settle();

      expect(screen.queryByTestId('vertical-thumb')).toBe(null);

      fireEvent.click(screen.getByRole('button', { name: 'show' }));
      // The browser's resize observation of the revealed viewport.
      notifyResize();
      await settle();

      const verticalThumb = screen.getByTestId('vertical-thumb');
      expect(thumbSizeVar(verticalThumb, '--scroll-area-thumb-height')).not.toBe('0px');
      expect(thumbSizeVar(verticalThumb, '--scroll-area-thumb-height')).not.toBe('');
    });

    it('shows scrollbars after mount compute before the first ResizeObserver measurement', async () => {
      skipInitialResizeObservation();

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
      await settle();

      const verticalScrollbar = screen.getByTestId('vertical-scrollbar');
      expect(getComputedStyle(verticalScrollbar).visibility).toBe('visible');

      notifyResize();
      await settle();

      expect(getComputedStyle(verticalScrollbar).visibility).toBe('visible');
    });

    it('shows keepMounted scrollbar track and thumb after mount compute', async () => {
      skipInitialResizeObservation();

      render(() => (
        <ScrollArea.Root style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
            />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" data-testid="vertical-scrollbar" keepMounted>
            <ScrollArea.Thumb data-testid="vertical-thumb" />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
      await settle();

      const verticalScrollbar = screen.getByTestId('vertical-scrollbar');
      const verticalThumb = screen.getByTestId('vertical-thumb');

      expect(getComputedStyle(verticalScrollbar).visibility).toBe('visible');
      expect(getComputedStyle(verticalThumb).visibility).toBe('visible');

      notifyResize();
      await settle();

      expect(getComputedStyle(verticalScrollbar).visibility).toBe('visible');
      expect(getComputedStyle(verticalThumb).visibility).toBe('visible');
    });

    it('recomputes corner size when content starts overflowing', async () => {
      skipInitialResizeObservation();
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
      await settle();
      notifyResize();
      await settle();

      expect(screen.queryByTestId('corner')).toBe(null);

      setContentSize(SCROLLABLE_CONTENT_SIZE);
      flush();
      notifyResize();
      await settle();

      expect(screen.getByTestId('corner').style.width).toBe('11px');
      expect(screen.getByTestId('corner').style.height).toBe('13px');
    });

    it('clears corner, overflow attributes, and metrics when content stops overflowing', async () => {
      skipInitialResizeObservation();
      const [contentSize, setContentSize] = signal(SCROLLABLE_CONTENT_SIZE);

      render(() => (
        <>
          <button type="button" onClick={() => setContentSize(VIEWPORT_SIZE / 2)}>
            shrink
          </button>
          <ScrollArea.Root
            data-testid="root"
            style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
          >
            <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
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
      ));
      await settle();

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      expect(root).toHaveAttribute('data-has-overflow-x');
      expect(root).toHaveAttribute('data-has-overflow-y');
      expect(screen.getByTestId('corner')).toBeInTheDocument();
      expect(viewport.style.getPropertyValue('--scroll-area-overflow-x-end')).not.toBe('0px');
      expect(viewport.style.getPropertyValue('--scroll-area-overflow-y-end')).not.toBe('0px');

      fireEvent.click(screen.getByRole('button', { name: 'shrink' }));
      notifyResize();
      await settle();

      expect(root).not.toHaveAttribute('data-has-overflow-x');
      expect(root).not.toHaveAttribute('data-has-overflow-y');
      expect(screen.queryByTestId('corner')).toBe(null);
      expect(viewport.style.getPropertyValue('--scroll-area-overflow-x-start')).toBe('0px');
      expect(viewport.style.getPropertyValue('--scroll-area-overflow-x-end')).toBe('0px');
      expect(viewport.style.getPropertyValue('--scroll-area-overflow-y-start')).toBe('0px');
      expect(viewport.style.getPropertyValue('--scroll-area-overflow-y-end')).toBe('0px');
    });

    function renderSized(options: {
      viewportSize?: number;
      verticalScrollbarStyle?: Record<string, string>;
      horizontalScrollbarStyle?: Record<string, string>;
      verticalThumbStyle?: Record<string, string>;
      horizontalThumbStyle?: Record<string, string>;
    }) {
      const size = options.viewportSize ?? VIEWPORT_SIZE;
      render(() => (
        <ScrollArea.Root style={{ width: px(size), height: px(size) }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div
              style={{ width: px(SCROLLABLE_CONTENT_SIZE), height: px(SCROLLABLE_CONTENT_SIZE) }}
            />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar
            orientation="vertical"
            data-testid="vertical-scrollbar"
            style={options.verticalScrollbarStyle}
          >
            <ScrollArea.Thumb data-testid="vertical-thumb" style={options.verticalThumbStyle} />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar
            orientation="horizontal"
            data-testid="horizontal-scrollbar"
            style={options.horizontalScrollbarStyle}
          >
            <ScrollArea.Thumb
              data-testid="horizontal-thumb"
              style={options.horizontalThumbStyle}
            />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      ));
    }

    function expectThumbSizes(expected: string) {
      expect(
        thumbSizeVar(screen.getByTestId('vertical-thumb'), '--scroll-area-thumb-height'),
      ).toBe(expected);
      expect(
        thumbSizeVar(screen.getByTestId('horizontal-thumb'), '--scroll-area-thumb-width'),
      ).toBe(expected);
    }

    it('should correctly set thumb height and width based on scrollable content', async () => {
      renderSized({});
      await settle();

      expectThumbSizes(`${(VIEWPORT_SIZE / SCROLLABLE_CONTENT_SIZE) * VIEWPORT_SIZE}px`);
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
      await settle();

      const contentWrapper = screen.getByTestId('viewport').firstElementChild!;
      const style = getComputedStyle(contentWrapper);

      expect(style.paddingLeft).toBe('0px');
      expect(style.paddingRight).toBe('0px');
      expect(style.paddingBottom).toBe('0px');
    });

    it('accounts for scrollbar padding', async () => {
      const PADDING = 8;

      renderSized({
        verticalScrollbarStyle: { 'padding-block': px(PADDING) },
        horizontalScrollbarStyle: { 'padding-inline': px(PADDING) },
      });
      await settle();

      expectThumbSizes(
        `${(VIEWPORT_SIZE - PADDING * 2) * (VIEWPORT_SIZE / SCROLLABLE_CONTENT_SIZE)}px`,
      );
    });

    it('accounts for scrollbar margin', async () => {
      const margin = 11;
      const viewportSize = 390;

      renderSized({
        viewportSize,
        verticalScrollbarStyle: { 'margin-block': px(margin) },
        horizontalScrollbarStyle: { 'margin-inline': px(margin) },
      });
      await settle();

      expectThumbSizes(
        `${(viewportSize - margin * 2) * (viewportSize / SCROLLABLE_CONTENT_SIZE)}px`,
      );
    });

    it('accounts for thumb margin', async () => {
      const MARGIN = 8;

      renderSized({
        verticalThumbStyle: { 'margin-block': px(MARGIN) },
        horizontalThumbStyle: { 'margin-inline': px(MARGIN) },
      });
      await settle();

      expectThumbSizes(
        `${(VIEWPORT_SIZE - MARGIN * 2) * (VIEWPORT_SIZE / SCROLLABLE_CONTENT_SIZE)}px`,
      );
    });
  });

  describe('overflow data attributes', () => {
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
      await settle();

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      expect(root).toHaveAttribute('data-has-overflow-x');

      const maxScrollLeft = viewport.scrollWidth - viewport.clientWidth;

      fireEvent.scroll(viewport, { target: { scrollLeft: maxScrollLeft / 2 } });

      const xEdges = ['data-overflow-x-start', 'data-overflow-x-end'];

      expect(getAttributeFlags(root, xEdges)).toEqual({
        'data-overflow-x-start': true,
        'data-overflow-x-end': true,
      });

      setDirection('rtl');
      flush();

      viewport.scrollLeft = -maxScrollLeft;
      fireEvent.scroll(viewport);
      await settle();

      expect(getAttributeFlags(root, xEdges)).toEqual({
        'data-overflow-x-start': true,
        'data-overflow-x-end': false,
      });
    });

    it('measures content mounted after the viewport initial measurement', async () => {
      const [show, setShow] = signal(false);

      render(() => (
        <ScrollArea.Root data-testid="root" style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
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
      ));
      await settle();

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      // Empty viewport: no overflow and kept out of tab order.
      expect(root).not.toHaveAttribute('data-has-overflow-y');
      expect(viewport).toHaveAttribute('tabindex', '-1');

      fireEvent.click(screen.getByText('show'));
      // The content's own resize observer delivers its initial observation.
      await settle();

      // Once oversized content mounts, overflow state and tab order must update.
      expect(root).toHaveAttribute('data-has-overflow-x');
      expect(root).toHaveAttribute('data-has-overflow-y');
      expect(viewport).toHaveAttribute('tabindex', '0');
    });

    function renderWithContent(rootProps: Record<string, unknown> = {}) {
      render(() => (
        <ScrollArea.Root
          data-testid="root"
          style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}
          {...rootProps}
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
    }

    it('applies data attributes on root, viewport and scrollbars based on overflow and edges', async () => {
      renderWithContent();
      await settle();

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

      // Scroll to middle
      const halfY = (viewport.scrollHeight - viewport.clientHeight) / 2;
      const halfX = (viewport.scrollWidth - viewport.clientWidth) / 2;
      fireEvent.scroll(viewport, { target: { scrollTop: halfY, scrollLeft: halfX } });
      await settle();

      for (const element of [root, viewport, content]) {
        expect(element).toHaveAttribute('data-overflow-y-start');
        expect(element).toHaveAttribute('data-overflow-y-end');
        expect(element).toHaveAttribute('data-overflow-x-start');
        expect(element).toHaveAttribute('data-overflow-x-end');
      }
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
      await settle();

      for (const element of [root, viewport, content]) {
        expect(element).toHaveAttribute('data-overflow-y-start');
        expect(element).not.toHaveAttribute('data-overflow-y-end');
        expect(element).toHaveAttribute('data-overflow-x-start');
        expect(element).not.toHaveAttribute('data-overflow-x-end');
      }
      expect(vScrollbar).toHaveAttribute('data-overflow-y-start');
      expect(vScrollbar).not.toHaveAttribute('data-overflow-y-end');
      expect(hScrollbar).toHaveAttribute('data-overflow-x-start');
      expect(hScrollbar).not.toHaveAttribute('data-overflow-x-end');
    });

    it('treats near-edge scroll offsets as fully scrolled', async () => {
      renderWithContent();
      await settle();

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      const maxScrollTop = viewport.scrollHeight - viewport.clientHeight;
      const maxScrollLeft = viewport.scrollWidth - viewport.clientWidth;

      fireEvent.scroll(viewport, {
        target: { scrollTop: maxScrollTop - 0.5, scrollLeft: maxScrollLeft - 0.5 },
      });
      await settle();

      expect(root).toHaveAttribute('data-overflow-y-start');
      expect(root).not.toHaveAttribute('data-overflow-y-end');
      expect(root).toHaveAttribute('data-overflow-x-start');
      expect(root).not.toHaveAttribute('data-overflow-x-end');
    });

    it('respects overflowEdgeThreshold and exposes scroll metrics', async () => {
      renderWithContent({ overflowEdgeThreshold: { xStart: 20, yStart: 5 } });
      await settle();

      const viewport = screen.getByTestId('viewport');

      fireEvent.scroll(viewport, { target: { scrollLeft: 15, scrollTop: 7 } });

      expect(viewport).not.toHaveAttribute('data-overflow-x-start');
      expect(viewport).toHaveAttribute('data-overflow-y-start');

      fireEvent.scroll(viewport, { target: { scrollLeft: 35, scrollTop: 7 } });

      expect(viewport).toHaveAttribute('data-overflow-x-start');

      const viewportStyle = viewport.style;
      expect(viewportStyle.getPropertyValue('--scroll-area-overflow-x-start')).toBe('35px');

      const horizontalEndPx = viewportStyle.getPropertyValue('--scroll-area-overflow-x-end');
      expect(horizontalEndPx).not.toBe('');
      expect(horizontalEndPx).not.toBe('0px');
    });

    it('applies numeric overflowEdgeThreshold to every edge', async () => {
      renderWithContent({ overflowEdgeThreshold: 20 });
      await settle();

      const viewport = screen.getByTestId('viewport');

      expect(viewport).toHaveAttribute('data-has-overflow-x');

      fireEvent.scroll(viewport, { target: { scrollLeft: 15, scrollTop: 15 } });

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
      await settle();

      const viewport = screen.getByTestId('viewport');

      fireEvent.scroll(viewport, { target: { scrollTop: 10 } });
      expect(viewport).toHaveAttribute('data-overflow-y-start');

      // Raising the threshold above the current offset must clear the edge without a new scroll.
      setYStart(20);
      await settle();
      expect(viewport).not.toHaveAttribute('data-overflow-y-start');
    });

    it('does not add state attributes when content does not overflow', async () => {
      render(() => (
        <ScrollArea.Root data-testid="root" style={{ width: px(VIEWPORT_SIZE), height: px(VIEWPORT_SIZE) }}>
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
      await settle();

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');
      const content = screen.getByTestId('content');
      const vScrollbar = screen.getByTestId('scrollbar-vertical');
      const hScrollbar = screen.getByTestId('scrollbar-horizontal');

      expect(root).not.toHaveAttribute('data-has-overflow-x');
      expect(root).not.toHaveAttribute('data-has-overflow-y');
      for (const element of [root, viewport, content]) {
        expect(element).not.toHaveAttribute('data-overflow-x-start');
        expect(element).not.toHaveAttribute('data-overflow-x-end');
        expect(element).not.toHaveAttribute('data-overflow-y-start');
        expect(element).not.toHaveAttribute('data-overflow-y-end');
      }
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
      await settle();

      const root = screen.getByTestId('root');
      const viewport = screen.getByTestId('viewport');

      const maxScrollLeft = viewport.scrollWidth - viewport.clientWidth;
      fireEvent.scroll(viewport, { target: { scrollLeft: 0 } });

      expect(root).toHaveAttribute('data-has-overflow-x');
      expect(root).not.toHaveAttribute('data-overflow-x-start');
      expect(root).toHaveAttribute('data-overflow-x-end');

      fireEvent.scroll(viewport, { target: { scrollLeft: -maxScrollLeft / 2 } });

      expect(root).toHaveAttribute('data-overflow-x-start');
      expect(root).toHaveAttribute('data-overflow-x-end');

      fireEvent.scroll(viewport, { target: { scrollLeft: -maxScrollLeft } });

      expect(root).toHaveAttribute('data-overflow-x-start');
      expect(root).not.toHaveAttribute('data-overflow-x-end');
    });
  });

  describe('context stability', () => {
    it('does not notify parts on scroll when the corner size is unchanged', async () => {
      let runCount = 0;
      function ContextProbe() {
        const context = useScrollAreaRootContext();
        createEffect(
          () => [context.cornerSize, context.thumbSize, context.hiddenState],
          () => {
            runCount += 1;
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
      await settle();

      const viewport = screen.getByTestId('viewport');

      // Both scrollbars are visible and the corner has been measured, which is the precondition
      // for the corner-size setter to run on scroll.
      expect(screen.getByTestId('corner').style.width).toBe('10px');

      const countBeforeScroll = runCount;

      // Scrolling does not change the corner size, so no part should be notified.
      for (let i = 0; i < 3; i += 1) {
        fireEvent.scroll(viewport, { target: { scrollTop: 0, scrollLeft: 0 } });
      }

      expect(runCount).toBe(countBeforeScroll);
    });
  });
});
