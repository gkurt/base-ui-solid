// Port of packages/react/src/preview-card/positioner/PreviewCardPositioner.test.tsx
//
// Solid: rewritten against `test-utils`. Upstream's positioning cases need real layout
// (`describe.skipIf(isJSDOM)`); the ones ported here run in jsdom against mocked layout instead:
// the viewport size, the trigger's `getBoundingClientRect` / `getClientRects` (as upstream's own
// `mockClientRects` helper does), while jsdom measures the positioner as 0x0. Positions are read
// from the positioner's `transform` / `top` / `left` styles, since jsdom has no layout to measure.
// The 'conformance' block (element, ref, class, style, render function) stays alongside
// `describeConformance`; `positionerConformanceTests` is ported as 'Positioner conformance' for the
// cases that don't need a measured popup.
// Dropped:
// - `positionerConformanceTests`: collision padding, flip callback data (`side`/`align` after a
//   flip), RTL, scroll-clipped anchor, stable state, Viewport top/left switching: they need the
//   popup's real size or scrolling ancestors.
// - 'multiline inline trigger': 'keeps the popup aligned after page scroll' (scrolling),
//   'stays anchored to the opened line while already open' (resize observer on real layout),
//   're-anchors to a newly entered line while reopening during close transition' (CSS animation),
//   'ignores stale hovered coords when a controlled trigger switch reuses the popup' and 'uses the
//   hovered line with a custom anchor in a clipped keepMounted portal' (clipping / two measured
//   triggers).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, Errored } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';

type RectLike = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

function hoverAt(element: Element, clientX: number, clientY: number) {
  fireEvent.mouseEnter(element, { clientX, clientY });
  fireEvent.mouseMove(element, { clientX, clientY });
}

// These overrides are safe because each test renders fresh trigger elements before mocking them.
function mockClientRects(element: Element, rects: RectLike[]) {
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  const boundingRect = DOMRect.fromRect({
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  });

  Object.defineProperty(element, 'getClientRects', {
    configurable: true,
    value: () =>
      rects.map((rect) =>
        DOMRect.fromRect({
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        }),
      ),
  });

  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => boundingRect,
  });
}

