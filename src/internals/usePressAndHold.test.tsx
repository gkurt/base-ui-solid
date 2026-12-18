// Solid-only test: upstream covers usePressAndHold through NumberField's tests.
import { expect, describe, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from 'test-utils';
import { usePressAndHold } from './usePressAndHold';

describe('usePressAndHold', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(tick: () => boolean, onStop = vi.fn()) {
    function Test() {
      const elementRef = { current: null as HTMLElement | null };
      const { pointerHandlers } = usePressAndHold({
        disabled: false,
        tick,
        onStop,
        elementRef,
      });
      return (
        <button
          data-testid="button"
          ref={(el) => (elementRef.current = el)}
          onPointerDown={pointerHandlers.onPointerDown}
          onMouseUp={pointerHandlers.onMouseUp}
        />
      );
    }
    render(() => <Test />);
    return screen.getByTestId('button');
  }

  it('ticks once on mouse press, then repeatedly after the start delay', () => {
    vi.useFakeTimers();
    const tick = vi.fn(() => true);
    const onStop = vi.fn();
    const button = setup(tick, onStop);

    fireEvent.pointerDown(button, { pointerType: 'mouse', button: 0 });
    expect(tick).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(400);
    expect(tick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60 * 3);
    expect(tick).toHaveBeenCalledTimes(4);

    fireEvent.pointerUp(window, { pointerType: 'mouse' });
    expect(onStop).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(600);
    expect(tick).toHaveBeenCalledTimes(4);
  });

  it('stops when a tick returns false', () => {
    vi.useFakeTimers();
    const tick = vi.fn(() => false);
    const button = setup(tick);

    fireEvent.pointerDown(button, { pointerType: 'mouse', button: 0 });
    vi.advanceTimersByTime(1000);
    expect(tick).toHaveBeenCalledTimes(1);
  });
});
