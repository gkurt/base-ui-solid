import { cleanup, fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from './index';

afterEach(cleanup);
const tick = () => new Promise((r) => setTimeout(r, 0));

function Tip(props: { label: string; delay?: number; onOpenChange?: (o: boolean, d: any) => void }) {
  return (
    <Tooltip.Root onOpenChange={props.onOpenChange}>
      <Tooltip.Trigger delay={props.delay}>{props.label}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner>
          <Tooltip.Popup>{`${props.label} tip`}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

describe('Tooltip', () => {
  it('opens after the hover delay and closes on leave', async () => {
    vi.useFakeTimers();
    const onOpenChange = vi.fn();
    render(() => <Tip label="A" delay={300} onOpenChange={onOpenChange} />);
    const trigger = screen.getByRole('button');
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    vi.advanceTimersByTime(299);
    flush();
    expect(screen.queryByText('A tip')).toBeNull();
    vi.advanceTimersByTime(1);
    flush();
    expect(screen.getByText('A tip')).toHaveAttribute('data-open');
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: 'trigger-hover' }));
    expect(trigger).toHaveAttribute('aria-describedby', screen.getByText('A tip').id);
    fireEvent.pointerLeave(trigger, { pointerType: 'mouse' });
    vi.advanceTimersByTime(100);
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.anything());
    // The exit transition's frame/timeout fallbacks were scheduled on the fake clock.
    vi.advanceTimersByTime(100);
    flush();
    vi.useRealTimers();
    await waitFor(() => expect(screen.queryByText('A tip')).toBeNull());
  });

  it('opens on focus and closes on Escape and on press', async () => {
    render(() => <Tip label="B" />);
    const trigger = screen.getByRole('button');
    fireEvent.focus(trigger);
    expect(screen.getByText('B tip')).toHaveAttribute('data-instant', 'focus');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.getByText('B tip')).toHaveAttribute('data-instant', 'dismiss');
    expect(screen.getByText('B tip')).toHaveAttribute('data-closed');
    await waitFor(() => expect(screen.queryByText('B tip')).toBeNull());
    fireEvent.focus(trigger);
    expect(screen.getByText('B tip')).toBeInTheDocument();
    fireEvent.pointerDown(trigger);
    await waitFor(() => expect(screen.queryByText('B tip')).toBeNull());
  });

  it('Provider opens the next tooltip instantly', () => {
    vi.useFakeTimers();
    render(() => (
      <Tooltip.Provider delay={500}>
        <Tip label="One" />
        <Tip label="Two" />
      </Tooltip.Provider>
    ));
    const [one, two] = screen.getAllByRole('button');
    fireEvent.pointerEnter(one, { pointerType: 'mouse' });
    vi.advanceTimersByTime(500);
    flush();
    expect(screen.getByText('One tip')).toBeInTheDocument();
    expect(screen.getByText('One tip')).not.toHaveAttribute('data-instant');
    fireEvent.pointerLeave(one, { pointerType: 'mouse' });
    fireEvent.pointerEnter(two, { pointerType: 'mouse' });
    expect(screen.getByText('Two tip')).toHaveAttribute('data-instant', 'delay');
    vi.useRealTimers();
  });

  it('disabled root never opens', () => {
    render(() => (
      <Tooltip.Root disabled>
        <Tooltip.Trigger>T</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner>
            <Tooltip.Popup>tip</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    ));
    fireEvent.focus(screen.getByRole('button'));
    expect(screen.queryByText('tip')).toBeNull();
  });
});
