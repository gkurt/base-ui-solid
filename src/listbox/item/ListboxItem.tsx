// Port of packages/react/src/listbox/item/ListboxItem.tsx
// Solid:
// - A plain function component (no `React.memo`); the component's `ref` stays in the element
//   props.
// - Store reads are accessors; selectors whose argument changes (`isActive`, `isHighlighted`,
//   `isSelected`) are read through `store.select`.
// - The layout effects become effects on the values upstream lists as deps. The unmount cleanup is
//   an `onCleanup` in the body (Solid never calls refs with `null`).
// - `onKeyDownCapture`/`onMouseDownCapture` have no Solid counterpart: native capture listeners are
//   attached to the element from its ref. React gives the capture phase its own synthetic event, so
//   `preventBaseUIHandler()` called while capturing doesn't reach the bubble-phase handlers; the
//   capture listener clears it again.
// - Handlers read reactive values when they fire. Events are native, so `event.nativeEvent` is
//   the event itself.
// - The element renders inside the item context, so `Listbox.ItemIndicator` resolves it.
import { createEffect, merge, omit, onCleanup, untrack } from 'solid-js';
import { useSelection } from '../../base-utils/store/useStore';
import type { JSX } from '@solidjs/web';
import { platform } from '../../base-utils/platform';
import { contains } from '../../base-utils/shadowDom';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NonNativeButtonProps,
} from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useButton } from '../../internals/use-button';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import { makeEventPreventable } from '../../merge-props';
import { isEventFromCurrentTarget } from '../../utils/popups/element';
import { isMacToggleKey } from '../utils/listKeyCommand';
import { useListboxRootContext } from '../root/ListboxRootContext';
import { ListboxItemContext } from './ListboxItemContext';

