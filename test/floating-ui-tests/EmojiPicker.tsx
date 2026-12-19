// Port of packages/react/test/floating-ui-tests/EmojiPicker.tsx
// Solid: state is signals, options and props are getters; `{cond && ...}` is `<Show>`, `map` is
// `<For>`. `@floating-ui/react-dom`'s `arrow` takes a ref; `@floating-ui/dom`'s takes the element
// (the fixture never attaches `arrowRef`, so both are no-ops). React's `onChange` on the input is
// the native `input` event. `clsx` joins the classes.
import { createEffect, For, omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { arrow, autoUpdate, flip, offset } from '@floating-ui/dom';
import type { Placement } from '@floating-ui/dom';
import { signal } from '../../src/base-utils/signal';
import { useId } from '../../src/base-utils/useId';
import { useTestInteractions } from '../useTestInteractions';
import { FloatingFocusManager } from '../../src/utils/popups/focus/FloatingFocusManager';
import { FloatingPortal } from '../../src/utils/popups/portal/FloatingPortal';
import { useClick } from '../../src/utils/popups/interactions/useClick';
import { useDismiss } from '../../src/utils/popups/interactions/useDismiss';
import { useListNavigation } from '../../src/utils/popups/interactions/useListNavigation';
import { useFloating } from './useFloating';
import { Button } from './Button';
import styles from './EmojiPicker.module.css';
import { gridNavigationWithColumns } from './gridNavigationWithColumns';

const grid = gridNavigationWithColumns(3);

const emojis = [
  {
    name: 'apple',
    emoji: '🍎',
  },
  {
    name: 'orange',
    emoji: '🍊',
  },
  {
    name: 'watermelon',
    emoji: '🍉',
  },
  {
    name: 'strawberry',
    emoji: '🍓',
  },
  {
    name: 'pear',
    emoji: '🍐',
  },
  {
    name: 'banana',
    emoji: '🍌',
  },
  {
    name: 'pineapple',
    emoji: '🍍',
  },
  {
    name: 'cherry',
    emoji: '🍒',
  },
  {
    name: 'peach',
    emoji: '🍑',
  },
];

function c(...classes: Array<string | Record<string, boolean | undefined>>) {
  return classes
    .flatMap((value) =>
      typeof value === 'string'
        ? [value]
        : Object.entries(value)
            .filter(([, enabled]) => enabled)
            .map(([name]) => name),
    )
    .join(' ');
}

type OptionProps = JSX.HTMLAttributes<HTMLButtonElement> & {
  name: string;
  active: boolean;
  selected: boolean;
  children: JSX.Element;
};

/** @internal */
function Option(props: OptionProps) {
  const other = omit(props, 'name', 'active', 'selected', 'children');
  const id = useId();
  return (
    <button
      {...other}
      id={id()}
      role="option"
      class={c(styles.Option, {
        [styles.OptionSelected]: props.selected && !props.active,
        [styles.OptionActive]: props.active,
        [styles.OptionDisabled]: props.name === 'orange',
      })}
      aria-selected={props.selected ? 'true' : 'false'}
      disabled={props.name === 'orange'}
      aria-label={props.name}
      tabindex={-1}
      data-active={props.active ? '' : undefined}
      type="button"
    >
      {props.children}
    </button>
  );
}

/** @internal */
export function Main() {
  const [open, setOpen] = signal(false);
  const [search, setSearch] = signal('');
  const [selectedEmoji, setSelectedEmoji] = signal<string | null>(null);
  const [activeIndex, setActiveIndex] = signal<number | null>(null);
  const [placement, setPlacement] = signal<Placement | null>(null);

  const arrowRef = { current: null as Element | null };

  const listRef = { current: [] as Array<HTMLElement | null> };

  const noResultsId = useId();

  const floating = useFloating({
    get placement() {
      return placement() ?? 'bottom-start';
    },
    get open() {
      return open();
    },
    onOpenChange: setOpen,
    // We don't want flipping to occur while searching, as the floating element
    // will resize and cause disorientation.
    get middleware() {
      return [
        offset(8),
        ...(placement() ? [] : [flip()]),
        arrow({
          element: arrowRef.current!,
          padding: 20,
        }),
      ];
    },
    whileElementsMounted: autoUpdate,
  });
  const { refs, context } = floating;

  // Handles opening the floating element via the Choose Emoji button.
  const menuRoleProps = {
    reference: {
      'aria-haspopup': 'menu' as const,
      get 'aria-expanded'() {
        return open() ? 'true' : 'false';
      },
      get 'aria-controls'() {
        return open() ? context.defaultPopupId : undefined;
      },
    },
    floating: {
      get id() {
        return context.defaultPopupId;
      },
      role: 'menu' as const,
    },
  };

  const { getReferenceProps, getFloatingProps } = useTestInteractions([
    useClick(context.rootStore),
    useDismiss(context.rootStore),
    menuRoleProps,
  ]);

  // Handles the list navigation where the reference is the inner input, not
  // the button that opens the floating element.
  const {
    getReferenceProps: getInputProps,
    getFloatingProps: getListFloatingProps,
    getItemProps,
  } = useTestInteractions([
    useListNavigation(context.rootStore, {
      listRef,
      get onNavigate() {
        return open() ? setActiveIndex : undefined;
      },
      get activeIndex() {
        return activeIndex();
      },
      orientation: 'horizontal',
      loopFocus: true,
      focusItemOnOpen: false,
      virtual: true,
      allowEscape: true,
      grid,
    }),
  ]);

  createEffect(
    () => [open(), floating.placement] as const,
    ([isOpen, resultantPlacement]) => {
      if (isOpen) {
        setPlacement(resultantPlacement);
      } else {
        setSearch('');
        setActiveIndex(null);
        setPlacement(null);
      }
    },
  );

  const filteredEmojis = () =>
    emojis.filter(({ name }) => name.toLocaleLowerCase().includes(search().toLocaleLowerCase()));

  const handleEmojiClick = () => {
    const index = activeIndex();
    if (index !== null) {
      // eslint-disable-next-line
      setSelectedEmoji(filteredEmojis()[index].emoji);
      setOpen(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      handleEmojiClick();
    }
  };

  const handleInputChange = (event: InputEvent & { currentTarget: HTMLInputElement }) => {
    setActiveIndex(null);
    setSearch(event.currentTarget.value);
  };

  return (
    <>
      <h1 class={styles.Heading}>Emoji Picker</h1>
      <div class={styles.Container}>
        <div class="text-center">
          <Button
            ref={refs.setReference}
            class={styles.Trigger}
            aria-label="Choose emoji"
            aria-describedby="emoji-label"
            data-open={open() ? '' : undefined}
            {...getReferenceProps()}
          >
            ☻
          </Button>
          <br />
          <Show when={selectedEmoji()}>
            <span id="emoji-label">
              <span
                style={{ 'font-size': '30px' }}
                aria-label={emojis.find(({ emoji }) => emoji === selectedEmoji())?.name}
              >
                {selectedEmoji()}
              </span>{' '}
              selected
            </span>
          </Show>
          <FloatingPortal>
            <Show when={open()}>
              <FloatingFocusManager store={context.rootStore} modal={false}>
                <div
                  ref={refs.setFloating}
                  class={styles.Floating}
                  style={floating.floatingStyles}
                  {...getFloatingProps(getListFloatingProps())}
                >
                  <span class={styles.Label}>Emoji Picker</span>
                  <input
                    class={styles.Input}
                    placeholder="Search emoji"
                    value={search()}
                    aria-controls={filteredEmojis().length === 0 ? noResultsId() : undefined}
                    {...getInputProps({
                      onInput: handleInputChange,
                      onKeyDown: handleKeyDown,
                    })}
                  />
                  <Show when={filteredEmojis().length === 0}>
                    <p id={noResultsId()} role="region" aria-atomic="true" aria-live="assertive">
                      No results.
                    </p>
                  </Show>
                  <Show when={filteredEmojis().length > 0}>
                    <div class={styles.Listbox} role="listbox">
                      <For each={filteredEmojis()}>
                        {({ name, emoji }, index) => (
                          <Option
                            name={name}
                            ref={(node: HTMLButtonElement) => {
                              listRef.current[index()] = node;
                            }}
                            selected={selectedEmoji() === emoji}
                            active={activeIndex() === index()}
                            {...getItemProps({
                              onClick: handleEmojiClick,
                            })}
                          >
                            {emoji}
                          </Option>
                        )}
                      </For>
                    </div>
                  </Show>
                  <span
                    data-testid="emoji-picker-active-index"
                    data-active-index={activeIndex() ?? ''}
                    style={{ display: 'none' }}
                  />
                </div>
              </FloatingFocusManager>
            </Show>
          </FloatingPortal>
        </div>
      </div>
    </>
  );
}
