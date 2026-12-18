// Port of packages/react/src/utils/popups/interactions/useHoverTriggerInteraction.test.tsx
//
// Solid: rewritten against `test-utils`. Upstream renders through the Floating UI test helper
// `test/floating-ui-tests/useFloating`, which isn't ported; `useTestFloating` below is the part of
// it these tests use (a `FloatingRootStore` whose anchor and positioner follow the rendered
// elements). `act(...)` + timers become `vi.advanceTimersByTime` + `flush()`.
import { createSignal, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { vi, expect, it, describe, beforeEach, afterEach } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { useFloatingRootStore } from '../floating-root/useFloatingRootStore';
import type { FloatingRootStore } from '../floating-root/FloatingRootStore';
import type { BaseUIChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import { safePolygon } from './safePolygon';
import { useHoverPopupInteraction } from './useHoverPopupInteraction';
import { getHoverIntent } from './hoverIntent';
import { useHoverTriggerInteraction } from './useHoverTriggerInteraction';
import type { UseHoverTriggerInteractionProps } from './useHoverTriggerInteraction';

function useTestFloating(options: {
  open: () => boolean;
  onOpenChange: (open: boolean, details: BaseUIChangeEventDetails<string>) => void;
}) {
  const [reference, setReference] = signal<Element | null>(null);
  const [floating, setFloating] = signal<HTMLElement | null>(null);
  const store = useFloatingRootStore({
    get open() {
      return options.open();
    },
    onOpenChange: options.onOpenChange,
    elements: {
      get anchor() {
        return reference();
      },
      get positionerElement() {
        return floating();
      },
    },
  });
  return { store, setReference, setFloating };
}

/**
 * Renders the floating element and clears it from the store when it unmounts (Solid never calls a
 * ref with `null`).
 */
function Floating(props: { setFloating: (node: HTMLElement | null) => void; children?: JSX.Element }) {
  onCleanup(() => props.setFloating(null));
  return (
    <div role="tooltip" ref={(node) => props.setFloating(node)}>
      {props.children}
    </div>
  );
}

function advance(ms: number) {
  vi.advanceTimersByTime(ms);
  flush();
}

describe('useHoverTriggerInteraction', () => {
  it('updates the handleClose options when they change', () => {
    let store!: FloatingRootStore;
    const [block, setBlock] = createSignal(false);

    function App() {
      const floating = useTestFloating({ open: () => false, onOpenChange: () => {} });
      store = floating.store;
      useHoverTriggerInteraction(store, {
        get handleClose() {
          return safePolygon({ blockPointerEvents: block() });
        },
      });
      return null;
    }

    render(() => <App />);
    expect(getHoverIntent(store).handleCloseOptions?.blockPointerEvents).toBe(false);

    setBlock(true);
    flush();
    expect(getHoverIntent(store).handleCloseOptions?.blockPointerEvents).toBe(true);
  });

  it('does not treat child target as inactive when handlers are on a wrapper', () => {
    const onOpenChange = vi.fn();

    function App() {
      const [open, setOpen] = createSignal(true);
      const triggerElementRef: { current: Element | null } = { current: null };
      const { store, setReference, setFloating } = useTestFloating({
        open,
        onOpenChange(nextOpen, details) {
          onOpenChange(nextOpen, details);
          setOpen(nextOpen);
        },
      });

      const hoverProps = useHoverTriggerInteraction(store, {
        mouseOnly: true,
        restMs: 100,
        delay: { close: 0 },
        move: false,
        triggerElementRef,
      });

      return (
        <>
          <div data-testid="wrapper" {...hoverProps}>
            <button
              data-testid="trigger"
              ref={(node) => {
                setReference(node);
                triggerElementRef.current = node;
              }}
            />
          </div>
          <Show when={open()}>
            <Floating setFloating={setFloating} />
          </Show>
        </>
      );
    }

    render(() => <App />);

    const wrapper = screen.getByTestId('wrapper');
    const trigger = screen.getByTestId('trigger');

    fireEvent.pointerEnter(wrapper, { pointerType: 'mouse' });
    fireEvent.mouseEnter(wrapper);
    fireEvent.mouseMove(trigger, { movementX: 10, movementY: 0 });

    // Moving over the active trigger should not emit a redundant openchange.
    expect(onOpenChange).toHaveBeenCalledTimes(0);
    expect(screen.queryByRole('tooltip')).not.toBe(null);
  });

  describe('hover semantics', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function App(props: UseHoverTriggerInteractionProps) {
      const [open, setOpen] = createSignal(false);
      const triggerElementRef: { current: Element | null } = { current: null };
      const { store, setReference, setFloating } = useTestFloating({
        open,
        onOpenChange: (nextOpen) => setOpen(nextOpen),
      });
      const referenceProps = useHoverTriggerInteraction(store, {
        triggerElementRef,
        get delay() {
          return props.delay;
        },
        get restMs() {
          return props.restMs;
        },
      });
      useHoverPopupInteraction(store);

      return (
        <>
          <button
            {...referenceProps}
            ref={(node) => {
              setReference(node);
              triggerElementRef.current = node;
            }}
          />
          <Show when={open()}>
            <Floating setFloating={setFloating} />
          </Show>
        </>
      );
    }

    it('opens on mouseenter', () => {
      render(() => <App />);

      fireEvent.mouseEnter(screen.getByRole('button'));

      expect(screen.getByRole('tooltip')).toBeInTheDocument();
    });

    it('closes on mouseleave', () => {
      render(() => <App />);

      fireEvent.mouseEnter(screen.getByRole('button'));
      fireEvent.mouseLeave(screen.getByRole('button'));

      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    it('closes when the pointer moves onto the floating element without safePolygon', () => {
      render(() => <App />);

      fireEvent.mouseEnter(screen.getByRole('button'));

      fireEvent(
        screen.getByRole('button'),
        new MouseEvent('mouseleave', { relatedTarget: screen.getByRole('tooltip') }),
      );

      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    describe('prop: delay', () => {
      it('symmetric number', () => {
        render(() => <App delay={1000} />);

        fireEvent.mouseEnter(screen.getByRole('button'));

        advance(999);

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

        advance(1);

        expect(screen.getByRole('tooltip')).toBeInTheDocument();
      });

      it('open', () => {
        render(() => <App delay={{ open: 500 }} />);

        fireEvent.mouseEnter(screen.getByRole('button'));

        advance(499);

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

        advance(1);

        expect(screen.getByRole('tooltip')).toBeInTheDocument();
      });

      it('close', () => {
        render(() => <App delay={{ close: 500 }} />);

        fireEvent.mouseEnter(screen.getByRole('button'));
        fireEvent.mouseLeave(screen.getByRole('button'));

        advance(499);

        expect(screen.getByRole('tooltip')).toBeInTheDocument();

        advance(1);

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      });

      it('open with close 0', () => {
        render(() => <App delay={{ open: 500 }} />);

        fireEvent.mouseEnter(screen.getByRole('button'));

        advance(499);

        fireEvent.mouseLeave(screen.getByRole('button'));

        advance(1);

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      });

      it('restMs + nullish open delay should respect restMs', () => {
        render(() => <App restMs={100} delay={{ close: 100 }} />);

        fireEvent.mouseEnter(screen.getByRole('button'));

        advance(99);

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      });
    });

    it('restMs', () => {
      render(() => <App restMs={100} />);

      const button = screen.getByRole('button');

      const originalDispatchEvent = button.dispatchEvent;
      const spy = vi.spyOn(button, 'dispatchEvent').mockImplementation((event) => {
        Object.defineProperty(event, 'movementX', { value: 10 });
        Object.defineProperty(event, 'movementY', { value: 10 });
        return originalDispatchEvent.call(button, event);
      });

      fireEvent.mouseMove(button);

      advance(99);

      fireEvent.mouseMove(button);

      advance(1);

      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

      fireEvent.mouseMove(button);

      advance(100);

      expect(screen.getByRole('tooltip')).toBeInTheDocument();

      spy.mockRestore();
    });

    it('restMs does not reset timer for minor mouse movement', () => {
      render(() => <App restMs={100} />);

      const button = screen.getByRole('button');

      const originalDispatchEvent = button.dispatchEvent;
      const spy = vi.spyOn(button, 'dispatchEvent').mockImplementation((event) => {
        Object.defineProperty(event, 'movementX', { value: 1 });
        Object.defineProperty(event, 'movementY', { value: 0 });
        return originalDispatchEvent.call(button, event);
      });

      fireEvent.mouseMove(button);

      advance(99);

      fireEvent.mouseMove(button);

      advance(1);

      expect(screen.getByRole('tooltip')).toBeInTheDocument();

      spy.mockRestore();
    });

    it('reports the hover reason', () => {
      const reasons: string[] = [];

      function ReasonApp() {
        const [open, setOpen] = createSignal(false);
        const triggerElementRef: { current: Element | null } = { current: null };
        const { store, setReference, setFloating } = useTestFloating({
          open,
          onOpenChange(nextOpen, details) {
            reasons.push(details.reason);
            setOpen(nextOpen);
          },
        });
        const referenceProps = useHoverTriggerInteraction(store, { triggerElementRef });

        return (
          <>
            <button
              {...referenceProps}
              ref={(node) => {
                setReference(node);
                triggerElementRef.current = node;
              }}
            />
            <Show when={open()}>
              <Floating setFloating={setFloating} />
            </Show>
          </>
        );
      }

      render(() => <ReasonApp />);
      const button = screen.getByRole('button');
      fireEvent.mouseEnter(button);
      fireEvent.mouseLeave(button);

      expect(reasons).toEqual([REASONS.triggerHover, REASONS.triggerHover]);
    });

    // Solid-only: upstream covers the safe polygon in `safePolygon.test.ts` and the component
    // tests. This checks the hook wiring: leaving toward the popup keeps it open, leaving away
    // from it closes it.
    describe('prop: handleClose', () => {
      function rect(left: number, top: number, width: number, height: number) {
        return DOMRect.fromRect({ x: left, y: top, width, height });
      }

      function SafePolygonApp() {
        const [open, setOpen] = createSignal(false);
        const triggerElementRef: { current: Element | null } = { current: null };
        const { store, setReference, setFloating } = useTestFloating({
          open,
          onOpenChange: (nextOpen) => setOpen(nextOpen),
        });
        const referenceProps = useHoverTriggerInteraction(store, {
          triggerElementRef,
          handleClose: safePolygon(),
          getHandleCloseContext: () => ({
            placement: 'bottom',
            elements: {
              domReference: triggerElementRef.current,
              floating: store.select('positionerElement'),
            },
          }),
        });
        useHoverPopupInteraction(store);

        return (
          <>
            <button
              {...referenceProps}
              ref={(node) => {
                node.getBoundingClientRect = () => rect(0, 0, 100, 20);
                setReference(node);
                triggerElementRef.current = node;
              }}
            />
            <Show when={open()}>
              <Floating
                setFloating={(node) => {
                  if (node) {
                    node.getBoundingClientRect = () => rect(0, 40, 100, 100);
                  }
                  setFloating(node);
                }}
              />
            </Show>
          </>
        );
      }

      it('keeps the popup open while the pointer moves toward it', () => {
        render(() => <SafePolygonApp />);
        const button = screen.getByRole('button');

        fireEvent.mouseEnter(button);
        expect(screen.getByRole('tooltip')).toBeInTheDocument();

        fireEvent.mouseLeave(button, { clientX: 50, clientY: 19 });
        fireEvent.mouseMove(document, { clientX: 50, clientY: 30 });

        expect(screen.getByRole('tooltip')).toBeInTheDocument();
      });

      it('closes when the pointer leaves away from the popup', () => {
        render(() => <SafePolygonApp />);
        const button = screen.getByRole('button');

        fireEvent.mouseEnter(button);
        expect(screen.getByRole('tooltip')).toBeInTheDocument();

        fireEvent.mouseLeave(button, { clientX: 50, clientY: 1 });

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      });
    });
  });
});
