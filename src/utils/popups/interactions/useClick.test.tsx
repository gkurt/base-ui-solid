// Port of packages/react/src/utils/popups/interactions/useClick.test.tsx (rewritten for Solid)
// Solid: upstream's `useFloating` test harness becomes `useTestFloating` (a `FloatingRootStore`).
// The hover-opened cases open the popup through the store with a `mouseenter` event instead of the
// hover interaction hooks, which `useClick` only sees through `openEvent`.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Show } from 'solid-js';
import { fireEvent, flush, isJSDOM, render, screen } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { resetAnimationFrameScheduler } from '../../../base-utils/useAnimationFrame';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import type { BaseUIChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import type { FloatingRootStore } from '../floating-root/FloatingRootStore';
import { useClick } from './useClick';
import type { UseClickProps } from './useClick';
import { useTestInteractions } from '../../../../test/useTestInteractions';
import { useTestFloating } from '../../../../test/floating-ui-tests/useFloating';

function App(
  props: UseClickProps & {
    initialOpen?: boolean;
    onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails<string>) => void;
    typeable?: boolean;
    onStore?: (store: FloatingRootStore) => void;
  },
) {
  const [open, setOpen] = signal(props.initialOpen ?? false);
  const { refs, store } = useTestFloating({
    open,
    onOpenChange(nextOpen, details) {
      props.onOpenChange?.(nextOpen, details);
      setOpen(nextOpen);
    },
  });
  props.onStore?.(store);
  const { getReferenceProps, getFloatingProps } = useTestInteractions([useClick(store, props)]);
  const referenceProps = getReferenceProps({ 'data-testid': 'reference', ref: refs.setReference });

  return (
    <>
      {props.typeable ? <input {...referenceProps} /> : <button {...referenceProps} />}
      <Show when={open()}>
        <div role="tooltip" {...getFloatingProps({ ref: refs.setFloating })} />
      </Show>
    </>
  );
}

function createMouseEvent(type: string, options: MouseEventInit = {}) {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    ...options,
  });
}

function createPointerEvent(type: string, pointerType: PointerEvent['pointerType']) {
  const event = createMouseEvent(type) as PointerEvent;
  Object.defineProperty(event, 'pointerType', {
    value: pointerType,
  });
  return event;
}

function click(element: Element) {
  element.dispatchEvent(createMouseEvent('click'));
  flush();
}

function pressMouse(element: Element) {
  element.dispatchEvent(createPointerEvent('pointerdown', 'mouse'));
  element.dispatchEvent(createMouseEvent('mousedown'));
  element.dispatchEvent(createMouseEvent('click'));
  flush();
}

describe.skipIf(!isJSDOM)('useClick', () => {
  beforeEach(() => {
    resetAnimationFrameScheduler();
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(
      (callback: FrameRequestCallback): number => {
        callback(0);
        return 0;
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('opens and closes on repeated clicks', () => {
    render(() => <App />);

    const button = screen.getByRole('button');

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    click(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    click(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  test('keeps open on repeated clicks when toggle is false', () => {
    render(() => <App toggle={false} />);

    const button = screen.getByRole('button');

    click(button);
    click(button);

    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  test('opens from the mousedown event path', () => {
    render(() => <App event="mousedown" />);

    const button = screen.getByRole('button');

    pressMouse(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  test('closes from the mousedown event path', () => {
    render(() => <App event="mousedown" initialOpen />);

    const button = screen.getByRole('button');

    pressMouse(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  test('ignores the click event after mousedown when event is mousedown-only', () => {
    render(() => <App event="mousedown-only" />);

    const button = screen.getByRole('button');

    pressMouse(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    click(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  test('ignores mouse input when ignoreMouse is true', () => {
    render(() => <App ignoreMouse />);

    const button = screen.getByRole('button');

    fireEvent.pointerDown(button, { pointerType: 'mouse' });
    fireEvent.click(button);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  test('delays touch opening when touchOpenDelay is set', () => {
    vi.useFakeTimers();

    render(() => <App touchOpenDelay={100} />);

    const button = screen.getByRole('button');

    fireEvent.pointerDown(button, { pointerType: 'touch' });
    fireEvent.click(button);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    vi.advanceTimersByTime(100);
    flush();

    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  test('delays touch opening from the deferred mousedown event path', () => {
    vi.useFakeTimers();

    const frameCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });

    render(() => <App event="mousedown" touchOpenDelay={100} />);

    const button = screen.getByRole('button');

    button.dispatchEvent(createPointerEvent('pointerdown', 'touch'));
    button.dispatchEvent(createMouseEvent('mousedown'));
    button.dispatchEvent(createMouseEvent('click'));
    flush();

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    frameCallbacks.forEach((callback) => callback(0));
    flush();

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    vi.advanceTimersByTime(100);
    flush();

    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  test('does not delay touch closing', () => {
    vi.useFakeTimers();

    render(() => <App initialOpen touchOpenDelay={100} />);

    const button = screen.getByRole('button');

    fireEvent.pointerDown(button, { pointerType: 'touch' });
    fireEvent.click(button);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  test('uses the configured reason', () => {
    const onOpenChange = vi.fn();

    render(() => <App onOpenChange={onOpenChange} reason={REASONS.inputPress} typeable />);

    click(screen.getByRole('textbox'));

    expect(onOpenChange).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ reason: REASONS.inputPress }),
    );
  });

  test('is disabled when enabled is false', () => {
    const [enabled, setEnabled] = signal(false);
    render(() => <App enabled={enabled()} />);

    const button = screen.getByRole('button');

    click(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    setEnabled(true);
    flush();

    click(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  function hoverOpen(store: FloatingRootStore, button: HTMLElement) {
    store.setOpen(
      true,
      createChangeEventDetails(REASONS.triggerHover, createMouseEvent('mouseenter'), button),
    );
    flush();
  }

  test('stickIfOpen true keeps a hover-opened popup open on first click', () => {
    let store!: FloatingRootStore;
    render(() => <App stickIfOpen onStore={(value) => (store = value)} />);

    const button = screen.getByRole('button');

    hoverOpen(store, button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    click(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  test('stickIfOpen false closes a hover-opened popup on first click', () => {
    let store!: FloatingRootStore;
    render(() => <App stickIfOpen={false} onStore={(value) => (store = value)} />);

    const button = screen.getByRole('button');

    hoverOpen(store, button);
    click(button);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});
