// Port of packages/react/src/internals/useAnchorPositioning.test.tsx
//
// Solid: the jsdom cases (shift options) are ported; the browser-only cases (`skipIf(isJSDOM)`:
// lazy flip, late arrow, capped growth) need real layout and are not. The remaining cases are
// Solid-specific: jsdom has no layout, so the tests give the anchor a `getBoundingClientRect`, the
// floating element an `offsetWidth`/`offsetHeight` and the viewport a `clientWidth`/`clientHeight`,
// and check the position, the props mapped to middleware, `isPositioned`, the CSS variables, the
// arrow data and the hide middleware.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignal, merge, Show } from 'solid-js';
import { render, screen, waitFor, flush } from 'test-utils';
import { DirectionProvider } from '../direction-provider';
import { useAnchorPositioning, useFloatingRootStore } from './useAnchorPositioning';
import type {
  UseAnchorPositioningParameters,
  UseAnchorPositioningReturnValue,
} from './useAnchorPositioning';

const shiftSpy = vi.hoisted(() => vi.fn());

vi.mock('@floating-ui/dom', async () => {
  const actual = await vi.importActual<typeof import('@floating-ui/dom')>('@floating-ui/dom');

  return {
    ...actual,
    shift: ((...args: Parameters<typeof actual.shift>) => {
      shiftSpy(...args);
      return actual.shift(...args);
    }) satisfies typeof actual.shift,
  };
});

const VIEWPORT = { width: 1000, height: 800 };

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    left: x,
    top: y,
    width,
    height,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

function setSize(element: HTMLElement, width: number, height: number) {
  Object.defineProperty(element, 'offsetWidth', { configurable: true, value: width });
  Object.defineProperty(element, 'offsetHeight', { configurable: true, value: height });
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: height });
}

function createAnchor(x: number, y: number, width = 40, height = 20) {
  const anchor = document.createElement('button');
  anchor.getBoundingClientRect = () => rect(x, y, width, height);
  document.body.append(anchor);
  return anchor;
}

type Params = Partial<Omit<UseAnchorPositioningParameters, 'interactionStore'>>;

function TestUseAnchorPositioning(props: {
  params: Params;
  arrow?: boolean;
  floatingSize?: { width: number; height: number };
  onPositioning?: (positioning: UseAnchorPositioningReturnValue) => void;
}) {
  const rootStore = useFloatingRootStore({});
  const positioning = useAnchorPositioning(
    merge(
      {
        mounted: true,
        positionMethod: 'absolute',
        keepMounted: false,
        collisionAvoidance: { fallbackAxisSide: 'none' },
        interactionStore: rootStore,
      } as const,
      props.params,
    ) as UseAnchorPositioningParameters,
  );
  // eslint-disable-next-line solid/reactivity
  props.onPositioning?.(positioning);

  return (
    <div
      data-testid="floating"
      ref={(element) => {
        const size = props.floatingSize ?? { width: 100, height: 50 };
        setSize(element, size.width, size.height);
        positioning.refs.setFloating(element);
      }}
      data-side={positioning.side}
      data-align={positioning.align}
      data-physical-side={positioning.physicalSide}
      data-anchor-hidden={positioning.anchorHidden ? '' : undefined}
      data-positioned={positioning.isPositioned ? '' : undefined}
      style={positioning.positionerStyles}
    >
      <Show when={props.arrow}>
        <div
          data-testid="arrow"
          ref={(element) => {
            setSize(element, 10, 5);
            positioning.arrowRef(element);
          }}
          style={positioning.arrowStyles}
        />
      </Show>
    </div>
  );
}

async function waitForPositioned() {
  const floating = screen.getByTestId('floating');
  await waitFor(() => {
    expect(floating).toHaveAttribute('data-positioned');
  });
  return floating;
}

