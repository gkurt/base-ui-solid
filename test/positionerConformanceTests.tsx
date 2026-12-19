// Port of packages/react/test/positionerConformanceTests.tsx (+ test/waitForPositioned.ts)
//
// Solid deviations:
// - Upstream runs the whole suite in a real browser (`describe.skipIf(isJSDOM)`). Here it runs in
//   jsdom against stubbed layout (PORTING.md): the viewport size (`documentElement.clientWidth` /
//   `clientHeight`), the anchor's `getBoundingClientRect` / `getClientRects` (installed by a `ref`
//   the suite adds to the `trigger` props), and the positioner's `offsetWidth` / `offsetHeight`
//   (Floating UI's measure of the floating element; installed by a `ref` added to the
//   `positioner` props). The positioner's size is the popup's `width` / `height`, and a
//   `max-height: var(--available-height)` popup style is honored by capping the measured height
//   at the positioner's `--available-height`. The positioner's `getBoundingClientRect` is derived
//   from its `transform` / `top` / `left` styles, so upstream's rect assertions read the same.
// - Upstream moves the anchor with `position: fixed` wrappers (`top: 200, left: 200`, `bottom: 8,
//   left: 16`, `top: 50%, left: 16`); here the stubbed anchor rect is placed there instead, and
//   the wrappers are dropped. A popup `height: 75vh` becomes 75% of the stubbed viewport height.
// - 'marks the anchor hidden while a scrolling ancestor clips it' stubs the scroller's rect and
//   client size, derives the anchor rect from `scrollTop`, and dispatches the `scroll` event the
//   browser fires.
// - `createComponent` receives a props object whose `root.open` and `viewport` are getters (they
//   change during a test); read `props.viewport` in JSX rather than destructuring it.
// - `render` is `test-utils`' synchronous `render(() => ...)`; `act` becomes `flush()`, and
//   `user` is a `userEvent.setup()` instance.
// Dropped:
// - 'passes the same state object while nothing it holds changes' (`stableState`): it counts
//   React re-renders of the `render` function; a Solid `render` function runs once per mount and
//   receives a live state object, so there is nothing to count. `stableState` is still accepted so
//   call sites translate one-to-one.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render as testRender, screen, waitFor } from './utils';
import { DirectionProvider } from '../src/direction-provider';
import type {
  Align,
  CollisionAvoidance,
  OffsetFunction,
  Side,
} from '../src/internals/useAnchorPositioning';

// The anchor sits at the viewport origin and the popup is centered below it, so the positioner
// starts at x = (anchorWidth - popupWidth) / 2 and y = anchorHeight.
const anchorWidth = 72;
const anchorHeight = 36;
const popupWidth = 52;
const popupHeight = 24;
const baselineX = (anchorWidth - popupWidth) / 2;
const baselineY = anchorHeight;

// Solid: the stubbed viewport (jsdom has no layout).
const VIEWPORT = { width: 1000, height: 800 };

const triggerStyle: JSX.CSSProperties = {
  width: `${anchorWidth}px`,
  height: `${anchorHeight}px`,
  'box-sizing': 'border-box',
};
const popupStyle: JSX.CSSProperties = { width: `${popupWidth}px`, height: `${popupHeight}px` };

const offsetCases = [
  {
    prop: 'sideOffset',
    numberPosition: (offset: number) => ({ x: baselineX, y: baselineY + offset }),
    offsetFunction: ((data) => data.positioner.width + data.anchor.width) as OffsetFunction,
    functionPosition: { x: baselineX, y: baselineY + popupWidth + anchorWidth },
  },
  {
    prop: 'alignOffset',
    numberPosition: (offset: number) => ({ x: baselineX + offset, y: baselineY }),
    offsetFunction: ((data) => data.positioner.width) as OffsetFunction,
    functionPosition: { x: baselineX + popupWidth, y: baselineY },
  },
] as const;

