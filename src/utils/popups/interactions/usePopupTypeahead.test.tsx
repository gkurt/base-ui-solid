// Port of packages/react/src/utils/popups/interactions/usePopupTypeahead.test.tsx
//
// Solid: rewritten against `test-utils`. Upstream renders through the Floating UI test helper
// `test/floating-ui-tests/useFloating` and `useTestInteractions`, which aren't ported; the
// components spread the hook's prop bags directly. `userEvent.keyboard` becomes
// `fireEvent.keyDown` on the focused element. The `useClick` and StrictMode variants are dropped.
import { createSignal, For, Show } from 'solid-js';
import { vi, expect, beforeEach, afterEach, describe, it } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { useFloatingRootStore } from '../floating-root/useFloatingRootStore';
import { usePopupTypeahead } from './usePopupTypeahead';
import type { UsePopupTypeaheadProps } from './usePopupTypeahead';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function useTestFloating(options: { open: () => boolean; onOpenChange?: (open: boolean) => void }) {
  const [reference, setReference] = signal<Element | null>(null);
  const [floating, setFloating] = signal<HTMLElement | null>(null);
  const store = useFloatingRootStore({
    get open() {
      return options.open();
    },
    onOpenChange: (open) => options.onOpenChange?.(open),
    elements: {
      get anchor() {
        return reference();
      },
      get positionerElement() {
        return floating();
      },
    },
  });
  return { store, setReference, setFloating };
}

/**
 * Types `key` into the focused element, or the body.
 */
function keyboard(keys: string) {
  for (const key of keys) {
    fireEvent.keyDown(document.activeElement ?? document.body, { key });
  }
}

interface MatchSpyProps {
  onMatch?: ((index: number) => void) | undefined;
}

function Combobox(
  props: MatchSpyProps &
    Pick<UsePopupTypeaheadProps, 'onTyping'> & {
      list?: Array<string>;
      open?: boolean;
    },
) {
  const [open, setOpen] = createSignal(true);
  const [activeIndex, setActiveIndex] = createSignal<null | number>(null);
  const { store, setReference, setFloating } = useTestFloating({
    open: () => props.open ?? open(),
    onOpenChange: setOpen,
  });
  const listRef = { current: props.list ?? ['one', 'two', 'three'] };
  const typeahead = usePopupTypeahead(store, {
    listRef,
    get activeIndex() {
      return activeIndex();
    },
    onMatch(index) {
      setActiveIndex(index);
      props.onMatch?.(index);
    },
    get onTyping() {
      return props.onTyping;
    },
  });

  return (
    <>
      <input role="combobox" {...typeahead.reference} ref={(node) => setReference(node)} />
      <div role="listbox" {...typeahead.floating} ref={(node) => setFloating(node)} />
    </>
  );
}

function ComboboxWithElementsRef(
  props: MatchSpyProps & {
    list?: Array<string>;
    hiddenIndices?: Array<number>;
  },
) {
  const [activeIndex, setActiveIndex] = createSignal<null | number>(null);
  const [open, setOpen] = createSignal(true);
  const { store, setReference, setFloating } = useTestFloating({
    open,
    onOpenChange: setOpen,
  });
  const listRef = { current: props.list ?? ['apple', 'apricot', 'banana'] };
  const elementsRef: { current: Array<HTMLElement | null> } = { current: [] };
  const typeahead = usePopupTypeahead(store, {
    listRef,
    elementsRef,
    get activeIndex() {
      return activeIndex();
    },
    onMatch(index) {
      setActiveIndex(index);
      props.onMatch?.(index);
    },
  });

  return (
    <>
      <input role="combobox" {...typeahead.reference} ref={(node) => setReference(node)} />
      <Show when={open()}>
        <div
          role="listbox"
          {...typeahead.floating}
          ref={(node) => setFloating(node)}
        >
          <For each={listRef.current}>
            {(value, index) => (
              <div
                role="option"
                aria-selected={activeIndex() === index() ? 'true' : 'false'}
                style={props.hiddenIndices?.includes(index()) ? { display: 'none' } : undefined}
                ref={(node) => {
                  elementsRef.current[index()] = node;
                }}
              >
                {value}
              </div>
            )}
          </For>
        </div>
      </Show>
    </>
  );
}

