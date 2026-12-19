// Port of packages/react/src/popover/positioner/PopoverPositioner.test.tsx
//
// Solid: rewritten against `test-utils`. Upstream's positioning cases need real layout
// (`skipIf(isJSDOM)`); the ones ported here run in jsdom against mocked layout instead (see
// PORTING.md): the viewport size, the trigger's `getBoundingClientRect` / `getClientRects`, and the
// positioner's (and arrow's) `offsetWidth` / `offsetHeight`, which Floating UI reads as the
// floating element's size. Positions are read from the positioner's `transform` / `top` / `left`
// styles, since jsdom has no layout to measure, and checks wait for Floating UI to settle. The
// 'conformance' block (element, ref, class, style, render function) stays alongside
// `describeConformance`; `positionerConformanceTests` (viewport: true, defaultCollisionAvoidance:
// 'popup') runs from `test/positionerConformanceTests.tsx` (see its header for the layout stubs
// and the dropped 'passes the same state object' case). The `Trigger` helper renders a `div`
// (`render="div"`).
// PopoverPositioner.spec.tsx / PopoverRoot.spec.tsx (type-level specs) are not ported.
// Dropped:
// - 'remains anchored if keepMounted=false' / 'keepMounted=true' (`skipIf(isJSDOM)`): they move the
//   trigger with CSS and rely on the browser's ResizeObserver/layout to trigger an update.
// - 'remains anchored to the trigger when closing from a tooltip trigger close'
//   (`skipIf(isJSDOM)`): waits for `data-ending-style` of a real CSS exit animation.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignal, Errored } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Popover } from '..';
import { DirectionProvider } from '../../direction-provider';
import { describeConformance } from '../../../test/describeConformance';
import { positionerConformanceTests } from '../../../test/positionerConformanceTests';

type RectLike = { left: number; top: number; width: number; height: number };

// These overrides are safe because each test renders fresh elements before mocking them.
function mockClientRect(element: Element, rect: RectLike | (() => RectLike)) {
  const read = () => {
    const r = typeof rect === 'function' ? rect() : rect;
    return DOMRect.fromRect({ x: r.left, y: r.top, width: r.width, height: r.height });
  };
  Object.defineProperty(element, 'getClientRects', {
    configurable: true,
    value: () => [read()],
  });
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: read,
  });
}

function setSize(element: HTMLElement, width: number, height: number) {
  Object.defineProperty(element, 'offsetWidth', { configurable: true, value: width });
  Object.defineProperty(element, 'offsetHeight', { configurable: true, value: height });
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: height });
}

/**
 * A ref that gives the element a measured size (jsdom has no layout).
 */
