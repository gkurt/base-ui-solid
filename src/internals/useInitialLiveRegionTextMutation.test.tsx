// Port of packages/react/src/internals/useInitialLiveRegionTextMutation.test.tsx 
// Solid: refs are callbacks that set `ref.current`; `clock` is vitest's fake timers.
// Solid-only case: 'restores the text after the reset delay'.
import { expect, describe, it, vi, afterEach, beforeEach } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { render, screen, flush } from 'test-utils';
import {
  INITIAL_LIVE_REGION_TEXT_MUTATION_RESET_DELAY,
  useInitialLiveRegionTextMutation,
} from './useInitialLiveRegionTextMutation';

describe('useInitialLiveRegionTextMutation', () => {
  it('does nothing when its ref is not attached', () => {
    function Unattached() {
      useInitialLiveRegionTextMutation();
      return <div data-testid="status">Status</div>;
    }

    render(() => <Unattached />);

    expect(screen.getByTestId('status')).toHaveTextContent('Status');
  });

  it('marks the text when the element appears after mount', () => {
    const [present, setPresent] = createSignal(false);

    function Status() {
      const ref = useInitialLiveRegionTextMutation<HTMLDivElement>(present);
      return (
        <Show when={present()}>
          <div ref={(el) => (ref.current = el)} data-testid="status">
            Ready
          </div>
        </Show>
      );
    }

    render(() => <Status />);

    expect(screen.queryByTestId('status')).toBe(null);

    setPresent(true);
    flush();

    expect(screen.getByTestId('status').firstChild).toHaveProperty('nodeValue', 'Ready\u2060');
  });

  it('skips empty text nodes when finding the announcement text', () => {
    const text = document.createTextNode('Status');
    const empty = document.createTextNode('');

    function Status() {
      const ref = useInitialLiveRegionTextMutation<HTMLDivElement>();

      return (
        <div
          ref={(el) => {
            ref.current = el;
            el.append(text, empty);
          }}
          data-testid="status"
        />
      );
    }

    render(() => <Status />);

    expect(text.data).toBe('Status\u2060');
    expect(empty.data).toBe('');
  });

  describe('with fake timers', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(async () => {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    });

    it('does not overwrite text that changes before the reset', () => {
      function Status() {
        const ref = useInitialLiveRegionTextMutation<HTMLDivElement>();
        return (
          <div ref={(el) => (ref.current = el)} data-testid="status">
            Status
          </div>
        );
      }

      render(() => <Status />);
      const status = screen.getByTestId('status');
      status.firstChild!.nodeValue = 'Updated';

      vi.advanceTimersByTime(INITIAL_LIVE_REGION_TEXT_MUTATION_RESET_DELAY);

      expect(status).toHaveTextContent('Updated');
    });

    it('restores the text after the reset delay', () => {
      function Status() {
        const ref = useInitialLiveRegionTextMutation<HTMLDivElement>();
        return (
          <div ref={(el) => (ref.current = el)} data-testid="status">
            Status
          </div>
        );
      }

      render(() => <Status />);
      const status = screen.getByTestId('status');
      expect(status.firstChild).toHaveProperty('nodeValue', 'Status\u2060');

      vi.advanceTimersByTime(INITIAL_LIVE_REGION_TEXT_MUTATION_RESET_DELAY);

      expect(status.firstChild).toHaveProperty('nodeValue', 'Status');
    });
  });
});
