// Port of packages/react/src/listbox/list/ListboxList.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props.
// - `onFocus`/`onBlur` rely on React's bubbling focus events, so they become `onFocusIn`/
//   `onFocusOut`.
// - `onKeyDownCapture` has no Solid counterpart: a native capture listener is attached to the
//   element from its ref (React-tree portal propagation is lost).
// - `useForcedRerendering` + the layout effect that runs after every render (`flushItemChanges`)
//   become a version signal tracked by an effect.
// - The element renders inside `CompositeList`, so the items resolve its context.
import { createEffect, merge, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { platform } from '../../base-utils/platform';
import { signal } from '../../base-utils/signal';
import { activeElement, contains } from '../../base-utils/shadowDom';
import type { BaseUIComponentProps, BaseUIEvent, HTMLProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { makeEventPreventable } from '../../merge-props';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { TYPEAHEAD_RESET_MS } from '../../internals/constants';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import { useTypeahead } from '../../utils/popups/interactions/useTypeahead';
import { useListboxRootContext } from '../root/ListboxRootContext';
import { isEventFromCurrentTarget } from '../../utils/popups/element';
import { resolveListKeyCommand } from '../utils/listKeyCommand';
import type { RenderedItem } from '../utils/renderedItems';

const KEYS_THAT_KEEP_TYPING = new Set(['Shift', 'CapsLock', 'AltGraph', 'Dead']);

/**
 * A container for the listbox items.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxList(componentProps: ListboxList.Props): JSX.Element {
  const elementProps = omit(componentProps, 'class', 'render', 'style');

  const store = useListboxRootContext();

  const id = store.useState('id');
  const labelId = store.useState('labelId');
  const orientation = store.useState('orientation');
  const disabled = store.useState('disabled');
  const multiple = store.useState('multiple');
  const direction = useDirection();
  const { elementsRef } = store.context;
  const matchedItemRef: { current: HTMLElement | null } = { current: null };

  // Typeahead, like Select and Menu: keys typed in quick succession build one search, which resets
  // after a pause, and typing the same letter again cycles through the items that start with it.
  const {
    onKeyDown: handleTypeahead,
    isTyping,
    endSession,
  } = useTypeahead({
    getLabel: (index) => store.getLabelAt(index),
    getCount: () => store.getCount(),
    elementsRef,
    getActiveIndex: () => store.state.activeIndex,
    resetMs: TYPEAHEAD_RESET_MS,
    onMatch(index, event) {
      event.preventDefault();
      matchedItemRef.current = elementsRef.current[index];
      const details = store.navigateToItem(index, event);
      matchedItemRef.current = null;
      if (!details?.isPropagationAllowed) {
        event.stopPropagation();
      }
    },
  });

  createEffect(disabled, (isDisabled) => {
    if (isDisabled) {
      endSession();
    }
  });

  const setListElement = store.useStateSetter('listElement');
  // Solid: React calls the ref with `null` on unmount, clearing `listElement`; Solid never calls
  // refs again, so it is cleared here (as `SelectList` does).
  let listElement: HTMLElement | null = null;
  onCleanup(() => {
    if (listElement && store.state.listElement === listElement) {
      setListElement(null);
    }
    listElement = null;
  });

  const state: ListboxListState = {
    get disabled() {
      return disabled();
    },
    get orientation() {
      return orientation();
    },
  };

  function isTypeaheadKey(event: KeyboardEvent) {
    return (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      (event.key !== ' ' || (!event.shiftKey && isTyping()))
    );
  }

  // Solid: `onKeyDownCapture` -> a native capture listener (see the header).
  function onKeyDownCapture(event: KeyboardEvent) {
    // Suppress the item's Space activation before useButton runs. The search itself
    // stays in the bubble phase so item and list handlers can prevent it.
    if (
      !untrack(disabled) &&
      event.key === ' ' &&
      isTypeaheadKey(event) &&
      isEventFromCurrentTarget(event)
    ) {
      event.preventDefault();
    }
  }
  let capturedElement: HTMLElement | null = null;
  const keyDownCaptureRef = (element: HTMLElement | null) => {
    capturedElement?.removeEventListener('keydown', onKeyDownCapture, true);
    capturedElement = element;
    element?.addEventListener('keydown', onKeyDownCapture, true);
  };
  onCleanup(() => keyDownCaptureRef(null));

  const defaultProps: HTMLProps = {
    get id() {
      const rootId = id();
      return rootId ? `${rootId}-list` : undefined;
    },
    role: 'listbox',
    get 'aria-labelledby'() {
      return labelId();
    },
    get 'aria-multiselectable'() {
      return multiple() ? 'true' : undefined;
    },
    get 'aria-disabled'() {
      return disabled() ? 'true' : undefined;
    },
    get 'aria-orientation'() {
      return orientation();
    },
    // Keep this explicit even when disabled. Browsers can make a scrollable list a tab stop.
    tabindex: -1,
    onFocusIn(event: FocusEvent) {
      if (event.target === event.currentTarget) {
        store.focusList();
      }
      // Focus that moves to another item ends the search, even when it comes back to the match.
      if (event.target !== matchedItemRef.current && isEventFromCurrentTarget(event)) {
        endSession();
      }
    },
    onFocusOut(event: FocusEvent) {
      const currentTarget = event.currentTarget as HTMLElement;
      if (
        !isEventFromCurrentTarget(event) ||
        contains(currentTarget, event.relatedTarget as Element | null)
      ) {
        return;
      }
      store.context.pointerPressed = false;
      endSession();
      store.leaveList(
        {
          // Focus left the list itself, which no item took it from.
          unhighlight: event.target === currentTarget,
          // When the window loses focus, the document keeps its focused element, which gets focus
          // back with the window, so the tab stop stays where it is.
          resetTabStop: !contains(currentTarget, activeElement(currentTarget)),
        },
        event,
      );
    },
    onClick(event: MouseEvent) {
      // A click in the list ends the search, so the next key starts a new one and Space presses
      // the focused item.
      if (isEventFromCurrentTarget(event)) {
        endSession();
      }
    },
    onPointerDown(event: PointerEvent) {
      if (isEventFromCurrentTarget(event)) {
        store.context.pointerPressed = true;
      }
    },
    onPointerUp(event: PointerEvent) {
      if (isEventFromCurrentTarget(event)) {
        store.context.pointerPressed = false;
      }
    },
    onPointerCancel(event: PointerEvent) {
      if (isEventFromCurrentTarget(event)) {
        store.context.pointerPressed = false;
      }
    },
  };

  const finishPreventedKeyDown = () => {
    store.context.pointerPressed = false;
    endSession();
  };
  store.useContextCallback('finishPreventedKeyDown', () => finishPreventedKeyDown);

  function handleKeyDown(event: KeyboardEvent) {
    untrack(() => {
      if (disabled() || !isEventFromCurrentTarget(event)) {
        return;
      }

      store.context.pointerPressed = false;

      // A handler passed to an item or the list can call `preventBaseUIHandler()` to use a key
      // for something else. An item's own button does the same for Enter and Space.
      const prevented = (event as BaseUIEvent<KeyboardEvent>).baseUIHandlerPrevented === true;

      if (!prevented && isTypeaheadKey(event)) {
        handleTypeahead(event);
      } else if (prevented || !KEYS_THAT_KEEP_TYPING.has(event.key)) {
        endSession();
      }

      const command = resolveListKeyCommand(event, {
        orientation: orientation(),
        rtl: direction() === 'rtl',
        currentIndex: store.state.activeIndex,
        count: store.getCount(),
        multiple: multiple(),
        activateOnFocus: store.state.activateOnFocus,
        mac: platform.os.mac,
      });
      if (command && !prevented) {
        event.preventDefault();
        store.runKeyCommand(command, event);
      }
    });
  }

  // Keeps the tab stop on an item that exists. Runs when the selection or the rendered items
  // change.
  const value = store.useState('value');
  // Solid: `useForcedRerendering` -> a version signal the item-sync effect tracks.
  const [itemSyncVersion, setItemSyncVersion] = signal(0);
  const requestItemSync = () => setItemSyncVersion((version) => version + 1);
  store.useContextCallback('requestItemSync', () => requestItemSync);
  const syncActiveItem = (map?: Map<Element, RenderedItem & { index: number }>) => {
    store.syncRenderedItems(map);
  };
  createEffect(value, () => {
    syncActiveItem();
  });

  // Solid: upstream flushes after every render; here after each requested item sync.
  createEffect(itemSyncVersion, () => {
    store.flushItemChanges();
  });

  // Solid: rendered inside `CompositeList`, so the items resolve its context.
  const renderElement = () =>
    useRenderElement<ListboxListState, HTMLElement, 'div'>('div', componentProps, {
      ref: [
        (node: HTMLElement) => {
          listElement = node;
        },
        setListElement,
        keyDownCaptureRef,
      ],
      state,
      props: [
        defaultProps,
        elementProps,
        (otherProps: HTMLProps) =>
          merge(otherProps, {
            onKeyDown(event: BaseUIEvent<KeyboardEvent>) {
              makeEventPreventable(event);
              (otherProps.onKeyDown as ((event: KeyboardEvent) => void) | undefined)?.(event);
              handleKeyDown(event);
            },
          }),
      ],
    });

  return (
    <CompositeList elementsRef={elementsRef} onMapChange={syncActiveItem}>
      {renderElement()}
    </CompositeList>
  );
}

export interface ListboxListState {
  /**
   * Whether the listbox is disabled.
   */
  disabled: boolean;
  /**
   * The orientation of the listbox.
   */
  orientation: 'vertical' | 'horizontal';
}

export interface ListboxListProps extends BaseUIComponentProps<'div', ListboxListState> {}

export namespace ListboxList {
  export type Props = ListboxListProps;
  export type State = ListboxListState;
}
