// Port of packages/react/src/utils/popups/interactions/useTypeahead.test.tsx
//
// Solid: rewritten against `test-utils`. `useImperativeHandle` becomes a callback that receives
// the hook's return value.
import { expect, vi, describe, it } from 'vitest';
import { fireEvent, render, screen } from 'test-utils';
import { useTypeahead } from './useTypeahead';
import type { UseTypeaheadProps, UseTypeaheadReturnValue } from './useTypeahead';

const LABELS = ['ab', 'b', 'c'];

function List(
  props: Pick<UseTypeaheadProps, 'onMatch' | 'onTyping' | 'stopTypingKeys'> &
    Partial<Pick<UseTypeaheadProps, 'getLabel'>> & {
      actions: (value: UseTypeaheadReturnValue) => void;
    },
) {
  const typeahead = useTypeahead({
    getLabel: (index) => (props.getLabel ? props.getLabel(index) : (LABELS[index] ?? null)),
    getCount: () => LABELS.length,
    getActiveIndex: () => null,
    get onMatch() {
      return props.onMatch;
    },
    get onTyping() {
      return props.onTyping;
    },
    get stopTypingKeys() {
      return props.stopTypingKeys;
    },
  });
  props.actions(typeahead);

  return <div role="listbox" tabindex={0} onKeyDown={typeahead.onKeyDown} />;
}

describe('useTypeahead', () => {
  function renderList(props: Partial<Pick<UseTypeaheadProps, 'stopTypingKeys' | 'getLabel'>> = {}) {
    const onMatch = vi.fn();
    const onTyping = vi.fn();
    let actions!: UseTypeaheadReturnValue;
    render(() => (
      <List
        actions={(value) => {
          actions = value;
        }}
        onMatch={onMatch}
        onTyping={onTyping}
        stopTypingKeys={props.stopTypingKeys}
        getLabel={props.getLabel}
      />
    ));
    return { onMatch, onTyping, actions };
  }

  function type(key: string) {
    const list = screen.getByRole('listbox');
    list.focus();
    fireEvent.keyDown(list, { key });
  }

  describe('prop: stopTypingKeys', () => {
    it.each([
      { name: 'stops', stopTypingKeys: true, reachesDocument: 0 },
      { name: 'does not stop', stopTypingKeys: false, reachesDocument: 1 },
    ])(
      '$name a typed key from reaching other handlers: $stopTypingKeys',
      ({ stopTypingKeys, reachesDocument }) => {
        const handleDocumentKeyDown = vi.fn();
        // Solid: `onKeyDown` is delegated to the document, so listen on the window to see
        // whether the event kept propagating.
        window.addEventListener('keydown', handleDocumentKeyDown);

        try {
          renderList({ stopTypingKeys });

          type('c');

          expect(handleDocumentKeyDown).toHaveBeenCalledTimes(reachesDocument);
        } finally {
          window.removeEventListener('keydown', handleDocumentKeyDown);
        }
      },
    );
  });

  describe('prop: getLabel', () => {
    it('stops reading labels at the first match', () => {
      const getLabel = vi.fn((index: number) => LABELS[index] ?? null);
      renderList({ getLabel });

      type('a');

      expect(getLabel).toHaveBeenCalledTimes(1);
    });
  });

  it('adds keys typed in quick succession to one search', () => {
    const { onMatch } = renderList();

    type('a');
    type('b');

    expect(onMatch.mock.calls.map(([index]) => index)).toEqual([0, 0]);
  });

  it.each([{ name: 'endSession' as const }, { name: 'reset' as const }])(
    '$name starts a new search with the next key',
    ({ name }) => {
      const { onMatch, actions } = renderList();

      type('a');
      actions[name]();
      type('b');

      expect(onMatch.mock.calls.map(([index]) => index)).toEqual([0, 1]);
    },
  );

  describe('endSession', () => {
    it('reports that typing stopped', () => {
      const { onTyping, actions } = renderList({ stopTypingKeys: true });
      type('a');
      expect(onTyping).toHaveBeenLastCalledWith(true);

      actions.endSession();

      expect(onTyping).toHaveBeenLastCalledWith(false);
    });
  });

  // Solid-only: upstream covers the reset timeout in `usePopupTypeahead.test.tsx`.
  it('starts a new search after resetMs', () => {
    vi.useFakeTimers();
    try {
      const { onMatch, onTyping } = renderList({ stopTypingKeys: true });

      type('a');
      vi.advanceTimersByTime(749);
      type('b');
      expect(onMatch.mock.calls.map(([index]) => index)).toEqual([0, 0]);

      vi.advanceTimersByTime(750);
      expect(onTyping).toHaveBeenLastCalledWith(false);

      type('b');
      expect(onMatch.mock.calls.map(([index]) => index)).toEqual([0, 0, 1]);
    } finally {
      vi.useRealTimers();
    }
  });
});
