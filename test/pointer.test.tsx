// Port of packages/react/test/pointer.test.tsx
//
// Solid: handlers receive the native event (no synthetic `timeStamp` fallback), so the cases
// assert through Solid handlers as upstream asserts through React ones. Nothing dropped.
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { firePointer } from './pointer';

describe('firePointer', () => {
  function Target(props: { onEvent: (event: PointerEvent) => void }) {
    return (
      <div
        data-testid="target"
        onPointerDown={(event) => props.onEvent(event)}
        onPointerMove={(event) => props.onEvent(event)}
        onPointerUp={(event) => props.onEvent(event)}
      />
    );
  }

  // `timeStamp` is read-only and not a valid `PointerEventInit` member, so `fireEvent` drops it and
  // the event inherits the environment's clock instead. Every gesture test that asserts on
  // velocity depends on this helper putting the requested value back.
  it('reports the requested timeStamp to Solid handlers', () => {
    const seen: number[] = [];
    render(() => <Target onEvent={(event) => seen.push(event.timeStamp)} />);
    const target = screen.getByTestId('target');

    firePointer.down(target, { pointerId: 1, timeStamp: 1000 });
    firePointer.move(target, { pointerId: 1, timeStamp: 1050 });
    firePointer.up(target, { pointerId: 1, timeStamp: 1100 });

    expect(seen).toEqual([1000, 1050, 1100]);
  });

  // The rest of the init reaches the event through `createEvent`'s constructor, so it is only as
  // good as the environment's `PointerEvent`.
  it('delivers the rest of the init alongside the timeStamp', () => {
    const seen: Array<Record<string, unknown>> = [];
    render(() => (
      <Target
        onEvent={(event) =>
          seen.push({
            pointerId: event.pointerId,
            pointerType: event.pointerType,
            clientX: event.clientX,
            clientY: event.clientY,
            buttons: event.buttons,
            timeStamp: event.timeStamp,
          })
        }
      />
    ));

    firePointer.move(screen.getByTestId('target'), {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 120,
      clientY: 40,
      buttons: 1,
      timeStamp: 1050,
    });

    expect(seen).toEqual([
      {
        pointerId: 1,
        pointerType: 'mouse',
        clientX: 120,
        clientY: 40,
        buttons: 1,
        timeStamp: 1050,
      },
    ]);
  });

  it('rejects a non-positive timeStamp instead of falling back to the real clock', () => {
    const seen: number[] = [];
    render(() => <Target onEvent={(event) => seen.push(event.timeStamp)} />);
    const target = screen.getByTestId('target');

    expect(() => firePointer.down(target, { pointerId: 1, timeStamp: 0 })).toThrow(
      /timeStamp must be greater than 0/,
    );
    expect(seen).toEqual([]);
  });
});
