// Port of packages/react/test/positionerConformanceTests.tsx
//
// Solid deviations:
// - `createComponent` receives a props object whose `root.open` and `viewport` are getters (they
//   change during a test); read `props.viewport` in JSX rather than destructuring it.
// - `render` is `test-utils`' synchronous `render(() => ...)`; `act` becomes `flush()`, and
//   `user` is a `userEvent.setup()` instance. Positioning resolves after the synchronous render,
//   so assertions upstream makes right after its async `render` wait for the position.
// Dropped:
// - 'passes the same state object while nothing it holds changes' (`stableState`): it counts
//   React re-renders of the `render` function; a Solid `render` function runs once per mount and
//   receives a live state object, so there is nothing to count. `stableState` is still accepted so
//   call sites translate one-to-one.
import { describe, expect, it } from 'vitest';
import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { flush, render as testRender, screen, waitFor } from './utils';
import { isJSDOM } from '../src/base-utils/testUtils';
import { waitForPositioned } from './waitForPositioned';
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

/**
 * Tests the anchor positioning behavior that every `*.Positioner` part shares through
 * `useAnchorPositioning`. All cases need real layout, so they run in the browser only.
 */
export function positionerConformanceTests(config: PositionerTestConfig) {
  const {
    render,
    createComponent,
    viewport: hasViewport = false,
    defaultSide = 'bottom',
    defaultCollisionAvoidance = 'dropdown',
  } = config;

  function PrepareComponent(options: {
    positioner?: Partial<PositionerTestProps>;
    popup?: { style?: JSX.CSSProperties };
    open?: boolean;
    viewport?: boolean;
  }) {
    return createComponent({
      root: {
        get open() {
          return options.open ?? true;
        },
      },
      trigger: { style: triggerStyle },
      positioner: { 'data-testid': 'positioner', ...options.positioner },
      popup: { style: options.popup?.style ?? popupStyle },
      get viewport() {
        return options.viewport ?? false;
      },
    });
  }

  describe.skipIf(isJSDOM)('Positioner conformance', () => {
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

      function App() {
        return (
          // Anchor pinned near the bottom so the bottom-side popup flips to the top and
          // collides with the top viewport edge.
          <div style={{ position: 'fixed', bottom: '8px', left: '16px' }}>
            <PrepareComponent
              open={open()}
              positioner={{
                side: 'bottom',
                sideOffset: 8,
                collisionPadding,
                collisionAvoidance: { fallbackAxisSide: 'none' },
              }}
              popup={{
                style: {
                  width: '200px',
                  height: '1000px',
                  'max-height': 'var(--available-height)',
                },
              }}
            />
          </div>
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
      render(() => (
        <div style={{ position: 'fixed', top: '200px', left: '200px' }}>
          <PrepareComponent />
        </div>
      ));

      const positioner = screen.getByTestId('positioner');
      // Solid: wait for the first positioning pass to settle the side.
      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
      });
      expect(positioner).toHaveAttribute('data-side', defaultSide);
    });

    it('marks the anchor hidden while a scrolling ancestor clips it', async () => {
      render(() => (
        <div data-testid="scroller" style={{ height: '60px', overflow: 'auto' }}>
          <div style={{ height: '300px' }}>
            <PrepareComponent />
          </div>
        </div>
      ));
      const positioner = screen.getByTestId('positioner');
      const scroller = screen.getByTestId('scroller');
      // Solid: wait for the first positioning pass.
      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
      });
      expect(positioner).not.toHaveAttribute('data-anchor-hidden');

      scroller.scrollTop = 200;
      flush();
      await waitFor(() => {
        expect(positioner).toHaveAttribute('data-anchor-hidden');
      });

      scroller.scrollTop = 0;
      flush();
      await waitFor(() => {
        expect(positioner).not.toHaveAttribute('data-anchor-hidden');
      });
    });

    describe('prop: collisionAvoidance', () => {
      // The popup fits neither above nor below the anchor, but fits beside it, so only a fallback to
      // the perpendicular axis moves it to the side.
      function prepareTallPopup(collisionAvoidance?: CollisionAvoidance) {
        return (
          <div style={{ position: 'fixed', top: '50%', left: '16px' }}>
            <PrepareComponent
              positioner={{ side: 'bottom', collisionAvoidance }}
              popup={{ style: { width: `${popupWidth}px`, height: '75vh' } }}
            />
          </div>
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
   */
  trigger: { style: JSX.CSSProperties };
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