function lineRect(left: number, top: number, width: number, height: number): RectLike {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

// A link that wraps across three lines; the last one is shorter.
const MULTILINE_RECTS = [
  lineRect(10, 100, 120, 20),
  lineRect(10, 120, 120, 20),
  lineRect(10, 140, 60, 20),
];

function center(rect: RectLike) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/**
 * Reads the positioner's coordinates from its styles (jsdom has no layout to measure).
 */
function getPosition(positioner: HTMLElement) {
  const match = /translate\((-?[\d.]+)px(?:, (-?[\d.]+)px)?\)/.exec(positioner.style.transform);
  if (match) {
    return { x: Number(match[1]), y: Number(match[2] ?? 0) };
  }
  return { x: parseFloat(positioner.style.left), y: parseFloat(positioner.style.top) };
}

async function waitForPosition(positioner: HTMLElement, expected: { x?: number; y: number }) {
  await waitFor(() => {
    const position = getPosition(positioner);
    expect(position.y).toBe(expected.y);
    if (expected.x !== undefined) {
      expect(position.x).toBe(expected.x);
    }
  });
}

describe('<PreviewCard.Positioner />', () => {
  describeConformance((props) => <PreviewCard.Positioner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Portal>{node()}</PreviewCard.Portal>
        </PreviewCard.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 800,
    });
  });

  afterEach(() => {
    delete (document.documentElement as any).clientWidth;
    delete (document.documentElement as any).clientHeight;
  });

  describe('conformance', () => {
    function renderPositioner(props: PreviewCard.Positioner.Props) {
      return render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Portal>
            <PreviewCard.Positioner data-testid="positioner" {...props} />
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderPositioner({ ref });
      const positioner = screen.getByTestId('positioner');
      expect(positioner.tagName).toBe('DIV');
      expect(ref).toHaveBeenCalledWith(positioner);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderPositioner({
        class: (state) => (state.open ? 'is-open' : 'is-closed'),
        style: { color: 'red' },
      });
      const positioner = screen.getByTestId('positioner');
      expect(positioner).toHaveClass('is-open');
      expect(positioner.style.color).toBe('red');
    });

    it('renders the `render` function with its props and state', () => {
      renderPositioner({
        render: (props, state) => (
          <section {...props} data-state-open={String(state.open)} />
        ),
      });
      const positioner = screen.getByTestId('positioner');
      expect(positioner.tagName).toBe('SECTION');
      expect(positioner).toHaveAttribute('data-state-open', 'true');
    });
  });

  it('throws a descriptive error when rendered outside <PreviewCard.Portal>', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Solid: the Root renders its children inside its own owner, so the error reaches the
      // nearest error boundary instead of escaping `render`.
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
              <PreviewCard.Root open>
                <PreviewCard.Positioner />
              </PreviewCard.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        '<PreviewCard.Portal> is missing.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  // Ported from `positionerConformanceTests` (test/positionerConformanceTests.tsx). The anchor sits
  // at the viewport origin; jsdom measures the popup as 0x0, so the positioner starts at
  // x = anchorWidth / 2 and y = anchorHeight.
  describe('Positioner conformance', () => {
    const anchorWidth = 72;
    const anchorHeight = 36;
    const baselineX = anchorWidth / 2;
    const baselineY = anchorHeight;

    function renderOpen(positionerProps: PreviewCard.Positioner.Props = {}, viewport = false) {
      const result = render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Trigger href="#" data-testid="trigger">
            Trigger
          </PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner data-testid="positioner" {...positionerProps}>
              <PreviewCard.Popup>
                {viewport ? <PreviewCard.Viewport>Popup</PreviewCard.Viewport> : 'Popup'}
              </PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
      return result;
    }

    // The trigger is rendered before it can be mocked, so the mock lands before the first
    // positioning pass resolves (it is asynchronous).
    function mockTrigger() {
      mockClientRects(screen.getByTestId('trigger'), [lineRect(0, 0, anchorWidth, anchorHeight)]);
    }

    describe.each([
      {
        prop: 'sideOffset',
        numberPosition: (offset: number) => ({ x: baselineX, y: baselineY + offset }),
        offsetFunction: (data: { anchor: { width: number } }) => data.anchor.width,
        functionPosition: { x: baselineX, y: baselineY + anchorWidth },
      },
      {
        prop: 'alignOffset',
        numberPosition: (offset: number) => ({ x: baselineX + offset, y: baselineY }),
        offsetFunction: (data: { anchor: { height: number } }) => data.anchor.height,
        functionPosition: { x: baselineX + anchorHeight, y: baselineY },
      },
    ] as const)('prop: $prop', ({ prop, numberPosition, offsetFunction, functionPosition }) => {
      it('offsets the positioner when a number is specified', async () => {
        const offset = 7;
        renderOpen({ [prop]: offset });
        mockTrigger();

        await waitForPosition(screen.getByTestId('positioner'), numberPosition(offset));
      });

      it('offsets the positioner when a function is specified', async () => {
        renderOpen({ [prop]: offsetFunction as never });
        mockTrigger();

        await waitForPosition(screen.getByTestId('positioner'), functionPosition);
      });
    });

    it('places the popup on the default side when it fits', async () => {
      renderOpen();
      mockTrigger();

      await waitFor(() => {
        expect(screen.getByTestId('positioner')).toHaveAttribute('data-side', 'bottom');
      });
      expect(screen.getByTestId('positioner')).toHaveAttribute('data-align', 'center');
    });

    it('sets the side and align data attributes and the anchor size CSS variables', async () => {
      renderOpen({ side: 'top', align: 'start', sideOffset: 0 });
      mockClientRects(screen.getByTestId('trigger'), [lineRect(100, 200, anchorWidth, anchorHeight)]);

      const positioner = screen.getByTestId('positioner');
      await waitForPosition(positioner, { x: 100, y: 200 });
      expect(positioner).toHaveAttribute('data-side', 'top');
      expect(positioner).toHaveAttribute('data-align', 'start');
      expect(positioner.style.getPropertyValue('--anchor-width')).toBe(`${anchorWidth}px`);
      expect(positioner.style.getPropertyValue('--anchor-height')).toBe(`${anchorHeight}px`);
    });

    it('uses transform positioning without Viewport', async () => {
      renderOpen();
      mockTrigger();

      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner.style.transform).toBe(`translate(${baselineX}px, ${baselineY}px)`);
      });
    });

    it('uses top/left positioning with Viewport', async () => {
      renderOpen({}, true);
      mockTrigger();

      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner.style.left).toBe(`${baselineX}px`);
      });
      expect(positioner.style.top).toBe(`${baselineY}px`);
      expect(positioner.style.transform).toBe('');
    });
  });

  describe('multiline inline trigger', () => {
    function renderMultiline(
      options: {
        rootProps?: PreviewCard.Root.Props;
        triggerProps?: PreviewCard.Trigger.Props;
        side?: PreviewCard.Positioner.Props['side'];
        keepMounted?: boolean;
      } = {},
    ) {
      render(() => (
        <PreviewCard.Root {...options.rootProps}>
          <PreviewCard.Trigger delay={0} data-testid="trigger" {...options.triggerProps}>
            This is a long text that will wrap across multiple lines in the trigger element
          </PreviewCard.Trigger>
          <PreviewCard.Portal keepMounted={options.keepMounted}>
            <PreviewCard.Positioner
              data-testid="positioner"
              side={options.side ?? 'bottom'}
              sideOffset={5}
            >
              <PreviewCard.Popup>Preview Content</PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
      const trigger = screen.getByTestId('trigger');
      mockClientRects(trigger, MULTILINE_RECTS);
      return trigger;
    }

    it('positions the popup relative to the hovered line of a multiline trigger', async () => {
      const trigger = renderMultiline();
      const triggerRects = trigger.getClientRects();

      expect(triggerRects.length).toBeGreaterThan(2);

      // Enter over the second line so opening on hover uses the correct inline rect.
      const secondLineRect = MULTILINE_RECTS[1];
      const { x, y } = center(secondLineRect);

      hoverAt(trigger, x, y);

      // The positioner should be positioned relative to the second line,
      // not the first line or the bounding client rect.
      await waitForPosition(screen.getByTestId('positioner'), {
        x,
        y: secondLineRect.bottom + 5,
      });
    });

    describe('with delayed opening', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });
      afterEach(() => {
        vi.useRealTimers();
      });

      it('uses the latest hovered line', async () => {
        const trigger = renderMultiline({ triggerProps: { delay: 100 } });

        const firstLine = center(MULTILINE_RECTS[0]);
        const secondLine = center(MULTILINE_RECTS[1]);

        fireEvent.mouseEnter(trigger, { clientX: firstLine.x, clientY: firstLine.y });
        fireEvent.mouseMove(trigger, { clientX: firstLine.x, clientY: firstLine.y });
        fireEvent.mouseMove(trigger, { clientX: secondLine.x, clientY: secondLine.y });

        expect(screen.queryByTestId('positioner')).toBe(null);

        await vi.advanceTimersByTimeAsync(100);
        flush();
        await vi.advanceTimersByTimeAsync(16);
        flush();

        const positioner = screen.getByTestId('positioner');
        vi.useRealTimers();
        await waitForPosition(positioner, { y: MULTILINE_RECTS[1].bottom + 5 });
      });
    });

    it('positions the popup relative to the side-aligned rect when open is controlled', async () => {
      renderMultiline({ rootProps: { open: true } });

      // Without hovered coordinates, `bottom` anchors to the last line.
      const targetRect = MULTILINE_RECTS[MULTILINE_RECTS.length - 1];
      await waitForPosition(screen.getByTestId('positioner'), {
        x: targetRect.left + targetRect.width / 2,
        y: targetRect.bottom + 5,
      });
    });

    it('clears hovered-line coords after close before controlled reopen of the same trigger', async () => {
      const [open, setOpen] = createSignal(false);
      const [triggerId, setTriggerId] = createSignal<string | null>(null);

      const trigger = renderMultiline({
        keepMounted: true,
        triggerProps: { id: 'trigger' },
        rootProps: {
          get open() {
            return open();
          },
          get triggerId() {
            return triggerId();
          },
          onOpenChange: (nextOpen, eventDetails) => {
            setOpen(nextOpen);
            setTriggerId(eventDetails.trigger?.id ?? null);
          },
        },
      });

      const secondLineRect = MULTILINE_RECTS[1];
      const secondLine = center(secondLineRect);
      hoverAt(trigger, secondLine.x, secondLine.y);

      const positioner = screen.getByTestId('positioner');
      await waitForPosition(positioner, { y: secondLineRect.bottom + 5 });

      setOpen(false);
      flush();
      await waitFor(() => {
        expect(positioner).toHaveAttribute('hidden');
      });

      setTriggerId('trigger');
      setOpen(true);
      flush();

      const targetRect = MULTILINE_RECTS[MULTILINE_RECTS.length - 1];
      await waitFor(() => {
        expect(positioner).not.toHaveAttribute('hidden');
      });
      await waitForPosition(positioner, { y: targetRect.bottom + 5 });
    });

    it('positions the popup relative to the side-aligned rect when opened via focus', async () => {
      const user = userEvent.setup();
      renderMultiline({ side: 'top', triggerProps: { tabindex: 0 } });

      await user.tab();
      flush();

      // `top` anchors to the first line; jsdom measures the popup as 0x0.
      const targetRect = MULTILINE_RECTS[0];
      await waitForPosition(screen.getByTestId('positioner'), {
        x: targetRect.left + targetRect.width / 2,
        y: targetRect.top - 5,
      });
    });

    it('clears hovered-line coords when opened via focus', async () => {
      const user = userEvent.setup();
      const [open, setOpen] = createSignal(false);
      const [triggerId, setTriggerId] = createSignal<string | null>(null);

      const trigger = renderMultiline({
        side: 'top',
        keepMounted: true,
        triggerProps: { id: 'trigger', tabindex: 0 },
        rootProps: {
          get open() {
            return open();
          },
          get triggerId() {
            return triggerId();
          },
          onOpenChange: (nextOpen, eventDetails) => {
            if (eventDetails.reason === 'trigger-focus') {
              setOpen(nextOpen);
              setTriggerId(eventDetails.trigger?.id ?? null);
            }
          },
        },
      });

      const secondLine = center(MULTILINE_RECTS[1]);
      hoverAt(trigger, secondLine.x, secondLine.y);

      await user.tab();
      flush();

      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner).not.toHaveAttribute('hidden');
      });
      await waitForPosition(positioner, { y: MULTILINE_RECTS[0].top - 5 });
    });
  });
});