const callbackDataCases: Array<{
  description: string;
  positioner: Pick<PositionerTestProps, 'side' | 'align'>;
  key: 'side' | 'align';
  direction: 'ltr' | 'rtl';
  expected: string;
}> = [
  {
    description: 'the latest side after a flip',
    positioner: { side: 'left' },
    key: 'side',
    direction: 'ltr',
    expected: 'right',
  },
  {
    description: 'the latest align after a flip',
    positioner: { side: 'right', align: 'start' },
    key: 'align',
    direction: 'ltr',
    expected: 'end',
  },
  {
    description: 'the logical side after a flip',
    positioner: { side: 'inline-start' },
    key: 'side',
    direction: 'ltr',
    expected: 'inline-end',
  },
  {
    description: 'the logical side in RTL mode',
    positioner: { side: 'inline-start' },
    key: 'side',
    direction: 'rtl',
    expected: 'inline-start',
  },
];

type Point = { left: number; top: number };

function defineValue(element: Element, key: string, get: () => unknown) {
  Object.defineProperty(element, key, { configurable: true, get });
}

function toRect(x: number, y: number, width: number, height: number) {
  return DOMRect.fromRect({ x, y, width, height });
}

/** Solid: the anchor's layout box, read whenever Floating UI measures it. */
function stubAnchor(element: Element, getPosition: () => Point) {
  const read = () => {
    const { left, top } = getPosition();
    return toRect(left, top, anchorWidth, anchorHeight);
  };
  Object.defineProperty(element, 'getBoundingClientRect', { configurable: true, value: read });
  Object.defineProperty(element, 'getClientRects', { configurable: true, value: () => [read()] });
}

/** Solid: reads the positioner's coordinates from its styles (jsdom has no layout to measure). */
function getStyledPosition(positioner: HTMLElement) {
  const match = /translate\((-?[\d.]+)px(?:, (-?[\d.]+)px)?\)/.exec(positioner.style.transform);
  if (match) {
    return { x: Number(match[1]), y: Number(match[2] ?? 0) };
  }
  return { x: parseFloat(positioner.style.left) || 0, y: parseFloat(positioner.style.top) || 0 };
}

function parsePx(value: JSX.CSSProperties[keyof JSX.CSSProperties] | undefined, fallback: number) {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value !== 'string') {
    return fallback;
  }
  if (value.endsWith('vh')) {
    return (parseFloat(value) / 100) * VIEWPORT.height;
  }
  const parsed = parseFloat(value);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Solid: gives the positioner the popup's size, as the browser lays it out. A
 * `max-height: var(--available-height)` caps the height at the value the size middleware writes.
 */
function stubPositioner(element: HTMLElement, getPopupStyle: () => JSX.CSSProperties) {
  const width = () => parsePx(getPopupStyle().width, popupWidth);
  const height = () => {
    const style = getPopupStyle();
    const natural = parsePx(style.height, popupHeight);
    if (String(style['max-height'] ?? '').includes('--available-height')) {
      const available = parseFloat(element.style.getPropertyValue('--available-height'));
      if (!Number.isNaN(available)) {
        return Math.min(natural, available);
      }
    }
    return natural;
  };
  defineValue(element, 'offsetWidth', width);
  defineValue(element, 'offsetHeight', height);
  defineValue(element, 'clientWidth', width);
  defineValue(element, 'clientHeight', height);
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => {
      const { x, y } = getStyledPosition(element);
      return toRect(x, y, width(), height());
    },
  });
}

/** Port of packages/react/test/waitForPositioned.ts */
async function waitForPositioned(positioner: HTMLElement) {
  await waitFor(() => {
    expect(positioner.style.opacity).not.toBe('0');
  });
  await waitFor(() => {
    expect(positioner).toBeVisible();
  });
}

/**
 * Tests the anchor positioning behavior that every `*.Positioner` part shares through
 * `useAnchorPositioning`. All cases need real layout, so they run in the browser only.
 * Solid: they run in jsdom against stubbed layout (see the header).
 */