describe('usePopupTypeahead', () => {
  it('passes the matching keydown event to onMatch', () => {
    const onMatch = vi.fn();

    function App() {
      const { store, setReference } = useTestFloating({ open: () => true });
      const typeahead = usePopupTypeahead(store, {
        listRef: { current: ['one', 'two', 'three'] },
        activeIndex: null,
        onMatch,
      });
      return <input role="combobox" {...typeahead.reference} ref={(node) => setReference(node)} />;
    }

    render(() => <App />);

    screen.getByRole('combobox').focus();
    keyboard('t');

    expect(onMatch).toHaveBeenCalledTimes(1);
    expect(onMatch.mock.lastCall?.[0]).toBe(1);
    expect(onMatch.mock.lastCall?.[1].type).toBe('keydown');
    expect(onMatch.mock.lastCall?.[1].key).toBe('t');
  });

  it('cycles through matching items and wraps when a letter is repeated', () => {
    const onMatch = vi.fn();
    render(() => <Combobox onMatch={onMatch} />);

    screen.getByRole('combobox').focus();
    keyboard('ttt');

    expect(onMatch.mock.calls).toEqual([[1], [2], [1]]);
  });

  it('matches a double-letter prefix when the same letter is typed twice', () => {
    const onMatch = vi.fn();
    render(() => <Combobox onMatch={onMatch} list={['apple', 'apricot', 'aaron']} />);

    screen.getByRole('combobox').focus();
    keyboard('aa');

    expect(onMatch.mock.calls).toEqual([[0], [2]]);
  });

  it('starts from the current activeIndex and correctly loops', () => {
    const spy = vi.fn();
    render(() => <Combobox onMatch={spy} list={['Toy Story 2', 'Toy Story 3', 'Toy Story 4']} />);

    screen.getByRole('combobox').focus();

    keyboard('toy');
    expect(spy).toHaveBeenCalledWith(0);

    spy.mockReset();

    keyboard('toy');
    expect(spy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(750);

    keyboard('toy');
    expect(spy).toHaveBeenCalledWith(1);

    vi.advanceTimersByTime(750);

    keyboard('toy');
    expect(spy).toHaveBeenCalledWith(2);

    vi.advanceTimersByTime(750);

    keyboard('toy');
    expect(spy).toHaveBeenCalledWith(0);
  });

  it('matches a lowercase label when Caps Lock produces an uppercase key', () => {
    const spy = vi.fn();
    render(() => <Combobox onMatch={spy} />);

    screen.getByRole('combobox').focus();

    keyboard('T');
    expect(spy).toHaveBeenCalledWith(1);
  });

  it('does not depend on locale-sensitive lowercasing', () => {
    const toLocaleLowerCase = String.prototype.toLocaleLowerCase;
    const toLocaleLowerCaseSpy = vi
      .spyOn(String.prototype, 'toLocaleLowerCase')
      .mockImplementation(function lowerWithTurkishLocale(this: string) {
        return toLocaleLowerCase.call(this, 'tr');
      });

    try {
      const spy = vi.fn();
      render(() => <Combobox onMatch={spy} list={['Istanbul']} />);

      screen.getByRole('combobox').focus();

      keyboard('i');
      expect(spy).toHaveBeenCalledWith(0);
    } finally {
      toLocaleLowerCaseSpy.mockRestore();
    }
  });

  function App1(props: MatchSpyProps & { list: Array<string> }) {
    const [activeIndex, setActiveIndex] = createSignal<null | number>(null);
    const { store, setReference, setFloating } = useTestFloating({ open: () => true });
    const listRef = { current: props.list };
    const typeahead = usePopupTypeahead(store, {
      listRef,
      get activeIndex() {
        return activeIndex();
      },
      onMatch(index) {
        setActiveIndex(index);
        props.onMatch?.(index);
      },
    });
    let inputRef: HTMLInputElement | undefined;

    return (
      <>
        <div
          role="combobox"
          {...typeahead.reference}
          onClick={() => inputRef?.focus()}
          ref={(node) => setReference(node)}
        >
          <input ref={inputRef} readonly />
        </div>
        <div role="listbox" {...typeahead.floating} ref={(node) => setFloating(node)}>
          <For each={props.list}>
            {(value, i) => (
              <div
                role="option"
                tabindex={i() === activeIndex() ? 0 : -1}
                aria-selected={i() === activeIndex() ? 'true' : 'false'}
              >
                {value}
              </div>
            )}
          </For>
        </div>
      </>
    );
  }

  it('matches when focus is within reference', () => {
    const spy = vi.fn();
    render(() => <App1 onMatch={spy} list={['one', 'two', 'three']} />);

    fireEvent.click(screen.getByRole('combobox'));

    keyboard('t');
    expect(spy).toHaveBeenCalledWith(1);
  });

  it('matches when focus is within floating', () => {
    const spy = vi.fn();
    render(() => <App1 onMatch={spy} list={['one', 'two', 'three']} />);

    fireEvent.click(screen.getByRole('combobox'));

    keyboard('t');
    const option = screen.getByRole('option', { selected: true });
    expect(option.textContent).toBe('two');
    option.focus();
    expect(option).toHaveFocus();

    keyboard('h');
    expect(screen.getByRole('option', { selected: true }).textContent).toBe('three');
  });

  it('onTyping is called with typing activity', () => {
    const spy = vi.fn();
    render(() => <Combobox onTyping={spy} list={['one', 'two', 'three']} />);

    screen.getByRole('combobox').focus();

    keyboard('t');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(true);

    vi.advanceTimersByTime(750);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenCalledWith(false);
  });

  it('onTyping is called when the popup closes without moving focus', () => {
    const spy = vi.fn();
    const [open, setOpen] = createSignal(true);
    render(() => <Combobox open={open()} onTyping={spy} />);

    expect(spy).not.toHaveBeenCalled();

    screen.getByRole('combobox').focus();
    keyboard('t');
    expect(spy.mock.calls).toEqual([[true]]);

    setOpen(false);
    flush();
    expect(spy.mock.calls).toEqual([[true], [false]]);

    vi.advanceTimersByTime(750);
    expect(spy.mock.calls).toEqual([[true], [false]]);

    setOpen(true);
    flush();
    expect(spy.mock.calls).toEqual([[true], [false]]);
  });

  // Solid-only: the session continues while focus moves between the reference and the floating
  // element, and ends when focus leaves both.
  it('ends the typing session when focus leaves the reference and floating elements', () => {
    const spy = vi.fn();
    render(() => (
      <>
        <Combobox onTyping={spy} />
        <button type="button">outside</button>
      </>
    ));

    const combobox = screen.getByRole('combobox');
    combobox.focus();
    keyboard('t');
    expect(spy.mock.calls).toEqual([[true]]);

    fireEvent.focusOut(combobox, { relatedTarget: screen.getByRole('listbox') });
    expect(spy.mock.calls).toEqual([[true]]);

    fireEvent.focusOut(combobox, { relatedTarget: screen.getByRole('button') });
    expect(spy.mock.calls).toEqual([[true], [false]]);
  });

  it('skips hidden items when matching with elementsRef', () => {
    const spy = vi.fn();
    render(() => <ComboboxWithElementsRef onMatch={spy} hiddenIndices={[0]} />);

    screen.getByRole('combobox').focus();

    keyboard('a');
    expect(spy).toHaveBeenCalledWith(1);
  });

  it('does not let hidden double-letter items block rapid cycling with elementsRef', () => {
    const spy = vi.fn();
    render(() => (
      <ComboboxWithElementsRef
        onMatch={spy}
        list={['aaron', 'apple', 'avocado']}
        hiddenIndices={[0]}
      />
    ));

    screen.getByRole('combobox').focus();

    keyboard('a');
    expect(spy).toHaveBeenLastCalledWith(1);

    keyboard('a');
    expect(spy).toHaveBeenLastCalledWith(2);
  });

  it('skips visibility:hidden items when matching with elementsRef', () => {
    const spy = vi.fn();
    render(() => <ComboboxWithElementsRef onMatch={spy} />);

    const apple = screen.getByRole('option', { name: 'apple' });

    apple.style.visibility = 'hidden';

    screen.getByRole('combobox').focus();

    keyboard('a');
    expect(spy).toHaveBeenCalledWith(1);
  });
});
