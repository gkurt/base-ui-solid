// Port of packages/react/src/popover/positioner/PopoverPositioner.test.tsx
//
// Solid: rewritten against `test-utils`. `render` is wrapped so it settles like upstream's awaited
// `render` (`act` flushes Floating UI's async position): it waits for the `positioner` test id, if
// any, to be positioned. `setPropsAsync` becomes a signal write; `act` becomes `flush()`.
// `positionerConformanceTests` (viewport: true, defaultCollisionAvoidance: 'popup') runs from
// `test/positionerConformanceTests.tsx` (see its header). The `Trigger` helper renders a `div`
// (`render="div"`). PopoverPositioner.spec.tsx / PopoverRoot.spec.tsx (type-level specs) are not
// ported.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Errored } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import {
  flush,
  isJSDOM,
  render as renderSync,
  screen,
  waitFor,
  waitForPositioned,
  waitSingleFrame,
} from 'test-utils';
import { Popover } from '..';
import { Tooltip } from '../../tooltip';
import { DirectionProvider } from '../../direction-provider';
import { describeConformance } from '../../../test/describeConformance';
import { positionerConformanceTests } from '../../../test/positionerConformanceTests';

function Trigger(props: Popover.Trigger.Props) {
  return <Popover.Trigger {...props} render="div" nativeButton={false} />;
}

/**
 * Renders and waits for the `positioner` test id, if rendered, to be positioned (upstream's
 * awaited `render` flushes Floating UI's async position inside `act`).
 */
async function render(ui: () => JSX.Element) {
  const result = renderSync(ui);
  const positioner = screen.queryByTestId('positioner');
  if (positioner) {
    await waitForPositioned(positioner);
    await waitSingleFrame();
    flush();
  }
  return result;
}