export function positionerConformanceTests(config: PositionerTestConfig) {
  const {
    render,
    createComponent,
    viewport: hasViewport = false,
    defaultSide = 'bottom',
    defaultCollisionAvoidance = 'dropdown',
  } = config;

  // Solid: where the stubbed anchor sits for the current test.
  let anchorPosition: () => Point = () => ({ left: 0, top: 0 });

  function PrepareComponent(options: {
    positioner?: Partial<PositionerTestProps>;
    popup?: { style?: JSX.CSSProperties };
    open?: boolean;
    viewport?: boolean;
  }) {
    const getPopupStyle = () => options.popup?.style ?? popupStyle;
    return createComponent({
      root: {
        get open() {
          return options.open ?? true;
        },
      },
      trigger: {
        style: triggerStyle,
        ref: (element: Element) => stubAnchor(element, () => anchorPosition()),
      },
      positioner: {
        'data-testid': 'positioner',
        ref: (element: HTMLElement) => stubPositioner(element, getPopupStyle),
        ...options.positioner,
      },
      popup: { style: getPopupStyle() },
      get viewport() {
        return options.viewport ?? false;
      },
    });
  }

  describe('Positioner conformance', () => {
    beforeEach(() => {
      anchorPosition = () => ({ left: 0, top: 0 });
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

    describe.each(offsetCases)(
      'prop: $prop',
      ({ prop, numberPosition, offsetFunction, functionPosition }) => {
        it('offsets the positioner when a number is specified', async () => {
          const offset = 7;
          render(() => <PrepareComponent positioner={{ [prop]: offset }} />);

          const positioner = screen.getByTestId('positioner');
          const { x, y } = numberPosition(offset);
          // Solid: Floating UI resolves asynchronously after the synchronous render.
          await waitFor(() => {
            expect(positioner.style.transform).toBe(`translate(${x}px, ${y}px)`);
          });
          expect(positioner.getBoundingClientRect()).toMatchObject({ x, y });
        });

        it('offsets the positioner when a function is specified', async () => {
          render(() => <PrepareComponent positioner={{ [prop]: offsetFunction }} />);

          const positioner = screen.getByTestId('positioner');
          const { x, y } = functionPosition;
          await waitFor(() => {
            expect(positioner.style.transform).toBe(`translate(${x}px, ${y}px)`);
          });
          expect(positioner.getBoundingClientRect()).toMatchObject({ x, y });
        });

        it.each(callbackDataCases)(
          'reads $description inside the function',
          async ({ positioner, key, direction, expected }) => {
            let value = 'none';

            render(() => (
              <DirectionProvider direction={direction}>
                <PrepareComponent
                  positioner={{
                    ...positioner,
                    [prop]: ((data) => {
                      value = data[key];
                      return 0;
                    }) satisfies OffsetFunction,
                  }}
                />
              </DirectionProvider>
            ));

            await waitFor(() => {
              expect(value).toBe(expected);
            });
            await waitFor(() => {
              expect(screen.getByTestId('positioner')).toHaveAttribute(`data-${key}`, expected);
            });
          },
        );
      },
    );

    // https://github.com/mui/base-ui/issues/5131
    it('rests exactly at collisionPadding from the colliding edge', async () => {
      const collisionPadding = 12;
      const [open, setOpen] = createSignal(false);
      // Anchor pinned near the bottom so the bottom-side popup flips to the top and
      // collides with the top viewport edge.
      anchorPosition = () => ({ left: 16, top: VIEWPORT.height - 8 - anchorHeight });

      function App() {
        return (
          <PrepareComponent
            open={open()}
            positioner={{
              side: 'bottom',
              sideOffset: 8,
              collisionPadding,
              collisionAvoidance: { fallbackAxisSide: 'none' },
            }}
            popup={{
              style: { width: '200px', height: '1000px', 'max-height': 'var(--available-height)' },
            }}
          />
        );
      }

      render(() => <App />);
      setOpen(true);
      flush();

      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner).toHaveAttribute('data-side', 'top');
      });

      // The preferred-side bias used by flip() must not leak into the resting position:
      // the popup should sit exactly `collisionPadding` away from the top edge, not +1px.
      await waitFor(() => {
        expect(Math.round(positioner.getBoundingClientRect().top)).toBe(collisionPadding);
      });
    });

    it('places the popup on the default side when it fits', async () => {
      anchorPosition = () => ({ left: 200, top: 200 });
      render(() => <PrepareComponent />);

      const positioner = screen.getByTestId('positioner');
      // Solid: wait for the first positioning pass to settle the side.
      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
      });
      expect(positioner).toHaveAttribute('data-side', defaultSide);
    });

    it('marks the anchor hidden while a scrolling ancestor clips it', async () => {
      let scroller!: HTMLDivElement;
      // Solid: the scroller is 60px tall at the viewport origin; the anchor scrolls with it.
      anchorPosition = () => ({ left: 0, top: -(scroller?.scrollTop ?? 0) });

      render(() => (
        <div
          data-testid="scroller"
          style={{ height: '60px', overflow: 'auto' }}
          ref={(element: HTMLDivElement) => {
            scroller = element;
            Object.defineProperty(element, 'getBoundingClientRect', {
              configurable: true,
              value: () => toRect(0, 0, VIEWPORT.width, 60),
            });
            defineValue(element, 'clientWidth', () => VIEWPORT.width);
            defineValue(element, 'clientHeight', () => 60);
            defineValue(element, 'offsetWidth', () => VIEWPORT.width);
            defineValue(element, 'offsetHeight', () => 60);
          }}
        >
          <div style={{ height: '300px' }}>
            <PrepareComponent />
          </div>
        </div>
      ));
      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
      });
      expect(positioner).not.toHaveAttribute('data-anchor-hidden');

      scroller.scrollTop = 200;
      fireEvent.scroll(scroller);
      await waitFor(() => {
        expect(positioner).toHaveAttribute('data-anchor-hidden');
      });

      scroller.scrollTop = 0;
      fireEvent.scroll(scroller);
      await waitFor(() => {
        expect(positioner).not.toHaveAttribute('data-anchor-hidden');
      });
    });

    describe('prop: collisionAvoidance', () => {
      // The popup fits neither above nor below the anchor, but fits beside it, so only a fallback to
      // the perpendicular axis moves it to the side.
      function prepareTallPopup(collisionAvoidance?: CollisionAvoidance) {
        anchorPosition = () => ({ left: 16, top: VIEWPORT.height / 2 });
        return (
          <PrepareComponent
            positioner={{ side: 'bottom', collisionAvoidance }}
            popup={{ style: { width: `${popupWidth}px`, height: '75vh' } }}
          />
        );
      }

      const collisionDefaults = {
        popup: { collisionAvoidance: { fallbackAxisSide: 'end' }, side: /^right$/ },
        dropdown: { collisionAvoidance: { fallbackAxisSide: 'none' }, side: /^(top|bottom)$/ },
      } as const;

      it(`uses the ${defaultCollisionAvoidance} default when the prop is not set`, async () => {
        render(() => prepareTallPopup());

        const positioner = screen.getByTestId('positioner');
        await waitForPositioned(positioner);
        // Solid: positioning resolves after the synchronous render.
        await waitFor(() => {
          expect(positioner.getAttribute('data-side')).toMatch(
            collisionDefaults[defaultCollisionAvoidance].side,
          );
        });
      });

      it('uses the prop over the default', async () => {
        const other =
          collisionDefaults[defaultCollisionAvoidance === 'popup' ? 'dropdown' : 'popup'];
        render(() => prepareTallPopup(other.collisionAvoidance));

        const positioner = screen.getByTestId('positioner');
        await waitForPositioned(positioner);
        await waitFor(() => {
          expect(positioner.getAttribute('data-side')).toMatch(other.side);
        });
      });
    });

    it('uses transform positioning without Viewport', async () => {
      render(() => <PrepareComponent />);

      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner.style.transform).toBe(`translate(${baselineX}px, ${baselineY}px)`);
      });
    });

    if (hasViewport) {
      it('uses top/left positioning with Viewport', async () => {
        render(() => <PrepareComponent viewport />);

        const positioner = screen.getByTestId('positioner');
        await waitForPositioned(positioner);
        // A pass can measure the popup before it has a size, so wait for the final coordinates.
        await waitFor(() => {
          expect(positioner.style.left).toBe(`${baselineX}px`);
        });
        await waitFor(() => {
          expect(positioner.style.top).toBe(`${baselineY}px`);
        });
        expect(positioner.style.transform).toBe('');
      });

      it('updates positioning when Viewport mounts and unmounts', async () => {
        const user = userEvent.setup();

        function App() {
          const [showViewport, setShowViewport] = createSignal(false);

          return (
            <>
              <PrepareComponent viewport={showViewport()} />
              {/* Rendered after the anchor to keep the anchor at the viewport origin. */}
              <button type="button" onClick={() => setShowViewport((value) => !value)}>
                Toggle Viewport
              </button>
            </>
          );
        }

        render(() => <App />);
        const positioner = screen.getByTestId('positioner');
        const toggle = screen.getByRole('button', { name: 'Toggle Viewport' });

        await waitFor(() => {
          expect(positioner.style.transform).toBe(`translate(${baselineX}px, ${baselineY}px)`);
        });

        await user.click(toggle);
        flush();
        await waitFor(() => {
          expect(positioner.style.transform).toBe('');
        });
        await waitFor(() => {
          expect(positioner.style.top).toBe(`${baselineY}px`);
        });

        await user.click(toggle);
        flush();
        await waitFor(() => {
          expect(positioner.style.transform).toBe(`translate(${baselineX}px, ${baselineY}px)`);
        });
      });
    }
  });
}

