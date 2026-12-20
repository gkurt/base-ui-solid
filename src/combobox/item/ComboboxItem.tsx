// Port of packages/react/src/combobox/item/ComboboxItem.tsx
// Solid:
// - Plain function components (no `React.memo`); the component's `ref` stays in the element props.
//   `virtualized` and whether `index` is given are read once, as upstream requires them to be
//   stable for an item's lifetime.
// - Store reads are accessors; selectors whose argument changes (`isActive`, `isSelected`) are read
//   through `store.select`. The handlers read the latest values when they fire. Events are native.
// - `onPointerDownCapture` has no Solid counterpart: a native capture listener is attached to the
//   element (React-tree portal propagation is lost).
// - `ReactDOM.flushSync(fn)` becomes `fn(); flush()`.
// - The context holds an accessor, and the element renders inside the provider so
//   `Combobox.ItemIndicator` resolves it.
// - Without a `render` prop, the element is rendered with its attributes bound directly (see
//   `renderFastPath`).
import { createEffect, flush, omit, untrack } from 'solid-js';
import { useSelection } from '../../base-utils/store/useStore';
import type { JSX } from '@solidjs/web';
import {
  useComboboxRootContext,
  useComboboxHasItemsContext,
  useComboboxDerivedItemsContext,
} from '../root/ComboboxRootContext';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NonNativeButtonProps,
} from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
} from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { makeEventPreventable } from '../../merge-props';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { ComboboxItemContext } from './ComboboxItemContext';
import { useButton } from '../../internals/use-button';
import { useComboboxRowContext } from '../row/ComboboxRowContext';
import {
  compareItemEquality,
  findItemIndex,
  resolveSelectedIndex,
} from '../../internals/itemEquality';

interface ComboboxItemInnerProps {
  componentProps: ComboboxItem.Props;
  virtualized: boolean;
  indexFromFilter: (() => number) | undefined;
}

