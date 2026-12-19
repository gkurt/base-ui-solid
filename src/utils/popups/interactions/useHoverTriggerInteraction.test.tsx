// Port of packages/react/src/utils/popups/interactions/useHoverTriggerInteraction.test.tsx
//
// Solid: rewritten against `test-utils`. Upstream renders through the Floating UI test helper
// `test/floating-ui-tests/useFloating`, which isn't ported; `useTestFloating` below is the part of
// it these tests use (a `FloatingRootStore` whose anchor and positioner follow the rendered
// elements). `act(...)` + timers become `vi.advanceTimersByTime` + `flush()`.
import { createSignal, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { vi, expect, it, describe, beforeEach, afterEach } from 'vitest';
import { fireEvent, flush, isJSDOM, render, screen } from 'test-utils';
import type { FloatingRootStore } from '../floating-root/FloatingRootStore';
import { REASONS } from '../../../internals/reasons';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { safePolygon } from './safePolygon';
import { useHoverPopupInteraction } from './useHoverPopupInteraction';
import { getHoverIntent } from './hoverIntent';
import { useHoverTriggerInteraction } from './useHoverTriggerInteraction';
import type { UseHoverTriggerInteractionProps } from './useHoverTriggerInteraction';
import { useTestFloating } from '../../../../test/floating-ui-tests/useFloating';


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

describe.skipIf(!isJSDOM)('useHoverTriggerInteraction', () => {
  it('updates the handleClose options during render', () => {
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

  it('does not treat a synthetic child target as inactive when the native path differs', () => {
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
                store.context.triggerElements.add('trigger', node);
              }}
            >
              <span data-testid="child" />
            </button>
          </div>
          <button
            data-testid="other-trigger"
            ref={(node) => {
              store.context.triggerElements.add('other-trigger', node);
            }}
          />
          <Show when={open()}>
            <Floating setFloating={setFloating} />
          </Show>
        </>
      );
    }

    render(() => <App />);

    const wrapper = screen.getByTestId('wrapper');
    const trigger = screen.getByTestId('trigger');
    const otherTrigger = screen.getByTestId('other-trigger');
    const child = screen.getByTestId('child');

    fireEvent.pointerEnter(wrapper, { pointerType: 'mouse' });
    // Entering the active trigger clears `blockMouseMove`, so a misclassified move would reopen.
    fireEvent.mouseEnter(trigger);

    const event = new MouseEvent('mousemove', { bubbles: true });
    Object.defineProperties(event, {
      // Deliberately skew the native path so `getTarget(nativeEvent)` resolves to another
      // registered trigger while `event.target` remains `child`.
      composedPath: {
        configurable: true,
        value: () => [otherTrigger, wrapper],
      },
      movementX: {
        configurable: true,
        value: 10,
      },
      movementY: {
        configurable: true,
        value: 0,
      },
    });

    fireEvent(child, event);

    expect(onOpenChange).toHaveBeenCalledTimes(0);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  it('treats disabled child trigger as inactive in wrapper fallback mode', () => {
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
          <button
            data-testid="active-trigger"
            ref={(node) => {
              setReference(node);
              triggerElementRef.current = node;
            }}
          />
          <div data-testid="inactive-wrapper" {...hoverProps}>
            <button
              data-testid="disabled-trigger"
              data-trigger-disabled
              ref={(node) => {
                store.context.triggerElements.add('disabled-trigger', node);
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

    const activeTrigger = screen.getByTestId('active-trigger');
    const wrapper = screen.getByTestId('inactive-wrapper');
    const disabledTrigger = screen.getByTestId('disabled-trigger');

    fireEvent.pointerEnter(activeTrigger, { pointerType: 'mouse' });
    fireEvent.mouseEnter(activeTrigger);
    fireEvent.pointerEnter(wrapper, { pointerType: 'mouse' });
    fireEvent.mouseMove(disabledTrigger, { movementX: 10, movementY: 0 });

    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('tooltip')).not.toBe(null);
  });

  it('reopens immediately for same trigger in delegated wrapper mode during close transition', () => {
    const onOpenChange = vi.fn();
    let closeFromHover: (() => void) | null = null;

    function App() {
      const [open, setOpen] = createSignal(true);
      const triggerElementRef: { current: Element | null } = { current: null };
      const { store, setReference, setFloating } = useTestFloating({
        open,
        onOpenChange(nextOpen, details) {
          onOpenChange(nextOpen, details);
          setOpen(nextOpen);
          // Simulate active close transition lifecycle while closed. Solid: upstream assigns
          // `state.transitionStatus` during render; the port's store forbids direct writes.
          store.set('transitionStatus', nextOpen ? undefined : 'ending');
        },
      });

      closeFromHover = () => {
        store.setOpen(
          false,
          createChangeEventDetails(REASONS.triggerHover, new MouseEvent('mouseleave')),
        );
      };

      const hoverProps = useHoverTriggerInteraction(store, {
        mouseOnly: true,
        move: false,
        delay: { open: 500, close: 0 },
        triggerElementRef,
      });

      return (
        <>
          <div
            data-testid="wrapper"
            {...hoverProps}
            ref={(node) => {
              triggerElementRef.current = node;
            }}
          >
            <button
              data-testid="trigger"
              ref={(node) => {
                setReference(node);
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

    closeFromHover!();
    flush();
    expect(screen.queryByRole('tooltip')).toBe(null);

    fireEvent.pointerEnter(wrapper, { pointerType: 'mouse' });
    fireEvent.mouseEnter(wrapper);

    // Close from hover + immediate reopen without waiting open delay.
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(onOpenChange.mock.calls[1][0]).toBe(true);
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
