// Solid-only: upstream has no test for this module. Checks the interaction type tracking.
import { describe, expect, it } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { useOpenInteractionType } from './useOpenInteractionType';

describe('useOpenInteractionType', () => {
  function setup() {
    const [open, setOpen] = signal(false);
    let result!: ReturnType<typeof useOpenInteractionType>;

    function Test() {
      result = useOpenInteractionType(open);
      return (
        <button
          onPointerDown={result.triggerProps.onPointerDown}
          onClick={(event) => {
            result.triggerProps.onClick(event);
            setOpen(true);
          }}
        >
          {result.openMethod() ?? 'none'}
        </button>
      );
    }

    render(() => <Test />);
    return { result: () => result, setOpen };
  }

  it('records the pointer type that opened the popup', () => {
    const { result } = setup();
    const button = screen.getByRole('button');

    fireEvent.pointerDown(button, { pointerType: 'touch' });
    fireEvent.click(button, { detail: 1 });

    expect(result().openMethod()).toBe('touch');
    expect(button).toHaveTextContent('touch');
  });

  it('records a keyboard press', () => {
    const { result } = setup();

    fireEvent.click(screen.getByRole('button'), { detail: 0 });

    expect(result().openMethod()).toBe('keyboard');
  });

  it('keeps the opening type while open and resets it when the popup closes', () => {
    const { result, setOpen } = setup();
    const button = screen.getByRole('button');

    fireEvent.click(button, { detail: 0 });
    expect(result().openMethod()).toBe('keyboard');

    fireEvent.pointerDown(button, { pointerType: 'mouse' });
    expect(result().openMethod()).toBe('keyboard');

    setOpen(false);
    flush();
    expect(result().openMethod()).toBe(null);
  });
});
