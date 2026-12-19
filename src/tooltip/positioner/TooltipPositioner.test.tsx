// Port of packages/react/src/tooltip/positioner/TooltipPositioner.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function) stays alongside `describeConformance`; `positionerConformanceTests` is ported
// as 'Positioner conformance' for the cases that run in jsdom against mocked layout: the viewport
// size and the trigger's `getBoundingClientRect` / `getClientRects`, while jsdom measures the
// positioner as 0x0. Positions are read from the positioner's `transform` / `top` / `left` styles.
// The anchor is placed away from the viewport edges so the default `top` side fits without
// flipping.
// Added: a `trackCursorAxis` case (upstream covers it only in the browser).
// Dropped:
// - `positionerConformanceTests`: collision padding, flip callback data (`side`/`align` after a
//   flip), RTL, scroll-clipped anchor, stable state: they need the popup's real size or scrolling
//   ancestors.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';

type RectLike = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

function lineRect(left: number, top: number, width: number, height: number): RectLike {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

// These overrides are safe because each test renders fresh trigger elements before mocking them.
function mockClientRect(element: Element, rect: RectLike) {
  const domRect = DOMRect.fromRect({ x: rect.left, y: rect.top, width: rect.width, height: rect.height });
  Object.defineProperty(element, 'getClientRects', {
    configurable: true,
    value: () => [domRect],
  });
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => domRect,
  });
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

function Trigger(props: Tooltip.Trigger.Props) {
  return <Tooltip.Trigger {...props} render="div" />;
}

describe('<Tooltip.Positioner />', () => {
  describeConformance((props) => <Tooltip.Positioner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Tooltip.Root open>
          <Tooltip.Portal>{node()}</Tooltip.Portal>
        </Tooltip.Root>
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
    function renderPositioner(props: Tooltip.Positioner.Props) {
      return render(() => (
        <Tooltip.Root open>
          <Tooltip.Portal>
            <Tooltip.Positioner data-testid="positioner" {...props} />
          </Tooltip.Portal>
        </Tooltip.Root>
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
        render: (props, state) => <section {...props} data-state-open={String(state.open)} />,
      });
      const positioner = screen.getByTestId('positioner');
      expect(positioner.tagName).toBe('SECTION');
      expect(positioner).toHaveAttribute('data-state-open', 'true');
    });
  });

  describe('prop: side', () => {
    it('uses the side prop over the default', async () => {
      render(() => (
        <Tooltip.Root open>
          <Trigger>Trigger</Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner data-testid="positioner" side="bottom" />
          </Tooltip.Portal>
        </Tooltip.Root>
      ));

      expect(screen.getByTestId('positioner')).toHaveAttribute('data-side', 'bottom');
    });
  });

  it('throws a descriptive error when rendered outside <Tooltip.Root>', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Tooltip.Positioner />)).toThrow(
        'TooltipRootContext is missing. Tooltip parts must be placed within <Tooltip.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('throws a descriptive error when rendered outside <Tooltip.Portal>', async () => {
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
          <Tooltip.Root open>
            <Tooltip.Positioner />
          </Tooltip.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('<Tooltip.Portal> is missing.');
    } finally {
      errorSpy.mockRestore();
    }
  });

  // Ported from `positionerConformanceTests` (test/positionerConformanceTests.tsx). The anchor is
  // at (100, 200); jsdom measures the popup as 0x0, so on the default `top` side the positioner
  // starts at x = 100 + anchorWidth / 2 and y = 200.
  describe('Positioner conformance', () => {
    const anchorLeft = 100;
    const anchorTop = 200;
    const anchorWidth = 72;
    const anchorHeight = 36;
    const baselineX = anchorLeft + anchorWidth / 2;
    const baselineY = anchorTop;

    function renderOpen(positionerProps: Tooltip.Positioner.Props = {}, viewport = false) {
      return render(() => (
        <Tooltip.Root open>
          <Trigger data-testid="trigger">Trigger</Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner data-testid="positioner" {...positionerProps}>
              <Tooltip.Popup>
                {viewport ? <Tooltip.Viewport>Popup</Tooltip.Viewport> : 'Popup'}
              </Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
    }

    // The trigger is rendered before it can be mocked, so the mock lands before the first
    // positioning pass resolves (it is asynchronous).
    function mockTrigger() {
      mockClientRect(
        screen.getByTestId('trigger'),
        lineRect(anchorLeft, anchorTop, anchorWidth, anchorHeight),
      );
    }

    describe.each([
      {
        prop: 'sideOffset',
        numberPosition: (offset: number) => ({ x: baselineX, y: baselineY - offset }),
        offsetFunction: (data: { anchor: { width: number } }) => data.anchor.width,
        functionPosition: { x: baselineX, y: baselineY - anchorWidth },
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
        expect(screen.getByTestId('positioner')).toHaveAttribute('data-side', 'top');
      });
      expect(screen.getByTestId('positioner')).toHaveAttribute('data-align', 'center');
    });

    it('sets the side and align data attributes and the anchor size CSS variables', async () => {
      renderOpen({ side: 'bottom', align: 'start', sideOffset: 0 });
      mockTrigger();

      const positioner = screen.getByTestId('positioner');
      await waitForPosition(positioner, { x: anchorLeft, y: anchorTop + anchorHeight });
      expect(positioner).toHaveAttribute('data-side', 'bottom');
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

  describe('prop: trackCursorAxis', () => {
    it('follows the cursor on the x axis', async () => {
      render(() => (
        <Tooltip.Root trackCursorAxis="x">
          <Trigger data-testid="trigger" delay={0}>
            Trigger
          </Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner data-testid="positioner" sideOffset={0}>
              <Tooltip.Popup>Popup</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
      const trigger = screen.getByTestId('trigger');
      mockClientRect(trigger, lineRect(100, 200, 300, 40));

      fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
      fireEvent.mouseEnter(trigger, { clientX: 150, clientY: 210 });
      fireEvent.mouseMove(trigger, { clientX: 150, clientY: 210 });

      const positioner = await screen.findByTestId('positioner');
      // The y axis stays on the trigger; x follows the cursor.
      await waitForPosition(positioner, { x: 150, y: 200 });

      fireEvent.mouseMove(trigger, { clientX: 320, clientY: 230 });
      await waitForPosition(positioner, { x: 320, y: 200 });
    });
  });
});