describe('useAnchorPositioning', () => {
  beforeEach(() => {
    shiftSpy.mockClear();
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
    document.body.replaceChildren();
  });

  it('uses the visual viewport for shift by default', async () => {
    const anchor = createAnchor(100, 100);
    render(() => <TestUseAnchorPositioning params={{ anchor }} />);
    await waitForPositioned();

    expect(shiftSpy).toHaveBeenCalled();
    expect(shiftSpy.mock.calls[0]?.[0].rootBoundary).toBe(undefined);
  });

  it('updates per-side padding without applying the flip bias to shift', async () => {
    const anchor = createAnchor(100, 100);
    const [collisionPadding, setCollisionPadding] = createSignal<
      UseAnchorPositioningParameters['collisionPadding']
    >({ top: 3, left: 12 });
    render(() => (
      <TestUseAnchorPositioning
        params={{
          anchor,
          get collisionPadding() {
            return collisionPadding();
          },
        }}
      />
    ));
    expect(shiftSpy.mock.lastCall?.[0].padding).toEqual({ top: 3, right: 0, bottom: 0, left: 12 });

    setCollisionPadding({ right: 4, bottom: 0.5, left: NaN });
    flush();
    expect(shiftSpy.mock.lastCall?.[0].padding).toEqual({ top: 0, right: 4, bottom: 0.5, left: 0 });
  });

  it.each([
    { shift: { rootBoundary: 'layoutViewport' } as const, crossAxis: false },
    { shift: { crossAxis: true, rootBoundary: 'layoutViewport' } as const, crossAxis: true },
  ])('uses the configured shift options', ({ shift, crossAxis }) => {
    const anchor = createAnchor(100, 100);
    render(() => <TestUseAnchorPositioning params={{ anchor, shift }} />);

    expect(shiftSpy.mock.calls[0]?.[0].rootBoundary).toBe('layoutViewport');
    expect(shiftSpy.mock.calls[0]?.[0].crossAxis).toBe(crossAxis);
  });

  describe('Solid', () => {
    it('hides the popup at a fixed position until it is positioned', async () => {
      const anchor = createAnchor(100, 100);
      let positioning: UseAnchorPositioningReturnValue | undefined;
      render(() => (
        <TestUseAnchorPositioning
          params={{ anchor }}
          onPositioning={(value) => {
            positioning = value;
          }}
        />
      ));

      const floating = screen.getByTestId('floating');
      expect(positioning?.isPositioned).toBe(false);
      expect(floating.style.position).toBe('fixed');
      expect(floating.style.opacity).toBe('0');
      expect(floating.style.top).toBe('0px');
      expect(floating.style.left).toBe('0px');

      await waitForPositioned();

      expect(positioning?.isPositioned).toBe(true);
      expect(floating.style.position).toBe('absolute');
      expect(floating.style.opacity).toBe('');
      // Centered below the anchor: x = 100 + 40 / 2 - 100 / 2, y = 100 + 20.
      expect(floating.style.transform).toBe('translate(70px, 120px)');
    });

    it('maps side, align and the offsets to the placement', async () => {
      const anchor = createAnchor(300, 300);
      render(() => (
        <TestUseAnchorPositioning
          params={{ anchor, side: 'top', align: 'start', sideOffset: 8, alignOffset: 4 }}
        />
      ));
      const floating = await waitForPositioned();

      expect(floating).toHaveAttribute('data-side', 'top');
      expect(floating).toHaveAttribute('data-align', 'start');
      // y = 300 - 50 - 8, x = 300 + 4.
      expect(floating.style.transform).toBe('translate(304px, 242px)');
    });

    it('passes the offset data to offset functions', async () => {
      const anchor = createAnchor(300, 300);
      const sideOffset = vi.fn(({ anchor: anchorSize }: { anchor: { height: number } }) => {
        return anchorSize.height;
      });
      render(() => (
        <TestUseAnchorPositioning params={{ anchor, side: 'bottom', sideOffset }} />
      ));
      const floating = await waitForPositioned();

      expect(sideOffset).toHaveBeenCalledWith({
        side: 'bottom',
        align: 'center',
        anchor: { width: 40, height: 20 },
        positioner: { width: 100, height: 50 },
      });
      // y = 300 + 20 + 20.
      expect(floating.style.transform).toBe('translate(270px, 340px)');
    });

    it('resolves logical sides against the direction', async () => {
      const anchor = createAnchor(300, 300);
      render(() => (
        <DirectionProvider direction="rtl">
          <TestUseAnchorPositioning params={{ anchor, side: 'inline-end' }} />
        </DirectionProvider>
      ));
      const floating = await waitForPositioned();

      expect(floating).toHaveAttribute('data-side', 'inline-end');
      expect(floating).toHaveAttribute('data-physical-side', 'left');
    });

    it('updates the position when a prop changes', async () => {
      const anchor = createAnchor(300, 300);
      const [side, setSide] = createSignal<'bottom' | 'right'>('bottom');
      render(() => (
        <TestUseAnchorPositioning
          params={{
            anchor,
            get side() {
              return side();
            },
          }}
        />
      ));
      const floating = await waitForPositioned();
      expect(floating).toHaveAttribute('data-side', 'bottom');

      setSide('right');
      flush();

      await waitFor(() => {
        expect(floating).toHaveAttribute('data-side', 'right');
      });
      // x = 300 + 40, y = 300 + 20 / 2 - 50 / 2.
      expect(floating.style.transform).toBe('translate(340px, 285px)');
    });

    it('flips to the opposite side when the preferred side overflows', async () => {
      const anchor = createAnchor(300, 760);
      render(() => <TestUseAnchorPositioning params={{ anchor, side: 'bottom' }} />);
      const floating = await waitForPositioned();

      expect(floating).toHaveAttribute('data-side', 'top');
    });

    it('keeps the preferred side when side collision avoidance is off', async () => {
      const anchor = createAnchor(300, 760);
      render(() => (
        <TestUseAnchorPositioning
          params={{ anchor, side: 'bottom', collisionAvoidance: { side: 'none' } }}
        />
      ));
      const floating = await waitForPositioned();

      expect(floating).toHaveAttribute('data-side', 'bottom');
    });

    it('shifts the popup inside the collision padding', async () => {
      const anchor = createAnchor(0, 300);
      render(() => (
        <TestUseAnchorPositioning params={{ anchor, side: 'bottom', collisionPadding: 10 }} />
      ));
      const floating = await waitForPositioned();

      // Centered, x would be 0 + 20 - 50 = -30; shift() keeps it 10px inside the viewport.
      expect(floating.style.transform).toBe('translate(10px, 320px)');
    });

    it('sets the positioner CSS variables', async () => {
      const anchor = createAnchor(300, 300);
      render(() => <TestUseAnchorPositioning params={{ anchor, side: 'bottom' }} />);
      const floating = await waitForPositioned();

      // The viewport is 1000x800 and the default collision padding is 5px.
      expect(floating.style.getPropertyValue('--available-width')).toBe('990px');
      expect(floating.style.getPropertyValue('--available-height')).toBe('475px');
      expect(floating.style.getPropertyValue('--anchor-width')).toBe('40px');
      expect(floating.style.getPropertyValue('--anchor-height')).toBe('20px');
      expect(floating.style.getPropertyValue('--transform-origin')).toBe('50px 0px');
    });

    it('positions the arrow and reports whether it is centered', async () => {
      const anchor = createAnchor(300, 300);
      let positioning: UseAnchorPositioningReturnValue | undefined;
      render(() => (
        <TestUseAnchorPositioning
          params={{ anchor, side: 'bottom' }}
          arrow
          onPositioning={(value) => {
            positioning = value;
          }}
        />
      ));
      await waitForPositioned();

      const arrow = screen.getByTestId('arrow');
      await waitFor(() => {
        // The popup is centered on the anchor, so the arrow is too: 100 / 2 - 10 / 2.
        expect(arrow.style.left).toBe('45px');
      });
      expect(arrow.style.position).toBe('absolute');
      expect(positioning?.arrowUncentered).toBe(false);
      expect(screen.getByTestId('floating').style.getPropertyValue('--transform-origin')).toBe(
        '50px 0px',
      );
    });

    it('reports a hidden anchor', async () => {
      const anchor = createAnchor(300, 300);
      const [anchorTop, setAnchorTop] = createSignal(300);
      anchor.getBoundingClientRect = () => rect(300, anchorTop(), 40, 20);
      let positioning: UseAnchorPositioningReturnValue | undefined;
      render(() => (
        <TestUseAnchorPositioning
          params={{ anchor, side: 'bottom', sticky: true }}
          onPositioning={(value) => {
            positioning = value;
          }}
        />
      ));
      const floating = await waitForPositioned();
      expect(floating).not.toHaveAttribute('data-anchor-hidden');

      setAnchorTop(-1000);
      flush();
      positioning?.update();

      await waitFor(() => {
        expect(floating).toHaveAttribute('data-anchor-hidden');
      });
    });

    it('treats an anchor without a layout box as hidden', async () => {
      const anchor = createAnchor(0, 0, 0, 0);
      render(() => <TestUseAnchorPositioning params={{ anchor }} />);
      const floating = await waitForPositioned();

      expect(floating).toHaveAttribute('data-anchor-hidden');
    });

    it.each([
      { lazyFlip: true, expectedSide: 'top' },
      { lazyFlip: false, expectedSide: 'bottom' },
    ])(
      'with lazyFlip=$lazyFlip, keeps the flipped side after the popup shrinks: $expectedSide',
      async ({ lazyFlip, expectedSide }) => {
        const anchor = createAnchor(300, 760);
        let positioning: UseAnchorPositioningReturnValue | undefined;
        render(() => (
          <TestUseAnchorPositioning
            params={{ anchor, side: 'bottom', lazyFlip }}
            onPositioning={(value) => {
              positioning = value;
            }}
          />
        ));
        const floating = await waitForPositioned();
        expect(floating).toHaveAttribute('data-side', 'top');

        // The preferred bottom side fits the smaller popup.
        setSize(floating, 100, 10);
        positioning?.update();

        await waitFor(() => {
          // Positioned above the anchor: y = 760 - 10; below it: y = 760 + 20.
          expect(floating.style.transform).toBe(
            expectedSide === 'top' ? 'translate(270px, 750px)' : 'translate(270px, 780px)',
          );
        });
        expect(floating).toHaveAttribute('data-side', expectedSide);
      },
    );

    it('does not position a popup that is not mounted', async () => {
      const anchor = createAnchor(300, 300);
      let positioning: UseAnchorPositioningReturnValue | undefined;
      render(() => (
        <TestUseAnchorPositioning
          params={{ anchor, mounted: false, keepMounted: true }}
          onPositioning={(value) => {
            positioning = value;
          }}
        />
      ));
      await Promise.resolve();
      await Promise.resolve();
      flush();

      expect(positioning?.isPositioned).toBe(false);
      expect(screen.getByTestId('floating').style.opacity).toBe('0');
    });

    it('positions a kept-mounted popup once it mounts', async () => {
      const anchor = createAnchor(300, 300);
      const [mounted, setMounted] = createSignal(false);
      render(() => (
        <TestUseAnchorPositioning
          params={{
            anchor,
            keepMounted: true,
            get mounted() {
              return mounted();
            },
          }}
        />
      ));
      flush();
      expect(screen.getByTestId('floating')).not.toHaveAttribute('data-positioned');

      setMounted(true);
      flush();

      const floating = await waitForPositioned();
      expect(floating.style.transform).toBe('translate(270px, 320px)');

      setMounted(false);
      flush();
      expect(floating).not.toHaveAttribute('data-positioned');
    });
  });
});
