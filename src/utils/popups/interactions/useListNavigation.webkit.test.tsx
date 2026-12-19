// Port of packages/react/src/utils/popups/interactions/useListNavigation.webkit.test.tsx
// Solid: `React.useState` becomes a signal; `{open && ...}` is `<Show>`, `map` is `<For>`;
// `aria-selected` is written as the string React renders.
import { vi, it, describe, expect } from 'vitest';
import { For, Show } from 'solid-js';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { useTestInteractions } from '../../../../test/useTestInteractions';
import { useClick } from './useClick';
import { useListNavigation } from './useListNavigation';
import { useFloating } from '../../../../test/floating-ui-tests/useFloating';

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
  const [open, setOpen] = signal(false);
  const listRef = { current: [] as Array<HTMLLIElement | null> };
  const [activeIndex, setActiveIndex] = signal<null | number>(null);
  const { refs, context } = useFloating({
    get open() {
      return open();
    },
    onOpenChange: setOpen,
  });
  const { getReferenceProps, getFloatingProps, getItemProps } = useTestInteractions([
    useClick(context.rootStore),
    useListNavigation(context.rootStore, {
      listRef,
      get activeIndex() {
        return activeIndex();
      },
      onNavigate: setActiveIndex,
    }),
  ]);

  return (
    <>
      <button {...getReferenceProps({ ref: refs.setReference })} />
      <Show when={open()}>
        <div role="menu" {...getFloatingProps({ ref: refs.setFloating })}>
          <ul>
            <For each={['one', 'two', 'three']}>
              {(string, index) => (
                // eslint-disable-next-line jsx-a11y/role-supports-aria-props
                <li
                  data-testid={`item-${index()}`}
                  aria-selected={activeIndex() === index() ? 'true' : 'false'}
                  tabindex={-1}
                  {...getItemProps({
                    ref(node: HTMLLIElement) {
                      listRef.current[index()] = node;
                    },
                  })}
                >
                  {string}
                </li>
              )}
            </For>
          </ul>
        </div>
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