export interface PositionerTestProps {
  'data-testid': string;
  /** Solid: the suite's layout stub for the positioner (jsdom has no layout). */
  ref?: (element: HTMLElement) => void;
  side?: Side;
  align?: Align;
  sideOffset?: number | OffsetFunction;
  alignOffset?: number | OffsetFunction;
  collisionPadding?: number;
  collisionAvoidance?: CollisionAvoidance | undefined;
  render?: (props: Record<string, any>, state: unknown) => JSX.Element;
}

export interface PositionerTestComponentProps {
  /**
   * Props to spread on the Root part.
   * Solid: `open` is a getter.
   */
  root: { open: boolean };
  /**
   * Props to spread on the element the positioner is anchored to.
   * Solid: `ref` installs the suite's anchor layout stub.
   */
  trigger: { style: JSX.CSSProperties; ref: (element: Element) => void };
  /**
   * Props to spread on the Positioner part.
   */
  positioner: PositionerTestProps;
  /**
   * Props to spread on the Popup part.
   */
  popup: { style: JSX.CSSProperties };
  /**
   * Whether to wrap the popup content in the component's Viewport part.
   * Solid: a getter; read it in JSX.
   */
  viewport: boolean;
}

export interface PositionerTestConfig {
  /**
   * Solid: `render` from `test-utils`.
   */
  render: typeof testRender;
  /**
   * Returns an open popup whose Positioner is anchored to an element at the viewport origin.
   * Its parameters contain props to be spread on the component's parts.
   */
  createComponent: (props: PositionerTestComponentProps) => JSX.Element;
  /**
   * Whether the component has a Viewport part, which switches the positioner to top/left
   * positioning.
   * @default false
   */
  viewport?: boolean;
  /**
   * The side the Positioner places the popup on when `side` isn't set.
   * @default 'bottom'
   */
  defaultSide?: Side;
  /**
   * The `collisionAvoidance` default the Positioner uses: `'popup'` falls back to the
   * perpendicular axis when neither side fits, `'dropdown'` doesn't.
   * @default 'dropdown'
   */
  defaultCollisionAvoidance?: 'popup' | 'dropdown';
  /**
   * Whether the Positioner passes the same state object to `render` while nothing in it changes.
   * Solid: accepted for parity; the case is dropped (see the header).
   * @default true
   */
  stableState?: boolean;
}