function ComboboxItemInner(props: ComboboxItemInnerProps): JSX.Element {
  const { componentProps, virtualized, indexFromFilter } = props;
  const itemValue = () => componentProps.value ?? null;

  const listItem = useCompositeListItem({
    guess: true,
    get index() {
      return componentProps.index;
    },
  });

  const store = useComboboxRootContext();
  const isRow = useComboboxRowContext();
  const hasItems = useComboboxHasItemsContext();

  const itemRoot = store.useState('itemRoot');
  const rootId = () => itemRoot().id;
  const selectionMode = () => itemRoot().selectionMode;
  const rootDisabled = () => itemRoot().disabled;
  const readOnly = () => itemRoot().readOnly;
  const isItemEqualToValue = () => itemRoot().isItemEqualToValue;

  const disabled = () => rootDisabled() || (componentProps.disabled ?? false);
  const selectable = () => selectionMode() !== 'none';
  const index = () => componentProps.index ?? indexFromFilter?.() ?? listItem.index();
  const hasRegistered = () => index() !== -1;

  // Solid: `useSelection`, so a change of the selected index or value only updates the items
  // whose result changes, as upstream's `useStore` compares each item's selected value before
  // re-rendering it.
  const highlighted = useSelection(() => store.select('isActive', index()));
  const matchesSelectedValue = useSelection(() => store.select('isSelected', itemValue()));

  const itemRef: { current: HTMLDivElement | null } = { current: null };

  const id = () => {
    const currentRootId = rootId();
    return currentRootId != null && hasRegistered() ? `${currentRootId}-${index()}` : undefined;
  };
  const selected = () => Boolean(matchesSelectedValue()) && selectable();

  createEffect(
    () => [hasRegistered(), index(), componentProps.index] as const,
    ([registered, currentIndex, indexProp]) => {
      const shouldRun = registered && (virtualized || indexProp != null);
      if (!shouldRun) {
        return undefined;
      }

      const list = store.context.listRef.current;
      const element = itemRef.current;
      list[currentIndex] = element;

      return () => {
        // Solid: an effect's cleanup runs right before its own re-run, not before every item's
        // re-run as React does, so when items swap indexes another item may already own the slot.
        if (list[currentIndex] === element) {
          delete list[currentIndex];
        }
      };
    },
  );

  createEffect(
    () => [hasRegistered(), hasItems(), index(), itemValue()] as const,
    ([registered, currentHasItems, currentIndex, currentItemValue]) => {
      if (!registered || currentHasItems) {
        return undefined;
      }

      const visibleValues = store.context.valuesRef.current;
      visibleValues[currentIndex] = currentItemValue;

      return () => {
        // Solid: see the `listRef` cleanup above; only clear the slot this item still owns.
        if (visibleValues[currentIndex] === currentItemValue) {
          delete visibleValues[currentIndex];
        }
      };
    },
  );

  createEffect(
    () => [hasRegistered(), hasItems(), index(), itemValue(), isItemEqualToValue()] as const,
    ([registered, currentHasItems, currentIndex, currentItemValue, isEqual]) => {
      if (!registered || currentHasItems) {
        return;
      }

      // Runs while closed as well (the list can stay mounted via `keepMounted` or a
      // force-mount) so the index tracks the item's composite position, keeping features
      // like closed-trigger typeahead in sync when the rendered order changes.
      const selectedValue = store.state.selectedValue;

      let nextIndex = store.state.selectedIndex;
      if (store.state.selectionMode === 'multiple' && Array.isArray(selectedValue)) {
        nextIndex = resolveSelectedIndex(
          currentIndex,
          currentItemValue,
          store.context.valuesRef.current,
          selectedValue,
          isEqual,
          nextIndex,
        );
      } else if (compareItemEquality(currentItemValue, selectedValue, isEqual)) {
        nextIndex = currentIndex;
      }
      store.set('selectedIndex', nextIndex);
    },
  );

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    focusableWhenDisabled: true,
    get native() {
      return componentProps.nativeButton ?? false;
    },
    composite: true,
  });

  const state: ComboboxItemState = {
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

  function commitSelection(nativeEvent: MouseEvent) {
    function selectItem() {
      store.context.handleSelection(nativeEvent, untrack(itemValue));
    }

    if (store.state.submitOnItemClick) {
      // ReactDOM.flushSync
      selectItem();
      flush();
      store.context.requestSubmit();
    } else {
      selectItem();
    }
  }

  // Solid: see the file header.
  function handlePointerDownCapture(event: PointerEvent) {
    // The compat `mouseup` only fires for the primary pointer, so a non-primary
    // touch must not overwrite the shared ref — a mismatch would make the primary
    // pointer's release read as a drag-select and commit a second time after `click`.
    if (event.isPrimary) {
      store.context.pointerDownItemRef.current = event.currentTarget as Element;
    }
    event.preventDefault();
  }

  const defaultProps = {
    get id() {
      return id();
    },
    get role() {
      return isRow ? 'gridcell' : 'option';
    },
    get 'aria-selected'() {
      if (!selectable()) {
        return undefined;
      }
      return selected() ? 'true' : 'false';
    },
    // Focusable items steal focus from the input upon mouseup.
    // Warn if the user renders a natively focusable element like `<button>`,
    // as it should be a `<div>` instead.
    tabindex: undefined,
    onMouseDown(event: MouseEvent) {
      // iOS Safari can emit a synthetic mousedown for touch taps without a preceding
      // pointerdown. Prevent default here too so tapping an item does not blur the input.
      event.preventDefault();
    },
    onClick(event: MouseEvent) {
      if (untrack(disabled) || untrack(readOnly)) {
        return;
      }

      commitSelection(event);
    },
    onMouseUp(event: MouseEvent) {
      const pointerStartedOnItem = store.context.pointerDownItemRef.current === event.currentTarget;
      store.context.pointerDownItemRef.current = null;

      if (
        untrack(disabled) ||
        untrack(readOnly) ||
        event.button !== 0 ||
        pointerStartedOnItem ||
        !untrack(highlighted)
      ) {
        return;
      }

      commitSelection(event);
    },
  };

  const setItemRef = (element: HTMLDivElement) => {
    itemRef.current = element;
    element.addEventListener('pointerdown', handlePointerDownCapture, { capture: true });
  };

  // Solid-only: the common case binds the element's attributes directly in JSX instead of merging
  // the props layers (see `CheckboxRoot`). The values and handlers are the merged path's; the
  // handlers are chained in the order `mergeProps` chains them, and the root's item props (list
  // navigation handlers) are read when the event fires. The merged path is kept for a `render`
  // prop, `nativeButton`, props passed through a spread and a prop that sets a bound attribute.
  const otherKeys = getOtherPropKeys(componentProps, ITEM_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isDefaultRender(componentProps) &&
    !untrack(() => componentProps.nativeButton)
  ) {
    const itemProps = untrack(itemRoot).props as Record<string, ((event: any) => void) | undefined>;
    const userProps = componentProps as Record<string, any>;
    // `[itemProps, defaultProps, elementProps]` chained rightmost first, as `mergeProps` does.
    const external =
      (key: string, own?: (event: any) => void) =>
      (event: any): void =>
        runHandlers(event, userProps[key], own, itemProps[key]);
    const buttonHandlers = getButtonEventHandlers({
      onClick: external('onClick', defaultProps.onClick),
      onKeyDown: external('onKeyDown'),
      onKeyUp: external('onKeyUp'),
      onMouseDown: external('onMouseDown', defaultProps.onMouseDown),
      onPointerDown: external('onPointerDown'),
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers.
    const onKeyDown = (event: KeyboardEvent) =>
      runHandlers(event, focusableWhenDisabledProps.onKeyDown, buttonHandlers.onKeyDown);
    const ref = useMergedRefs<HTMLDivElement>(
      untrack(() => userProps.ref),
      buttonRef,
      listItem.ref as any,
      setItemRef,
    );

    // Solid: created as the provider's child, so the children resolve the context.
    const renderFastPath = () => {
      const element = (
        <div
          id={id()}
          role={isRow ? 'gridcell' : 'option'}
          aria-selected={defaultProps['aria-selected']}
          aria-disabled={focusableWhenDisabledProps['aria-disabled'] ? 'true' : undefined}
          data-disabled={disabled() ? '' : undefined}
          data-selected={selected() ? '' : undefined}
          data-highlighted={highlighted() ? '' : undefined}
          class={resolveClassName(userProps.class, state)}
          style={resolveStyle(userProps.style, state)}
          ref={ref!}
          onClick={buttonHandlers.onClick}
          onKeyDown={onKeyDown}
          onKeyUp={buttonHandlers.onKeyUp}
          onMouseDown={buttonHandlers.onMouseDown}
          onPointerDown={buttonHandlers.onPointerDown}
          onMouseUp={external('onMouseUp', defaultProps.onMouseUp)}
          onMouseMove={external('onMouseMove')}
          onPointerLeave={external('onPointerLeave')}
          onFocus={external('onFocus')}
        >
          {componentProps.children}
        </div>
      ) as HTMLDivElement;
      spreadOtherProps(element, componentProps, otherKeys, ITEM_DIRECT_PROPS);
      return element;
    };

    return <ComboboxItemContext value={selected}>{renderFastPath()}</ComboboxItemContext>;
  }

  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'value',
    'index',
    'disabled',
    'nativeButton',
  );

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    useRenderElement('div', componentProps, {
      ref: [buttonRef, listItem.ref, setItemRef],
      state,
      props: [
        // The root's item props bag is fixed for the store's lifetime (a live props object).
        untrack(itemRoot).props,
        defaultProps as HTMLProps,
        elementProps,
        getButtonProps,
      ],
    });

  return <ComboboxItemContext value={selected}>{renderElement()}</ComboboxItemContext>;
}

const ITEM_DIRECT_PROPS = createDirectProps(
  // The props the item reads itself.
  [
    'render',
    'class',
    'style',
    'value',
    'index',
    'disabled',
    'nativeButton',
    'ref',
    'children',
    // Chained with the item's, the root's and the button's handlers.
    'onClick',
    'onKeyDown',
    'onKeyUp',
    'onMouseDown',
    'onPointerDown',
    'onMouseUp',
    'onMouseMove',
    'onPointerLeave',
    'onFocus',
  ],
  // The attributes the item binds itself.
  [
    'id',
    'role',
    'aria-selected',
    'aria-disabled',
    'tabindex',
    'tabIndex',
    'data-disabled',
    'data-selected',
    'data-highlighted',
  ],
);

/**
 * Solid-only: calls the handlers in order (the order `mergeProps` chains them, rightmost first)
 * until one calls `event.preventBaseUIHandler()`.
 */
function runHandlers(event: Event, ...handlers: Array<((event: any) => void) | undefined>) {
  const baseUIEvent = makeEventPreventable(event as BaseUIEvent<Event>);
  for (let i = 0; i < handlers.length; i += 1) {
    const handler = handlers[i];
    if (handler) {
      handler(event);
      if (baseUIEvent.baseUIHandlerPrevented) {
        return;
      }
    }
  }
}

function ComboboxItemVirtualizedIndex(props: { componentProps: ComboboxItem.Props }) {
  const store = useComboboxRootContext();
  const isItemEqualToValue = store.useState('isItemEqualToValue');
  const derivedItems = useComboboxDerivedItemsContext();

  const indexFromFilter = () =>
    findItemIndex(
      derivedItems.flatFilteredValues,
      props.componentProps.value ?? null,
      isItemEqualToValue(),
    );

  // Only reached when `virtualized` is true (see the wrapper below).
  return (
    <ComboboxItemInner
      componentProps={props.componentProps}
      virtualized
      indexFromFilter={indexFromFilter}
    />
  );
}

/**
 * An individual item in the list.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxItem(componentProps: ComboboxItem.Props): JSX.Element {
  const store = useComboboxRootContext();
  // `virtualized` (and whether an item provides an explicit `index`) must be stable for an
  // item's lifetime: the two branches return different component types, so flipping it at
  // runtime remounts the item and resets its refs and effects.
  // Solid: read once (see the file header).
  const virtualized = untrack(() => store.state.virtualized);

  if (virtualized && untrack(() => componentProps.index) == null) {
    return <ComboboxItemVirtualizedIndex componentProps={componentProps} />;
  }

  return (
    <ComboboxItemInner
      componentProps={componentProps}
      virtualized={virtualized}
      indexFromFilter={undefined}
    />
  );
}

export interface ComboboxItemState {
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

export interface ComboboxItemProps
  extends NonNativeButtonProps, Omit<BaseUIComponentProps<'div', ComboboxItemState>, 'id'> {
  children?: JSX.Element;
  /**
   * An optional click handler for the item when selected.
   * It fires when clicking the item with the pointer, as well as when pressing `Enter` with the keyboard if the item is highlighted when the `Input` or `List` element has focus.
   */
  onClick?: BaseUIComponentProps<'div', ComboboxItemState>['onClick'] | undefined;
  /**
   * The index of the item in the list. Improves performance when specified by avoiding the need to calculate the index automatically from the DOM.
   */
  index?: number | undefined;
  /**
   * A unique value that identifies this item.
   * @default null
   */
  value?: any;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
}

export namespace ComboboxItem {
  export type State = ComboboxItemState;
  export type Props = ComboboxItemProps;
}