function sized(width: number, height: number) {
  return (element: HTMLElement) => setSize(element, width, height);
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

async function waitForPosition(positioner: HTMLElement, expected: { x?: number; y?: number }) {
  await waitFor(() => {
    const position = getPosition(positioner);
    if (expected.y !== undefined) {
      expect(position.y).toBe(expected.y);
    }
    if (expected.x !== undefined) {
      expect(position.x).toBe(expected.x);
    }
  });
}

function Trigger(props: Popover.Trigger.Props) {
  return <Popover.Trigger {...props} render="div" nativeButton={false} />;
}

const VIEWPORT = { width: 1000, height: 800 };

describe('<Popover.Positioner />', () => {
  describeConformance((props) => <Popover.Positioner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>{node()}</Popover.Portal>
        </Popover.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: VIEWPORT.width,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: VIEWPORT.height,
    });
  });

  afterEach(() => {
    delete (document.documentElement as any).clientWidth;
    delete (document.documentElement as any).clientHeight;
  });

  describe('conformance', () => {
    function renderPositioner(props: Popover.Positioner.Props) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" {...props} />
          </Popover.Portal>
        </Popover.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderPositioner({ ref });
      const positioner = screen.getByTestId('positioner');
      expect(positioner).toBeInstanceOf(window.HTMLDivElement);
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
        render: (props, state) => <section {...props} data-state-open={String(state.open)} />,
      });
      const positioner = screen.getByTestId('positioner');
      expect(positioner.tagName).toBe('SECTION');
      expect(positioner).toHaveAttribute('data-state-open', 'true');
    });
  });

  it('throws a descriptive error when rendered outside <Popover.Portal>', async () => {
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
          <Popover.Root open>
            <Popover.Positioner />
          </Popover.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('<Popover.Portal> is missing.');
    } finally {
      errorSpy.mockRestore();
    }
  });

  const popupWidth = 52;
  const popupHeight = 24;
  const anchorWidth = 72;
  const anchorHeight = 36;

  // Upstream: `skipIf(isJSDOM)`. The scroll moves the mocked anchor and dispatches the `scroll`
  // event the browser would fire.
  it('does not follow the anchor when its ancestor scrolls', async () => {
    let scrollTop = 0;
    render(() => (
      <div data-testid="scroller" style={{ height: '72px', overflow: 'auto' }}>
        <div style={{ height: '200px' }}>
          <Popover.Root open>
            <Trigger data-testid="trigger">Trigger</Trigger>
            <Popover.Portal>
              <Popover.Positioner
                data-testid="positioner"
                disableAnchorTracking
                ref={sized(popupWidth, popupHeight)}
              >
                <Popover.Popup>Popup</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>
    ));

    const scroller = screen.getByTestId('scroller');
    const trigger = screen.getByTestId('trigger');
    mockClientRect(trigger, () => ({
      left: 100,
      top: 100 - scrollTop,
      width: anchorWidth,
      height: anchorHeight,
    }));
    const positioner = screen.getByTestId('positioner');
    await waitForPosition(positioner, { y: 100 + anchorHeight });
    const initialTriggerY = trigger.getBoundingClientRect().y;
    const initialPositionerY = getPosition(positioner).y;

    scrollTop = 20;
    scroller.scrollTop = 20;
    fireEvent.scroll(scroller);
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    flush();

    expect(trigger.getBoundingClientRect().y).toBe(initialTriggerY - 20);
    expect(getPosition(positioner).y).toBe(initialPositionerY);
  });

  // Upstream: `skipIf(isJSDOM)`; it only needs a stubbed ResizeObserver.
  it('observes a custom anchor for keepMounted auto-updates', async () => {
    const observedElements: Element[] = [];

    class TestResizeObserver {
      observe(element: Element) {
        observedElements.push(element);
      }

      unobserve() {}

      disconnect() {}
    }

    // Solid: `vi.stubGlobal` instead of assigning `window.ResizeObserver` (vitest's jsdom window
    // is not the global object the source reads `ResizeObserver` from).
    vi.stubGlobal('ResizeObserver', TestResizeObserver);

    function App() {
      const [anchor, setAnchor] = createSignal<HTMLElement | null>(null);
      return (
        <Popover.Root open>
          <Trigger data-testid="trigger" style={{ width: '100px', height: '100px' }}>
            Trigger
          </Trigger>
          <div
            ref={setAnchor}
            data-testid="custom-anchor"
            style={{ width: '50px', height: '50px', position: 'relative' }}
          >
            Anchor
          </div>
          <Popover.Portal keepMounted>
            <Popover.Positioner data-testid="positioner" anchor={anchor()}>
              <Popover.Popup style={{ width: '100px', height: '100px' }}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    try {
      render(() => <App />);
      const anchor = screen.getByTestId('custom-anchor');

      await waitFor(() => {
        expect(observedElements).toContain(anchor);
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Upstream: `describe.skipIf(isJSDOM)`. The trigger rect and the positioner/arrow sizes are mocked;
  // `margin: 50` becomes an anchor at (50, 50) and the `position: fixed` triggers their coordinates.
  describe('transform origin', () => {
    function getTransformOrigin() {
      return screen.getByTestId('positioner').style.getPropertyValue('--transform-origin');
    }

    function renderPopover(options: {
      anchor?: RectLike;
      positioner?: Popover.Positioner.Props;
      popupSize?: { width: number; height: number };
      popupChildren?: () => JSX.Element;
      rtl?: boolean;
    }) {
      const size = options.popupSize ?? { width: popupWidth, height: popupHeight };
      const content = () => (
        <Popover.Root open>
          <Trigger data-testid="trigger">Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner
              data-testid="positioner"
              ref={sized(size.width, size.height)}
              {...options.positioner}
            >
              <Popover.Popup>
                {options.popupChildren?.()}
                Popup
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
      render(() =>
        options.rtl ? (
          <div dir="rtl">
            <DirectionProvider direction="rtl">{content()}</DirectionProvider>
          </div>
        ) : (
          content()
        ),
      );
      const anchor = options.anchor ?? {
        left: 50,
        top: 50,
        width: anchorWidth,
        height: anchorHeight,
      };
      mockClientRect(screen.getByTestId('trigger'), anchor);
      return { anchor, positioner: screen.getByTestId('positioner') };
    }

    async function expectTransformOrigin(expected: string) {
      await waitFor(() => {
        expect(getTransformOrigin()).toBe(expected);
      });
    }

    function fixedAnchor(left: number, top: number, width = anchorWidth, height = anchorHeight) {
      return { left, top, width, height };
    }

    it('points to the anchor center for center alignment', async () => {
      renderPopover({});

      await expectTransformOrigin(`${popupWidth / 2}px 0px`);
    });

    it('points to the popup start edge for start alignment', async () => {
      renderPopover({ positioner: { align: 'start' } });

      await expectTransformOrigin('0% 0px');
    });

    it('points to the popup logical start edge for start alignment in RTL', async () => {
      renderPopover({ positioner: { align: 'start', dir: 'rtl' }, rtl: true });

      await expectTransformOrigin('100% 0px');
    });

    it('uses the floating element direction for RTL alignment', async () => {
      renderPopover({ positioner: { align: 'start', dir: 'rtl' } });

      await expectTransformOrigin('100% 0px');
    });

    it('points to the popup end edge for end alignment', async () => {
      renderPopover({ positioner: { align: 'end' } });

      await expectTransformOrigin('100% 0px');
    });

    it('points to the popup logical end edge for end alignment in RTL', async () => {
      renderPopover({ positioner: { align: 'end', dir: 'rtl' }, rtl: true });

      await expectTransformOrigin('0% 0px');
    });

    it('places the side coordinate first for horizontal sides', async () => {
      renderPopover({ positioner: { side: 'right', align: 'start' } });

      await expectTransformOrigin('0px 0%');
    });

    it('points to the popup end edge for horizontal end alignment', async () => {
      renderPopover({
        anchor: fixedAnchor(200, 50),
        positioner: { side: 'left', align: 'end', sideOffset: 7 },
      });

      await expectTransformOrigin('calc(100% + 7px) 100%');
    });

    it('accounts for sideOffset', async () => {
      renderPopover({ positioner: { align: 'start', sideOffset: 7 } });

      await expectTransformOrigin('0% -7px');
    });

    it('accounts for sideOffset on top side', async () => {
      renderPopover({
        anchor: fixedAnchor(50, 200),
        positioner: { align: 'start', side: 'top', sideOffset: 7 },
      });

      await expectTransformOrigin('0% calc(100% + 7px)');
    });

    it('keeps the popup start edge as the origin with alignOffset', async () => {
      const alignOffset = 7;
      const { anchor, positioner } = renderPopover({ positioner: { align: 'start', alignOffset } });

      await waitForPosition(positioner, { x: anchor.left + alignOffset });
      expect(getTransformOrigin()).toBe('0% 0px');
    });

    it('does not let the virtual arrow displace the popup on a narrow anchor', async () => {
      const { anchor, positioner } = renderPopover({
        anchor: fixedAnchor(50, 50, 2, 20),
        positioner: { align: 'start', arrowPadding: 20 },
      });

      // The arrow padding must not move a popup that has no arrow to keep off its corners.
      await waitForPosition(positioner, { x: anchor.left, y: anchor.top + anchor.height });
      expect(getTransformOrigin()).toBe('0% 0px');
    });

    it('points to the flipped edge when the alignment flips', async () => {
      const { positioner } = renderPopover({
        anchor: fixedAnchor(VIEWPORT.width - 4 - anchorWidth, 50),
        positioner: { align: 'start', collisionAvoidance: { align: 'flip' } },
        popupSize: { width: 240, height: popupHeight },
      });

      await waitFor(() => {
        expect(positioner.getAttribute('data-align')).toBe('end');
      });
      await expectTransformOrigin('100% 0px');
    });

    it('keeps the popup start edge as the origin for a 1px cross-axis shift', async () => {
      const { anchor, positioner } = renderPopover({
        anchor: fixedAnchor(VIEWPORT.width - (popupWidth - 1), 50),
        positioner: {
          align: 'start',
          collisionAvoidance: { align: 'shift' },
          collisionPadding: 0,
        },
      });

      await waitForPosition(positioner, { x: anchor.left - 1 });
      expect(getTransformOrigin()).toBe('0% 0px');
    });

    it('points to the anchor center when start alignment is shifted on the cross axis', async () => {
      const shiftedPopupWidth = 240;
      const { anchor, positioner } = renderPopover({
        anchor: fixedAnchor(VIEWPORT.width - 10 - anchorWidth, 50),
        positioner: { align: 'start', collisionAvoidance: { align: 'shift' } },
        popupSize: { width: shiftedPopupWidth, height: popupHeight },
      });

      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
        expect(getPosition(positioner).x).toBeLessThan(anchor.left);
        const positionerX = getPosition(positioner).x;
        expect(getTransformOrigin()).toBe(`${anchor.left + anchorWidth / 2 - positionerX}px 0px`);
      });
    });

    it('points to the anchor center when end alignment is shifted on the cross axis', async () => {
      const shiftedPopupWidth = 240;
      const { anchor, positioner } = renderPopover({
        anchor: fixedAnchor(10, 50),
        positioner: { align: 'end', collisionAvoidance: { align: 'shift' } },
        popupSize: { width: shiftedPopupWidth, height: popupHeight },
      });

      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
        expect(getPosition(positioner).x + shiftedPopupWidth).toBeGreaterThan(
          anchor.left + anchorWidth,
        );
        const positionerX = getPosition(positioner).x;
        expect(getTransformOrigin()).toBe(`${anchor.left + anchorWidth / 2 - positionerX}px 0px`);
      });
    });

    it('points to the anchor center when horizontal alignment is shifted on the cross axis', async () => {
      const shiftedPopupHeight = 120;
      const { anchor, positioner } = renderPopover({
        anchor: fixedAnchor(50, VIEWPORT.height - 10 - anchorHeight),
        positioner: { side: 'right', align: 'start', collisionAvoidance: { align: 'shift' } },
        popupSize: { width: popupWidth, height: shiftedPopupHeight },
      });

      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
        expect(getPosition(positioner).y).toBeLessThan(anchor.top);
        const positionerY = getPosition(positioner).y;
        expect(getTransformOrigin()).toBe(`0px ${anchor.top + anchorHeight / 2 - positionerY}px`);
      });
    });

    it('points to the arrow when present regardless of alignment', async () => {
      const arrowSize = 10;
      renderPopover({
        positioner: { align: 'start' },
        popupChildren: () => (
          <Popover.Arrow
            ref={sized(arrowSize, arrowSize)}
            style={{ width: `${arrowSize}px`, height: `${arrowSize}px` }}
          />
        ),
      });

      // With start alignment the anchor's center sits half an anchor width into the popup.
      await expectTransformOrigin(`${anchorWidth / 2}px 0px`);
    });

    it('points to the anchor center when the popup is shifted to overlap the anchor', async () => {
      const { anchor, positioner } = renderPopover({
        anchor: fixedAnchor(50, VIEWPORT.height - 10 - anchorHeight),
        positioner: { collisionAvoidance: { side: 'shift' } },
      });

      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
        expect(getPosition(positioner).y).toBeLessThan(anchor.top + anchorHeight);
        const positionerY = getPosition(positioner).y;
        expect(getTransformOrigin()).toBe(
          `${popupWidth / 2}px ${anchor.top + anchorHeight / 2 - positionerY}px`,
        );
      });
    });
  });

  positionerConformanceTests({
    render,
    viewport: true,
    defaultCollisionAvoidance: 'popup',
    createComponent: (props) => (
      <Popover.Root {...props.root}>
        <Trigger {...props.trigger}>Trigger</Trigger>
        <Popover.Portal>
          <Popover.Positioner {...props.positioner}>
            <Popover.Popup {...props.popup}>
              {props.viewport ? <Popover.Viewport>Popup</Popover.Viewport> : 'Popup'}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ),
  });
});