describe('<Popover.Positioner />', () => {
  describeConformance((props) => <Popover.Positioner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return renderSync(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>{node()}</Popover.Portal>
        </Popover.Root>
      ));
    },
  }));

  it('throws a descriptive error when rendered outside <Popover.Portal>', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Solid: the Root renders its children inside its own owner, so the error reaches the
      // nearest error boundary instead of escaping `render`.
      renderSync(() => (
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
  const triggerStyle = { width: `${anchorWidth}px`, height: `${anchorHeight}px` };
  const popupStyle = { width: `${popupWidth}px`, height: `${popupHeight}px` };

  positionerConformanceTests({
    render: renderSync,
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

  it.skipIf(isJSDOM)('remains anchored if keepMounted=false', async () => {
    const [top, setTop] = createSignal(0);
    function App() {
      return (
        <Popover.Root open>
          <Trigger
            style={{ width: '100px', height: '100px', position: 'relative', top: `${top()}px` }}
          >
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner">
              <Popover.Popup style={{ width: '100px', height: '100px' }}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    await render(() => <App />);
    const positioner = screen.getByTestId('positioner');

    const initial = { x: 5, y: 100 };
    const final = { x: 5, y: 200 };

    expect(positioner.getBoundingClientRect()).toMatchObject(initial);

    setTop(100);
    flush();

    await waitFor(() => {
      expect(positioner.getBoundingClientRect()).not.toMatchObject(initial);
    });

    expect(positioner.getBoundingClientRect()).toMatchObject(final);
  });

  it.skipIf(isJSDOM)('remains anchored if keepMounted=true', async () => {
    const [top, setTop] = createSignal(0);
    function App() {
      return (
        <Popover.Root open>
          <Trigger
            style={{ width: '100px', height: '100px', position: 'relative', top: `${top()}px` }}
          >
            Trigger
          </Trigger>
          <Popover.Portal keepMounted>
            <Popover.Positioner data-testid="positioner">
              <Popover.Popup style={{ width: '100px', height: '100px' }}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    await render(() => <App />);
    const positioner = screen.getByTestId('positioner');

    const initial = { x: 5, y: 100 };
    const final = { x: 5, y: 200 };

    expect(positioner.getBoundingClientRect()).toMatchObject(initial);

    setTop(100);
    flush();

    await waitFor(() => {
      expect(positioner.getBoundingClientRect()).not.toMatchObject(initial);
    });

    expect(positioner.getBoundingClientRect()).toMatchObject(final);
  });

  it.skipIf(isJSDOM)('does not follow the anchor when its ancestor scrolls', async () => {
    await render(() => (
      <div data-testid="scroller" style={{ height: '72px', overflow: 'auto' }}>
        <div style={{ height: '200px' }}>
          <Popover.Root open>
            <Trigger data-testid="trigger" style={triggerStyle}>
              Trigger
            </Trigger>
            <Popover.Portal>
              <Popover.Positioner data-testid="positioner" disableAnchorTracking>
                <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>
    ));

    const scroller = screen.getByTestId('scroller');
    const trigger = screen.getByTestId('trigger');
    const positioner = screen.getByTestId('positioner');
    const initialTriggerY = trigger.getBoundingClientRect().y;
    const initialPositionerY = positioner.getBoundingClientRect().y;

    scroller.scrollTop = 20;
    await waitSingleFrame();
    await waitSingleFrame();
    flush();

    expect(trigger.getBoundingClientRect().y).toBe(initialTriggerY - 20);
    expect(positioner.getBoundingClientRect().y).toBe(initialPositionerY);
  });

  it.skipIf(isJSDOM)('observes a custom anchor for keepMounted auto-updates', async () => {
    const originalResizeObserver = window.ResizeObserver;
    const observedElements: Element[] = [];

    class TestResizeObserver {
      observe(element: Element) {
        observedElements.push(element);
      }

      unobserve() {}

      disconnect() {}
    }

    window.ResizeObserver = TestResizeObserver as unknown as typeof ResizeObserver;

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
      await render(() => <App />);
      const anchor = screen.getByTestId('custom-anchor');

      await waitFor(() => {
        expect(observedElements).toContain(anchor);
      });
    } finally {
      window.ResizeObserver = originalResizeObserver;
    }
  });

  it.skipIf(isJSDOM)(
    'remains anchored to the trigger when closing from a tooltip trigger close',
    async () => {
      const testPopover = Popover.createHandle();

      function App() {
        const [open, setOpen] = createSignal(true);

        return (
          <>
            <Popover.Trigger
              handle={testPopover}
              id="trigger-1"
              style={{ width: '100px', height: '100px' }}
            >
              Trigger
            </Popover.Trigger>
            <Popover.Root
              handle={testPopover}
              open={open()}
              triggerId="trigger-1"
              onOpenChange={(nextOpen, eventDetails) => {
                if (!nextOpen) {
                  eventDetails.preventUnmountOnClose();
                }
                setOpen(nextOpen);
              }}
            >
              <Popover.Portal>
                <Popover.Positioner data-testid="positioner">
                  <Popover.Popup data-testid="popup" style={{ width: '160px', height: '120px' }}>
                    <Popover.Close
                      render={(popoverCloseProps) => (
                        <Tooltip.Root>
                          <Tooltip.Trigger {...(popoverCloseProps as any)}>Close</Tooltip.Trigger>
                          <Tooltip.Portal>
                            <Tooltip.Positioner>
                              <Tooltip.Popup>Tooltip</Tooltip.Popup>
                            </Tooltip.Positioner>
                          </Tooltip.Portal>
                        </Tooltip.Root>
                      )}
                    />
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </>
        );
      }

      const user = userEvent.setup();
      await render(() => <App />);
      const positioner = screen.getByTestId('positioner');
      const initialRect = positioner.getBoundingClientRect();

      await user.click(screen.getByRole('button', { name: 'Close' }));
      await waitSingleFrame();
      await waitSingleFrame();
      flush();

      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-ending-style');
      });

      const closingRect = positioner.getBoundingClientRect();
      expect(Math.abs(closingRect.x - initialRect.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(closingRect.y - initialRect.y)).toBeLessThanOrEqual(1);
    },
  );

  describe.skipIf(isJSDOM)('transform origin', () => {
    function getTransformOrigin() {
      return screen.getByTestId('positioner').style.getPropertyValue('--transform-origin');
    }

    it('points to the anchor center for center alignment', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner">
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      expect(getTransformOrigin()).toBe(`${popupWidth / 2}px 0px`);
    });

    it('points to the popup start edge for start alignment', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" align="start">
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      expect(getTransformOrigin()).toBe('0% 0px');
    });

    it('points to the popup logical start edge for start alignment in RTL', async () => {
      await render(() => (
        <div dir="rtl">
          <DirectionProvider direction="rtl">
            <Popover.Root open>
              <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
              <Popover.Portal>
                <Popover.Positioner data-testid="positioner" align="start" dir="rtl">
                  <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </DirectionProvider>
        </div>
      ));

      expect(getTransformOrigin()).toBe('100% 0px');
    });

    it('uses the floating element direction for RTL alignment', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" align="start" dir="rtl">
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      expect(getTransformOrigin()).toBe('100% 0px');
    });

    it('points to the popup end edge for end alignment', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" align="end">
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      expect(getTransformOrigin()).toBe('100% 0px');
    });

    it('points to the popup logical end edge for end alignment in RTL', async () => {
      await render(() => (
        <div dir="rtl">
          <DirectionProvider direction="rtl">
            <Popover.Root open>
              <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
              <Popover.Portal>
                <Popover.Positioner data-testid="positioner" align="end" dir="rtl">
                  <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </DirectionProvider>
        </div>
      ));

      expect(getTransformOrigin()).toBe('0% 0px');
    });

    it('places the side coordinate first for horizontal sides', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" side="right" align="start">
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      expect(getTransformOrigin()).toBe('0px 0%');
    });

    it('points to the popup end edge for horizontal end alignment', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, position: 'fixed', left: '200px', top: '50px' }}>
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" side="left" align="end" sideOffset={7}>
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      expect(getTransformOrigin()).toBe('calc(100% + 7px) 100%');
    });

    it('accounts for sideOffset', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" align="start" sideOffset={7}>
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      expect(getTransformOrigin()).toBe('0% -7px');
    });

    it('accounts for sideOffset on top side', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, position: 'fixed', left: '50px', top: '200px' }}>
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" align="start" side="top" sideOffset={7}>
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      expect(getTransformOrigin()).toBe('0% calc(100% + 7px)');
    });

    it('keeps the popup start edge as the origin with alignOffset', async () => {
      const alignOffset = 7;
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" align="start" alignOffset={alignOffset}>
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByText('Trigger');
      const positioner = screen.getByTestId('positioner');
      const anchorRect = trigger.getBoundingClientRect();
      const positionerRect = positioner.getBoundingClientRect();

      expect(positionerRect.left - anchorRect.left).toBe(alignOffset);
      expect(getTransformOrigin()).toBe('0% 0px');
    });

    it('does not let the virtual arrow displace the popup on a narrow anchor', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger
            style={{
              width: '2px',
              height: '20px',
              position: 'fixed',
              left: '50px',
              top: '50px',
            }}
          >
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" align="start" arrowPadding={20}>
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByText('Trigger');
      const positioner = screen.getByTestId('positioner');

      // The arrow padding must not move a popup that has no arrow to keep off its corners.
      expect(positioner.getBoundingClientRect().left).toBe(trigger.getBoundingClientRect().left);
      expect(getTransformOrigin()).toBe('0% 0px');
    });

    it('points to the flipped edge when the alignment flips', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, position: 'fixed', top: '50px', right: '4px' }}>
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner
              data-testid="positioner"
              align="start"
              collisionAvoidance={{ align: 'flip' }}
            >
              <Popover.Popup style={{ ...popupStyle, width: '240px' }}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const positioner = screen.getByTestId('positioner');

      expect(positioner.getAttribute('data-align')).toBe('end');
      expect(getTransformOrigin()).toBe('100% 0px');
    });

    it('keeps the popup start edge as the origin for a 1px cross-axis shift', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger
            style={{
              ...triggerStyle,
              position: 'fixed',
              left: `calc(100vw - ${popupWidth - 1}px)`,
              top: '50px',
            }}
          >
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner
              data-testid="positioner"
              align="start"
              collisionAvoidance={{ align: 'shift' }}
              collisionPadding={0}
            >
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByText('Trigger');
      const positioner = screen.getByTestId('positioner');
      const anchorRect = trigger.getBoundingClientRect();
      const positionerRect = positioner.getBoundingClientRect();

      expect(Math.round(positionerRect.left - anchorRect.left)).toBe(-1);
      expect(getTransformOrigin()).toBe('0% 0px');
    });

    it('points to the anchor center when start alignment is shifted on the cross axis', async () => {
      const shiftedPopupWidth = 240;
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, position: 'fixed', top: '50px', right: '10px' }}>
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner
              data-testid="positioner"
              align="start"
              collisionAvoidance={{ align: 'shift' }}
            >
              <Popover.Popup style={{ ...popupStyle, width: `${shiftedPopupWidth}px` }}>
                Popup
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByText('Trigger');
      const positioner = screen.getByTestId('positioner');
      const anchorRect = trigger.getBoundingClientRect();
      const positionerRect = positioner.getBoundingClientRect();

      expect(positionerRect.left).toBeLessThan(anchorRect.left);
      expect(getTransformOrigin()).toBe(
        `${anchorRect.x + anchorWidth / 2 - positionerRect.x}px 0px`,
      );
    });

    it('points to the anchor center when end alignment is shifted on the cross axis', async () => {
      const shiftedPopupWidth = 240;
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, position: 'fixed', left: '10px', top: '50px' }}>
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner
              data-testid="positioner"
              align="end"
              collisionAvoidance={{ align: 'shift' }}
            >
              <Popover.Popup style={{ ...popupStyle, width: `${shiftedPopupWidth}px` }}>
                Popup
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByText('Trigger');
      const positioner = screen.getByTestId('positioner');
      const anchorRect = trigger.getBoundingClientRect();
      const positionerRect = positioner.getBoundingClientRect();

      expect(positionerRect.right).toBeGreaterThan(anchorRect.right);
      expect(getTransformOrigin()).toBe(
        `${anchorRect.x + anchorWidth / 2 - positionerRect.x}px 0px`,
      );
    });

    it('points to the anchor center when horizontal alignment is shifted on the cross axis', async () => {
      const shiftedPopupHeight = 120;
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, position: 'fixed', left: '50px', bottom: '10px' }}>
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner
              data-testid="positioner"
              side="right"
              align="start"
              collisionAvoidance={{ align: 'shift' }}
            >
              <Popover.Popup style={{ ...popupStyle, height: `${shiftedPopupHeight}px` }}>
                Popup
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByText('Trigger');
      const positioner = screen.getByTestId('positioner');
      const anchorRect = trigger.getBoundingClientRect();
      const positionerRect = positioner.getBoundingClientRect();

      expect(positionerRect.top).toBeLessThan(anchorRect.top);
      expect(getTransformOrigin()).toBe(
        `0px ${anchorRect.y + anchorHeight / 2 - positionerRect.y}px`,
      );
    });

    it('points to the arrow when present regardless of alignment', async () => {
      const arrowSize = 10;
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, margin: '50px' }}>Trigger</Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" align="start">
              <Popover.Popup style={popupStyle}>
                <Popover.Arrow style={{ width: `${arrowSize}px`, height: `${arrowSize}px` }} />
                Popup
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      // With start alignment the anchor's center sits half an anchor width into the popup.
      expect(getTransformOrigin()).toBe(`${anchorWidth / 2}px 0px`);
    });

    it('points to the anchor center when the popup is shifted to overlap the anchor', async () => {
      await render(() => (
        <Popover.Root open>
          <Trigger style={{ ...triggerStyle, position: 'fixed', left: '50px', bottom: '10px' }}>
            Trigger
          </Trigger>
          <Popover.Portal>
            <Popover.Positioner data-testid="positioner" collisionAvoidance={{ side: 'shift' }}>
              <Popover.Popup style={popupStyle}>Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      const trigger = screen.getByText('Trigger');
      const positioner = screen.getByTestId('positioner');
      const anchorRect = trigger.getBoundingClientRect();
      const positionerRect = positioner.getBoundingClientRect();

      expect(positionerRect.top).toBeLessThan(anchorRect.bottom);
      expect(getTransformOrigin()).toBe(
        `${popupWidth / 2}px ${anchorRect.y + anchorHeight / 2 - positionerRect.y}px`,
      );
    });
  });
});
