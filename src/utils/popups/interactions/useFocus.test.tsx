// Port of packages/react/src/utils/popups/interactions/useFocus.test.tsx (rewritten for Solid)
// Solid: upstream's `useFloating` test harness becomes `useTestFloating` (a `FloatingRootStore`);
// `act(...)` + timers become `vi.advanceTimersByTime` + `flush()`. The cases after the first are
// Solid-only checks of the basic behavior.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Show } from 'solid-js';
import { fireEvent, flush, isJSDOM, render, screen } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import type { FloatingRootStore } from '../floating-root/FloatingRootStore';
import { useFocus } from './useFocus';
import type { UseFocusProps } from './useFocus';
import { useTestInteractions } from '../../../../test/useTestInteractions';
import { useTestFloating } from '../../../../test/floating-ui-tests/useFloating';

function App(props: UseFocusProps & { onStore?: (store: FloatingRootStore) => void }) {
  const [open, setOpen] = signal(false);
  const { refs, store } = useTestFloating({
    open,
    onOpenChange: (nextOpen) => setOpen(nextOpen),
  });
  props.onStore?.(store);
  const { getReferenceProps, getFloatingProps } = useTestInteractions([useFocus(store, props)]);

  return (
    <>
      <button {...getReferenceProps({ ref: refs.setReference })} />
      <button data-testid="other" />
      <Show when={open()}>
        <div role="tooltip" {...getFloatingProps({ ref: refs.setFloating })} />
      </Show>
    </>
  );
}

describe.skipIf(!isJSDOM)('useFocus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not reopen when focus is restored after leaving the tab', () => {
    render(() => <App delay={100} />);
    const button = screen.getAllByRole('button')[0];

    button.focus();
    flush();

    window.dispatchEvent(new Event('blur'));
    fireEvent.focusIn(button);

    vi.advanceTimersByTime(200);
    flush();

    expect(screen.queryByRole('tooltip')).toBe(null);
  });

  it('opens on focus and closes when focus moves away', () => {
    render(() => <App />);
    const button = screen.getAllByRole('button')[0];

    button.focus();
    flush();
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    screen.getByTestId('other').focus();
    vi.advanceTimersByTime(0);
    flush();
    expect(screen.queryByRole('tooltip')).toBe(null);
  });

  it('waits for the delay before opening', () => {
    render(() => <App delay={100} />);
    const button = screen.getAllByRole('button')[0];

    button.focus();
    flush();
    expect(screen.queryByRole('tooltip')).toBe(null);

    vi.advanceTimersByTime(100);
    flush();
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  it('does not reopen on focus after an Escape dismissal until the pointer leaves', () => {
    let store!: FloatingRootStore;
    render(() => <App onStore={(value) => (store = value)} />);
    const button = screen.getAllByRole('button')[0];

    button.focus();
    flush();
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    store.setOpen(false, createChangeEventDetails(REASONS.escapeKey, new KeyboardEvent('keydown')));
    flush();
    expect(screen.queryByRole('tooltip')).toBe(null);

    fireEvent.focusIn(button);
    expect(screen.queryByRole('tooltip')).toBe(null);

    fireEvent.mouseLeave(button);
    fireEvent.focusIn(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  it('does nothing when disabled', () => {
    render(() => <App enabled={false} />);
    const button = screen.getAllByRole('button')[0];

    button.focus();
    flush();
    expect(screen.queryByRole('tooltip')).toBe(null);
  });
});
