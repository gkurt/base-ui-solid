// Port of packages/react/src/utils/popups/interactions/useListNavigation.webkit.test.tsx
// Solid: `React.useState` becomes a signal; the item props are the hook's `item` bag spread
// directly (the reduced `useTestInteractions` here has no `getItemProps`); the floating element
// clears itself from the store in `onCleanup` (Solid never calls a ref with `null`).
import { vi, it, describe, expect } from 'vitest';
import { createSignal, For, onCleanup, Show } from 'solid-js';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { useTestInteractions } from '../../../../test/useTestInteractions';
import { useClick } from './useClick';
import { useListNavigation } from './useListNavigation';
import { useTestFloating } from '../../../../test/floating-ui-tests/useFloating';

vi.mock('../../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../../base-utils/platform')>(
    '../../../base-utils/platform',
  );

  return {
    ...actual,
    platform: {
      ...actual.platform,
      engine: { ...actual.platform.engine, webkit: true },
    },
  };
});

function App() {
  const [open, setOpen] = createSignal(false);
  const listRef: { current: Array<HTMLElement | null> } = { current: [] };
  const [activeIndex, setActiveIndex] = createSignal<null | number>(null);
  const { refs, store } = useTestFloating({
    open,
    onOpenChange: setOpen,
  });
  const listNavigation = useListNavigation(store, {
    listRef,
    get activeIndex() {
      return activeIndex();
    },
    onNavigate: setActiveIndex,
  });
  const { getReferenceProps, getFloatingProps } = useTestInteractions([
    useClick(store),
    listNavigation,
  ]);

  function Floating() {
    onCleanup(() => refs.setFloating(null));
    return (
      <div role="menu" {...getFloatingProps({ ref: refs.setFloating })}>
        <ul>
          <For each={['one', 'two', 'three']}>
            {(string, index) => (
              // eslint-disable-next-line jsx-a11y/role-supports-aria-props
              <li
                data-testid={`item-${index()}`}
                aria-selected={activeIndex() === index() ? 'true' : 'false'}
                tabindex={-1}
                {...listNavigation.item}
                ref={(node) => {
                  listRef.current[index()] = node;
                }}
              >
                {string}
              </li>
            )}
          </For>
        </ul>
      </div>
    );
  }

  return (
    <>
      <button {...getReferenceProps({ ref: refs.setReference })} />
      <Show when={open()}>
        <Floating />
      </Show>
    </>
  );
}

describe('useListNavigation (WebKit)', () => {
  it('ignores stationary mousemove events fired when the list scrolls beneath the pointer', async () => {
    render(() => <App />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    await waitFor(() => {
      expect(screen.getByTestId('item-0')).toHaveFocus();
    });

    // WebKit fires a `mousemove` event with zero movement deltas on the item
    // that moves under the stationary pointer during a keyboard-driven scroll.
    fireEvent.mouseMove(screen.getByTestId('item-1'));
    expect(screen.getByTestId('item-0')).toHaveFocus();
    expect(screen.getByTestId('item-1')).toHaveAttribute('aria-selected', 'false');

    // An actual pointer movement still moves the highlight.
    fireEvent.mouseMove(screen.getByTestId('item-1'), { movementX: 10, movementY: 10 });
    await waitFor(() => {
      expect(screen.getByTestId('item-1')).toHaveFocus();
    });
    expect(screen.getByTestId('item-1')).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps keyboard modality when a stationary pointermove fires on the floating element', async () => {
    render(() => <App />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    await waitFor(() => {
      expect(screen.getByTestId('item-0')).toHaveFocus();
    });

    // The stationary sequence bubbles a `pointermove` through the floating
    // element before the item receives the `mousemove`.
    fireEvent.pointerMove(screen.getByRole('menu'), { pointerType: 'mouse' });
    fireEvent.mouseMove(screen.getByTestId('item-1'));
    expect(screen.getByTestId('item-0')).toHaveFocus();

    // Scrolling can also move the active item out from under the pointer. This
    // must not reset the keyboard highlight as though the pointer had left it.
    fireEvent.pointerLeave(screen.getByTestId('item-0'), {
      pointerType: 'mouse',
      relatedTarget: screen.getByRole('menu'),
    });
    expect(screen.getByTestId('item-0')).toHaveAttribute('aria-selected', 'true');
  });
});
