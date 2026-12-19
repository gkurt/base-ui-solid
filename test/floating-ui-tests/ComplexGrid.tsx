// Port of packages/react/test/floating-ui-tests/ComplexGrid.tsx
// Solid: props and state are read lazily (getters, signals); `{open && ...}` is `<Show>`.
import { For, Show } from 'solid-js';
import { signal } from '../../src/base-utils/signal';
import { useTestInteractions } from '../useTestInteractions';
import { FloatingFocusManager } from '../../src/utils/popups/focus/FloatingFocusManager';
import { useClick } from '../../src/utils/popups/interactions/useClick';
import { useDismiss } from '../../src/utils/popups/interactions/useDismiss';
import { useListNavigation } from '../../src/utils/popups/interactions/useListNavigation';
import { useFloating } from './useFloating';
import styles from './ComplexGrid.module.css';
import { gridNavigationWithColumns } from './gridNavigationWithColumns';

const grid = gridNavigationWithColumns(7);

interface Props {
  orientation?: 'horizontal' | 'both';
  loopFocus?: boolean;
  rtl?: boolean;
}

/*
 * Grid diagram for reference:
 * Disabled indices marked with ()
 */

/** @internal */
export function Main(props: Props) {
  const [open, setOpen] = signal(false);
  const [activeIndex, setActiveIndex] = signal<number | null>(null);

  const listRef = { current: [] as Array<HTMLElement | null> };

  const floating = useFloating({
    get open() {
      return open();
    },
    onOpenChange: setOpen,
    placement: 'bottom-start',
  });
  const { refs, context } = floating;

  const disabledIndices = [0, 1, 2, 3, 4, 5, 6, 9, 14, 23, 35];

  const { getReferenceProps, getFloatingProps, getItemProps } = useTestInteractions([
    useClick(context.rootStore),
    useListNavigation(context.rootStore, {
      listRef,
      get activeIndex() {
        return activeIndex();
      },
      onNavigate: setActiveIndex,
      get orientation() {
        return props.orientation ?? 'horizontal';
      },
      get loopFocus() {
        return props.loopFocus ?? false;
      },
      get rtl() {
        return props.rtl ?? false;
      },
      openOnArrowKeyDown: false,
      disabledIndices,
      grid,
    }),
    useDismiss(context.rootStore),
  ]);

  return (
    <>
      <h1>Complex Grid</h1>
      <div class={styles.Container}>
        <button ref={refs.setReference} type="button" {...getReferenceProps()}>
          Reference
        </button>
        <Show when={open()}>
          <FloatingFocusManager store={context.rootStore}>
            <div
              ref={refs.setFloating}
              data-testid="floating"
              class={styles.Grid}
              style={{
                ...floating.floatingStyles,
                display: 'grid',
                'grid-template-columns': '100px 100px 100px 100px 100px 100px 100px',
                'z-index': 999,
              }}
              {...getFloatingProps()}
            >
              <For each={[...Array(37).keys()]}>
                {(index) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={activeIndex() === index ? 'true' : 'false'}
                    tabindex={activeIndex() === index ? 0 : -1}
                    disabled={disabledIndices.includes(index)}
                    ref={(node) => {
                      listRef.current[index] = node;
                    }}
                    class={styles.Item}
                    {...getItemProps()}
                  >
                    Item {index}
                  </button>
                )}
              </For>
            </div>
          </FloatingFocusManager>
        </Show>
      </div>
    </>
  );
}