/**
 * An individual option in the listbox.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxItem(componentProps: ListboxItem.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'value',
    'label',
    'disabled',
    'nativeButton',
  );
  const itemValue = () => componentProps.value;
  const label = () => componentProps.label;

  const store = useListboxRootContext();

  // Registered along with the item's position, so that the list reads the value, label and
  // disabled state of every rendered item at the moment their positions change.
  const ownDisabled = () => componentProps.disabled ?? false;
  const metadata = untrack(() => ({
    value: itemValue(),
    disabled: ownDisabled(),
    label: label(),
  }));

  const listItem = useCompositeListItem({
    guess: true,
    metadata,
  });

  const rootDisabled = store.useState('disabled');
  const index = listItem.index;
  // Solid: `useSelection`, so a change of the selected index or value only updates the items
  // whose result changes, as upstream's `useStore` compares each item's selected value before
  // re-rendering it.
  const active = useSelection(() => store.select('isActive', index()));
  const highlighted = useSelection(() => store.select('isHighlighted', index()));
  const selected = useSelection(() => store.select('isSelected', itemValue()));

  const hasRegistered = () => index() !== -1;
  const disabled = () => rootDisabled() || ownDisabled();

  const itemRef: { current: HTMLElement | null } = { current: null };
  createEffect(
    () => [hasRegistered(), index(), itemValue(), ownDisabled(), label()] as const,
    ([registered, currentIndex, currentValue, currentOwnDisabled, currentLabel]) => {
      const affectsTabStop =
        !Object.is(metadata.value, currentValue) || metadata.disabled !== currentOwnDisabled;
      if (!affectsTabStop && metadata.label === currentLabel) {
        return;
      }
      metadata.value = currentValue;
      metadata.disabled = currentOwnDisabled;
      metadata.label = currentLabel;
      if (registered) {
        // Solid: the list's flush effect was created before the items' effects, so it runs first
        // (React runs this child effect before it). When the item also moved in this flush, `index`
        // is still the old position, which another item holds now; the flush has already placed
        // the element at its new position, so that position is used.
        const element = itemRef.current;
        const elementIndex = element ? store.context.elementsRef.current.indexOf(element) : -1;
        store.itemPropsChanged(
          elementIndex === -1 ? currentIndex : elementIndex,
          metadata,
          affectsTabStop,
        );
      }
    },
  );

  // The list holds focus for an item that stopped rendering. When this is that item, rendered
  // again, it takes focus back.
  createEffect(
    () => [hasRegistered(), index(), itemValue()] as const,
    ([registered, , currentValue]) => {
      if (registered) {
        store.itemMounted(itemRef.current, currentValue);
      }
    },
  );

  // The list takes focus in place of a focused item that stops rendering, so focus stays in
  // the list, and gives it back once the item renders again, or to another item when it's gone.
  onCleanup(() => {
    // The item's value when it stops rendering, not when the effect ran.
    store.itemUnmounting(itemRef.current, metadata.value);
  });

  const state: ListboxItemState = {
    get disabled() {
      return disabled();
    },
    get selected() {
      return selected();
    },
    get highlighted() {
      return highlighted();
    },
  };

  // Whether the key being held is a repeat of Space or Enter.
  const repeatedPressRef = { current: false };

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    focusableWhenDisabled: true,
    disabledKeys: 'activation',
    get native() {
      return componentProps.nativeButton ?? false;
    },
    composite: true,
  });

  function handleItemKeyDown(event: BaseUIEvent<KeyboardEvent>) {
    // The item's button doesn't press it on Option+Space, so it's handled here.
    if (isMacToggleKey(event, { multiple: store.state.multiple, mac: platform.os.mac })) {
      event.preventDefault();
      event.preventBaseUIHandler();
      // Holding the key presses the item once, not on every repeat.
      if (!event.repeat) {
        store.pressItem(untrack(index), { shiftKey: event.shiftKey, ctrlKey: true }, event);
      }
    }
  }

  // Solid: `onKeyDownCapture` -> a native capture listener (see the header).
  function onKeyDownCapture(event: KeyboardEvent) {
    if (!isEventFromCurrentTarget(event)) {
      return;
    }
    // Holding Space or Enter presses the item once, not on every repeat of the key.
    repeatedPressRef.current =
      event.repeat && (event.key === ' ' || event.code === 'Space' || event.key === 'Enter');
    // A disabled item's button ignores key presses, so they're handled here.
    if (untrack(ownDisabled) && !untrack(rootDisabled)) {
      const baseUIEvent = makeEventPreventable(event as BaseUIEvent<KeyboardEvent>);
      handleItemKeyDown(baseUIEvent);
      // React's capture phase has its own synthetic event (see the header).
      (baseUIEvent as { baseUIHandlerPrevented?: boolean }).baseUIHandlerPrevented = undefined;
    }
  }

  // Solid: `onMouseDownCapture` -> a native capture listener (see the header).
  // Handled while capturing, since a disabled item's button ignores presses.
  function onMouseDownCapture(event: MouseEvent) {
    // A press with a modifier selects items, so it doesn't also select the text between them.
    // Preventing that also keeps the press from moving focus, so the item takes it.
    if (
      !untrack(rootDisabled) &&
      event.button === 0 &&
      store.state.multiple !== false &&
      (event.shiftKey || event.ctrlKey || event.metaKey) &&
      isEventFromCurrentTarget(event)
    ) {
      event.preventDefault();
      itemRef.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    }
  }

  const captureRef = (element: HTMLElement | null) => {
    if (itemRef.current) {
      itemRef.current.removeEventListener('keydown', onKeyDownCapture, true);
      itemRef.current.removeEventListener('mousedown', onMouseDownCapture, true);
    }
    itemRef.current = element;
    element?.addEventListener('keydown', onKeyDownCapture, true);
    element?.addEventListener('mousedown', onMouseDownCapture, true);
  };
  // Solid: refs are never called with `null`; detach the listeners when the item is disposed. The
  // element stays in `itemRef`, so the unmount cleanup above reads it whichever runs first.
  onCleanup(() => {
    const element = itemRef.current;
    element?.removeEventListener('keydown', onKeyDownCapture, true);
    element?.removeEventListener('mousedown', onMouseDownCapture, true);
  });

  const defaultProps: HTMLProps = {
    role: 'option',
    get 'aria-selected'() {
      return selected() ? 'true' : 'false';
    },
    get tabindex() {
      return active() && !rootDisabled() ? 0 : -1;
    },
    onFocus(event: FocusEvent) {
      // Track DOM focus even while disabled, so the tab stop is correct on re-enable.
      if (isEventFromCurrentTarget(event)) {
        store.focusItem(untrack(index), untrack(itemValue), event);
      }
    },
    onBlur(event: FocusEvent) {
      if (!isEventFromCurrentTarget(event)) {
        return;
      }
      // The key's release goes to whatever has focus next, so the repeat ends here.
      repeatedPressRef.current = false;
      // Moving focus to another item keeps the highlight; it moves with focus instead. So does
      // the list holding focus for an item that stopped rendering.
      const listElement = store.state.listElement;
      const nextTarget = event.relatedTarget as Element | null;
      if (
        contains(listElement, nextTarget) &&
        (nextTarget !== listElement || store.isHoldingFocus())
      ) {
        return;
      }
      store.unhighlightItem(event);
    },
    onKeyDown(event: KeyboardEvent) {
      if (isEventFromCurrentTarget(event)) {
        handleItemKeyDown(event as BaseUIEvent<KeyboardEvent>);
      }
    },
    onKeyUp(event: KeyboardEvent) {
      if (isEventFromCurrentTarget(event)) {
        repeatedPressRef.current = false;
      }
    },
    onClick(event: MouseEvent) {
      if (!isEventFromCurrentTarget(event)) {
        return;
      }
      if (repeatedPressRef.current) {
        return;
      }

      store.pressItem(
        untrack(index),
        {
          shiftKey: event.shiftKey,
          ctrlKey: event.ctrlKey || event.metaKey,
        },
        event,
      );
    },
  };

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    useRenderElement<ListboxItemState, HTMLElement, 'div'>('div', componentProps, {
      ref: [buttonRef, listItem.ref, captureRef],
      state,
      props: [
        defaultProps,
        elementProps,
        getButtonProps,
        (otherProps: HTMLProps) =>
          merge(otherProps, {
            onKeyDown(event: BaseUIEvent<KeyboardEvent>) {
              (otherProps.onKeyDown as ((event: KeyboardEvent) => void) | undefined)?.(event);
              if (
                !untrack(rootDisabled) &&
                event.baseUIHandlerPrevented &&
                isEventFromCurrentTarget(event)
              ) {
                store.context.finishPreventedKeyDown();
              }
            },
          }),
      ],
    });

  return <ListboxItemContext value={selected}>{renderElement()}</ListboxItemContext>;
}

export interface ListboxItemState {
  /**
   * Whether the item should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the item is selected.
   */
  selected: boolean;
  /**
   * Whether the item is highlighted.
   */
  highlighted: boolean;
}

export interface ListboxItemProps
  extends NonNativeButtonProps, Omit<BaseUIComponentProps<'div', ListboxItemState>, 'id'> {
  children?: JSX.Element;
  /**
   * A unique value that identifies this listbox item.
   * Keep the value stable across renders. For objects, reuse the same reference or pass a unique ID.
   */
  value: any;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Specifies the text label to use when the item is matched during keyboard text navigation.
   *
   * Defaults to the item text content if not provided.
   */
  label?: string | undefined;
}

export namespace ListboxItem {
  export type State = ListboxItemState;
  export type Props = ListboxItemProps;
}
