// Port of packages/react/test/useTestInteractions.test.tsx
//
// Solid: each case runs the hook in a component rendered with `test-utils`; the body reads the
// live props untracked, as a one-off read outside JSX. Props are lowercase DOM attributes
// (`tabindex`), and `mergeProps` turns a boolean `aria-*` value into a string (see
// `mergeProps.ts`). Dropped: "prop getters are memoized", which counts React re-renders; the hook
// runs once here, so its getters can't change.
import { vi, expect, describe, it } from 'vitest';
import { untrack } from 'solid-js';
import { render } from 'test-utils';
import { useTestInteractions } from './useTestInteractions';
import { FOCUSABLE_ATTRIBUTE } from '../src/utils/popups/constants';

describe('useTestInteractions', () => {
  // Solid: renders a component whose body runs `body` once, untracked.
  function renderApp(body: () => void) {
    function App() {
      untrack(body);
      return null;
    }
    render(() => <App />);
  }

  it('correctly merges functions', () => {
    const firstInteractionOnClick = vi.fn();
    const secondInteractionOnClick = vi.fn();
    const secondInteractionOnKeyDown = vi.fn();
    const userOnClick = vi.fn();

    renderApp(() => {
      const { getReferenceProps } = useTestInteractions([
        { reference: { onClick: firstInteractionOnClick } },
        {
          reference: {
            onClick: secondInteractionOnClick,
            onKeyDown: secondInteractionOnKeyDown,
          },
        },
      ]);

      const { onClick, onKeyDown } = getReferenceProps({ onClick: userOnClick });

      onClick();
      onKeyDown();
    });

    expect(firstInteractionOnClick).toHaveBeenCalledTimes(1);
    expect(secondInteractionOnClick).toHaveBeenCalledTimes(1);
    expect(userOnClick).toHaveBeenCalledTimes(1);
    expect(secondInteractionOnKeyDown).toHaveBeenCalledTimes(1);
  });

  it('does not error with undefined user supplied functions', () => {
    renderApp(() => {
      const { getReferenceProps } = useTestInteractions([{ reference: { onClick() {} } }]);
      expect(() => getReferenceProps({ onClick: undefined }).onClick()).not.toThrowError();
    });
  });

  it('does not break props that start with `on`', () => {
    renderApp(() => {
      const { getReferenceProps } = useTestInteractions([]);

      const props = getReferenceProps({
        onlyShowVotes: true,
        onyx: () => {},
      });

      expect(props.onlyShowVotes).toBe(true);
      expect(typeof props.onyx).toBe('function');
    });
  });

  it('does not break props that return values', () => {
    renderApp(() => {
      const { getReferenceProps } = useTestInteractions([]);

      const props = getReferenceProps({
        onyx: () => 'returned value',
      });

      expect(props.onyx()).toBe('returned value');
    });
  });

  it('adds focusable props to floating elements', () => {
    renderApp(() => {
      const { getFloatingProps } = useTestInteractions([]);
      const props = getFloatingProps();

      expect(props.tabindex).toBe(-1);
      expect(props[FOCUSABLE_ATTRIBUTE]).toBe('');
    });
  });

  it('strips active and selected from item props passed to item callbacks', () => {
    const item = vi.fn((props: { active?: boolean; selected?: boolean }) => ({
      role: 'option' as const,
      tabindex: props.active ? 0 : -1,
      'aria-selected': props.selected,
    }));

    renderApp(() => {
      const { getItemProps } = useTestInteractions([{ item }]);
      const props = getItemProps({ active: true, selected: true });

      expect(item).toHaveBeenCalledWith({ active: true, selected: true });
      expect(props.active).toBeUndefined();
      expect(props.selected).toBeUndefined();
      expect(props.role).toBe('option');
      expect(props.tabindex).toBe(0);
      // Solid: `mergeProps` stringifies boolean `aria-*` values.
      expect(props['aria-selected']).toBe('true');
    });
  });
});
