// Port of packages/react/src/utils/popups/interactions/useListNavigation.test.tsx
//
// Solid: rewritten against `test-utils`. Upstream renders through the Floating UI test helper
// `test/floating-ui-tests/useFloating`, `useTestInteractions` and the Floating UI fixtures
// (`Menu`, `Grid`, `ComplexGrid`, ...), which aren't ported. The components below spread the
// hook's prop bags directly, and open on click with a plain handler instead of `useClick`. The
// fixture-based tests (grids, nested menu fixtures) are replaced by smaller nested-list tests.
import { createSignal, For, omit, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { vi, it, describe, expect } from 'vitest';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import type { HTMLProps } from '../../../internals/types';
import { mergeProps } from '../../../merge-props';
import { useFloatingRootStore } from '../floating-root/useFloatingRootStore';
import { useListNavigation } from './useListNavigation';
import type { UseListNavigationProps } from './useListNavigation';

function useTestFloating(options: { open: () => boolean; onOpenChange: (open: boolean) => void }) {
  const [reference, setReference] = signal<Element | null>(null);
  const [floating, setFloating] = signal<HTMLElement | null>(null);
  const store = useFloatingRootStore({
    get open() {
      return options.open();
    },
    onOpenChange: options.onOpenChange,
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
 * The floating element. Clears it from the store when it unmounts (Solid never calls a ref with
 * `null`).
 */
function Floating(
  props: HTMLProps & {
    setFloating: (node: HTMLElement | null) => void;
  },
) {
  const others = omit(props, 'setFloating', 'ref');
  onCleanup(() => props.setFloating(null));
  // `tabindex` lets the floating element take focus back from a hovered item (jsdom only focuses
  // focusable elements).
  return <div tabindex={-1} {...others} ref={(node) => props.setFloating(node)} />;
}

type AppProps = Omit<Partial<UseListNavigationProps>, 'listRef'> & {
  disableFirstItem?: boolean;
  hideFirstItem?: boolean;
  firstItemStyle?: JSX.CSSProperties;
};

const ITEMS = ['one', 'two', 'three'];

function App(props: AppProps = {}) {
  const [open, setOpen] = createSignal(false);
  const listRef: { current: Array<HTMLElement | null> } = { current: [] };
  const [activeIndex, setActiveIndex] = createSignal<null | number>(null);
  const { store, setReference, setFloating } = useTestFloating({
    open,
    onOpenChange: setOpen,
  });
  const navigation = useListNavigation(store, {
    get selectedIndex() {
      return props.selectedIndex;
    },
    get loopFocus() {
      return props.loopFocus;
    },
    get orientation() {
      return props.orientation;
    },
    get rtl() {
      return props.rtl;
    },
    get virtual() {
      return props.virtual;
    },
    get allowEscape() {
      return props.allowEscape;
    },
    get disabledIndices() {
      return props.disabledIndices;
    },
    get openOnArrowKeyDown() {
      return props.openOnArrowKeyDown;
    },
    get focusItemOnOpen() {
      return props.focusItemOnOpen;
    },
    get focusItemOnHover() {
      return props.focusItemOnHover;
    },
    id: 'list',
    listRef,
    get activeIndex() {
      return activeIndex();
    },
    onNavigate(index) {
      setActiveIndex(index);
      props.onNavigate?.(index, undefined);
    },
  });

  function isDisabled(index: number) {
    return (
      (props.disableFirstItem && index === 0) ||
      (typeof props.disabledIndices === 'function'
        ? props.disabledIndices(index)
        : props.disabledIndices?.includes(index))
    );
  }

  return (
    <>
      <button
        {...mergeProps<JSX.HTMLAttributes<HTMLButtonElement>>(navigation.reference, {
          onClick: () => setOpen(!open()),
        })}
        ref={(node) => setReference(node)}
      />
      <Show when={open()}>
        <Floating role="menu" {...navigation.floating} setFloating={setFloating}>
          <ul>
            <For each={ITEMS}>
              {(string, index) => (
                <li
                  data-testid={`item-${index()}`}
                  id={`list-${index()}`}
                  aria-selected={activeIndex() === index() ? 'true' : 'false'}
                  style={
                    index() === 0
                      ? props.hideFirstItem
                        ? { display: 'none' }
                        : props.firstItemStyle
                      : undefined
                  }
                  tabindex={-1}
                  aria-disabled={isDisabled(index()) ? 'true' : undefined}
                  {...navigation.item}
                  ref={(node) => {
                    listRef.current[index()] = node;
                  }}
                >
                  {string}
                </li>
              )}
            </For>
          </ul>
        </Floating>
      </Show>
    </>
  );
}

async function expectFocus(testId: string) {
  await waitFor(() => {
    expect(screen.getByTestId(testId)).toHaveFocus();
  });
}

describe('useListNavigation', () => {
  it('does not add role-dependent aria-orientation', async () => {
    render(() => <App orientation="horizontal" />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowRight' });
    await expectFocus('item-0');

    expect(screen.getByRole('menu')).not.toHaveAttribute('aria-orientation');
  });

  it('opens on ArrowDown and focuses first item', async () => {
    render(() => <App />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectFocus('item-0');
  });

  it('opens on ArrowUp and focuses last item', async () => {
    render(() => <App />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowUp' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectFocus('item-2');
  });

  it('navigates down on ArrowDown', async () => {
    render(() => <App />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectFocus('item-0');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    await expectFocus('item-1');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    await expectFocus('item-2');

    // Reached the end of the list.
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    await expectFocus('item-2');
  });

  it('navigates up on ArrowUp', async () => {
    render(() => <App />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowUp' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectFocus('item-2');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    await expectFocus('item-1');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    await expectFocus('item-0');

    // Reached the end of the list.
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    await expectFocus('item-0');
  });

  it('skips disabled item on initial navigation', async () => {
    render(() => <App disableFirstItem loopFocus disabledIndices={[]} />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectFocus('item-1');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    await expectFocus('item-2');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    await expectFocus('item-1');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    await expectFocus('item-0');
  });

  it('skips items hidden with CSS in navigation', async () => {
    render(() => <App hideFirstItem loopFocus disabledIndices={[]} />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectFocus('item-1');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    await expectFocus('item-2');
  });

  it('skips visibility:hidden items in navigation', async () => {
    render(() => <App firstItemStyle={{ visibility: 'hidden' }} loopFocus disabledIndices={[]} />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectFocus('item-1');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    await expectFocus('item-2');
  });

  it('resets the active index upon close', async () => {
    const spy = vi.fn();
    render(() => <App onNavigate={spy} />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    await expectFocus('item-0');
    expect(spy).toHaveBeenLastCalledWith(0, undefined);

    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(spy).toHaveBeenLastCalledWith(null, undefined);
  });

  describe('prop: loopFocus', () => {
    it('ArrowDown looping', async () => {
      render(() => <App loopFocus />);

      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      await expectFocus('item-0');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
      await expectFocus('item-1');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
      await expectFocus('item-2');

      // Reached the end of the list and loops.
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
      await expectFocus('item-0');
    });

    it('ArrowUp looping', async () => {
      render(() => <App loopFocus />);

      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowUp' });
      await expectFocus('item-2');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
      await expectFocus('item-1');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
      await expectFocus('item-0');

      // Reached the end of the list and loops.
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
      await expectFocus('item-2');
    });
  });

  describe('prop: orientation', () => {
    it('navigates down on ArrowRight', async () => {
      render(() => <App orientation="horizontal" />);

      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowRight' });
      await expectFocus('item-0');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowRight' });
      await expectFocus('item-1');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowRight' });
      await expectFocus('item-2');

      // Reached the end of the list.
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowRight' });
      await expectFocus('item-2');
    });

    it('navigates up on ArrowLeft', async () => {
      render(() => <App orientation="horizontal" />);

      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowLeft' });
      await expectFocus('item-2');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowLeft' });
      await expectFocus('item-1');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowLeft' });
      await expectFocus('item-0');

      // Reached the end of the list.
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowLeft' });
      await expectFocus('item-0');
    });
  });

  describe('prop: rtl', () => {
    it('navigates down on ArrowLeft', async () => {
      render(() => <App rtl orientation="horizontal" />);

      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowLeft' });
      await expectFocus('item-0');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowLeft' });
      await expectFocus('item-1');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowLeft' });
      await expectFocus('item-2');

      // Reached the end of the list.
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowLeft' });
      await expectFocus('item-2');
    });

    it('navigates up on ArrowRight', async () => {
      render(() => <App rtl orientation="horizontal" />);

      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowRight' });
      await expectFocus('item-2');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowRight' });
      await expectFocus('item-1');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowRight' });
      await expectFocus('item-0');

      // Reached the end of the list.
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowRight' });
      await expectFocus('item-0');
    });
  });

  // Solid-only: upstream covers Home/End through the fixture tests.
  it('moves to the first and last items on Home and End', async () => {
    render(() => <App />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    await expectFocus('item-0');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'End' });
    await expectFocus('item-2');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Home' });
    await expectFocus('item-0');
  });

  describe('prop: focusItemOnOpen', () => {
    it('focuses the first item on click when true', async () => {
      render(() => <App focusItemOnOpen />);
      fireEvent.click(screen.getByRole('button'));
      await expectFocus('item-0');
    });

    it('does not focus the first item on click when false', async () => {
      render(() => <App focusItemOnOpen={false} />);
      fireEvent.click(screen.getByRole('button'));
      await waitFor(() => {
        expect(screen.getByTestId('item-0')).not.toHaveFocus();
      });
    });
  });

  describe('prop: selectedIndex', () => {
    // Solid: upstream asserts that `scrollIntoView` is called. The port scrolls only the popup's
    // own scroll containers instead, so the page doesn't jump while the popup isn't positioned yet
    // (see `scrollIntoViewWithinPopup`).
    it('scrolls the selected item into view within the popup on open, not the page', async ({
      onTestFinished,
    }) => {
      const scrollIntoView = vi.fn();
      const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');

      onTestFinished(() => {
        HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
        focus.mockRestore();
      });

      render(() => <App selectedIndex={2} />);
      fireEvent.click(screen.getByRole('button'));

      const menu = screen.getByRole('menu');
      const item = screen.getByTestId('item-2');
      Object.defineProperty(menu, 'scrollHeight', { configurable: true, value: 300 });
      Object.defineProperty(menu, 'clientHeight', { configurable: true, value: 100 });
      menu.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 100, height: 100 });
      item.getBoundingClientRect = () =>
        DOMRect.fromRect({ x: 0, y: 200, width: 100, height: 20 });

      await expectFocus('item-2');
      await waitFor(() => {
        expect(menu.scrollTop).toBe(120);
      });

      expect(scrollIntoView).not.toHaveBeenCalled();
      const itemFocusOptions = focus.mock.contexts
        .map((context, index) => [context, focus.mock.calls[index][0]] as const)
        .filter(([context]) => context === item)
        .map(([, options]) => options);
      expect(itemFocusOptions.length).toBeGreaterThan(0);
      itemFocusOptions.forEach((options) => {
        expect(options).toEqual({ preventScroll: true });
      });
    });
  });

  describe('allowEscape + virtual', () => {
    it('when true', () => {
      render(() => <App allowEscape virtual loopFocus />);
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.getByTestId('item-0').getAttribute('aria-selected')).toBe('true');
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowUp' });
      expect(screen.getByTestId('item-0').getAttribute('aria-selected')).toBe('false');
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.getByTestId('item-0').getAttribute('aria-selected')).toBe('true');
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.getByTestId('item-1').getAttribute('aria-selected')).toBe('true');
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.getByTestId('item-2').getAttribute('aria-selected')).toBe('true');
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.getByTestId('item-2').getAttribute('aria-selected')).toBe('false');
    });

    it('when false', () => {
      render(() => <App allowEscape={false} virtual loopFocus />);
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.getByTestId('item-0').getAttribute('aria-selected')).toBe('true');
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.getByTestId('item-1').getAttribute('aria-selected')).toBe('true');
    });

    it('true - onNavigate is called with `null` when escaped', () => {
      const spy = vi.fn();
      render(() => <App allowEscape virtual loopFocus onNavigate={spy} />);
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowUp' });
      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy.mock.calls.some((args) => args[0] === null)).toBe(true);
    });

    // Solid-only: `aria-activedescendant` follows the active index on the live reference props.
    it('sets aria-activedescendant on the reference', () => {
      render(() => <App virtual />);
      const button = screen.getByRole('button');
      expect(button).not.toHaveAttribute('aria-activedescendant');

      fireEvent.keyDown(button, { key: 'ArrowDown' });
      expect(button).toHaveAttribute('aria-activedescendant', 'list-0');

      fireEvent.keyDown(button, { key: 'ArrowDown' });
      expect(button).toHaveAttribute('aria-activedescendant', 'list-1');
    });
  });

  describe('reference focus', () => {
    it('clears ordinary item focus when the open reference receives focus', async () => {
      render(() => <App />);
      const reference = screen.getByRole('button');

      fireEvent.keyDown(reference, { key: 'ArrowDown' });
      await expectFocus('item-0');

      reference.focus();
      flush();

      expect(screen.getByTestId('item-0')).toHaveAttribute('aria-selected', 'false');
    });
  });

  describe('prop: openOnArrowKeyDown', () => {
    it('opens on ArrowDown when true', () => {
      render(() => <App openOnArrowKeyDown />);
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('opens on ArrowUp when true', () => {
      render(() => <App openOnArrowKeyDown />);
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowUp' });
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('does not open on ArrowDown when false', () => {
      render(() => <App openOnArrowKeyDown={false} />);
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    it('does not open on ArrowUp when false', () => {
      render(() => <App openOnArrowKeyDown={false} />);
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowUp' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
  });

  describe('prop: disabledIndices', () => {
    it('indices are skipped in focus order', async () => {
      render(() => <App disabledIndices={[0]} />);
      fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
      await expectFocus('item-1');
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
      await expectFocus('item-1');
    });
  });

  describe('prop: focusItemOnHover', () => {
    it('true - focuses item on hover and syncs the active index', () => {
      const spy = vi.fn();
      render(() => <App onNavigate={spy} />);
      fireEvent.click(screen.getByRole('button'));
      fireEvent.mouseMove(screen.getByTestId('item-1'), { movementX: 10, movementY: 10 });
      expect(screen.getByTestId('item-1')).toHaveFocus();
      fireEvent.pointerLeave(screen.getByTestId('item-1'));
      expect(screen.getByRole('menu')).toHaveFocus();
      expect(spy.mock.calls.some((args) => args[0] === 1)).toBe(true);
    });

    it('true - syncs an item on hover when activeIndex is null but selectedIndex matches', () => {
      const spy = vi.fn();
      render(() => (
        <App focusItemOnOpen={false} selectedIndex={1} onNavigate={(index) => spy(index)} />
      ));

      fireEvent.click(screen.getByRole('button'));
      fireEvent.mouseMove(screen.getByTestId('item-1'), { movementX: 10, movementY: 10 });

      expect(screen.getByTestId('item-1')).toHaveFocus();
      expect(spy).toHaveBeenCalledWith(1);
    });

    it('false - does not focus item on hover and does not sync the active index', () => {
      const spy = vi.fn();
      render(() => <App onNavigate={spy} focusItemOnOpen={false} focusItemOnHover={false} />);
      fireEvent.click(screen.getByRole('button'));
      fireEvent.mouseMove(screen.getByTestId('item-1'), { movementX: 10, movementY: 10 });
      expect(screen.getByTestId('item-1')).not.toHaveFocus();
      expect(spy).toHaveBeenCalledTimes(0);
    });
  });

  // Solid-only: replaces the fixture-based nested menu tests.
  describe('prop: nested', () => {
    function NestedList(props: { rtl?: boolean }) {
      const [open, setOpen] = createSignal(false);
      const listRef: { current: Array<HTMLElement | null> } = { current: [] };
      const [activeIndex, setActiveIndex] = createSignal<null | number>(null);
      const { store, setReference, setFloating } = useTestFloating({
        open,
        onOpenChange: setOpen,
      });
      const navigation = useListNavigation(store, {
        listRef,
        get activeIndex() {
          return activeIndex();
        },
        onNavigate: setActiveIndex,
        nested: true,
        parentOrientation: 'vertical',
        get rtl() {
          return props.rtl;
        },
      });

      return (
        <>
          <button type="button" {...navigation.reference} ref={(node) => setReference(node)}>
            submenu
          </button>
          <Show when={open()}>
            <Floating role="menu" {...navigation.floating} setFloating={setFloating}>
              <For each={ITEMS}>
                {(string, index) => (
                  <div
                    data-testid={`item-${index()}`}
                    tabindex={-1}
                    {...navigation.item}
                    ref={(node) => {
                      listRef.current[index()] = node;
                    }}
                  >
                    {string}
                  </div>
                )}
              </For>
            </Floating>
          </Show>
        </>
      );
    }

    it('opens on the cross-orientation key, focuses the first item and returns on close', async () => {
      render(() => <NestedList />);
      const trigger = screen.getByRole('button');

      fireEvent.keyDown(trigger, { key: 'ArrowDown' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();

      fireEvent.keyDown(trigger, { key: 'ArrowRight' });
      expect(screen.getByRole('menu')).toBeInTheDocument();
      await expectFocus('item-0');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
      await expectFocus('item-1');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowLeft' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });

    it('swaps the open and close keys in RTL', async () => {
      render(() => <NestedList rtl />);
      const trigger = screen.getByRole('button');

      fireEvent.keyDown(trigger, { key: 'ArrowRight' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();

      fireEvent.keyDown(trigger, { key: 'ArrowLeft' });
      await expectFocus('item-0');

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowRight' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });
  });

  // Solid-only: upstream covers Shift+Tab through the component tests.
  it('closes on Shift+Tab and returns focus to the reference', async () => {
    render(() => <App />);
    const button = screen.getByRole('button');

    fireEvent.keyDown(button, { key: 'ArrowDown' });
    await expectFocus('item-0');

    fireEvent.keyDown(screen.getByTestId('item-0'), { key: 'Tab', shiftKey: true });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('Home or End key press is ignored for typeable combobox reference', async () => {
    function ComboboxApp() {
      const [open, setOpen] = createSignal(false);
      const listRef: { current: Array<HTMLElement | null> } = { current: [] };
      const [activeIndex, setActiveIndex] = createSignal<null | number>(null);
      const { store, setReference, setFloating } = useTestFloating({
        open,
        onOpenChange: setOpen,
      });
      const navigation = useListNavigation(store, {
        listRef,
        get activeIndex() {
          return activeIndex();
        },
        onNavigate: setActiveIndex,
      });

      return (
        <>
          <input role="combobox" {...navigation.reference} ref={(node) => setReference(node)} />
          <Show when={open()}>
            <Floating role="menu" {...navigation.floating} setFloating={setFloating}>
              <ul>
                <For each={ITEMS}>
                  {(string, index) => (
                    <li
                      data-testid={`item-${index()}`}
                      tabindex={-1}
                      {...navigation.item}
                      ref={(node) => {
                        listRef.current[index()] = node;
                      }}
                    >
                      {string}
                    </li>
                  )}
                </For>
              </ul>
            </Floating>
          </Show>
        </>
      );
    }

    render(() => <ComboboxApp />);

    screen.getByRole('combobox').focus();

    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    await expectFocus('item-0');

    fireEvent.keyDown(document.activeElement!, { key: 'End' });

    expect(screen.getByTestId('item-0')).toHaveFocus();

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });

    await expectFocus('item-1');
  });
});
