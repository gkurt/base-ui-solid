// Port of packages/react/src/select/filter-root/SelectFilterList.tsx
//
// Solid:
// - A plain function component; `ref` stays in the props. The host's props are a live props
//   object, and `className` is `class`. Events are native.
// - The map-change subscription is made at setup and released in `onCleanup`. Solid never calls
//   refs with `null`, so the list clears `listElement` in `onCleanup`.
import { createMemo, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { ownerDocument } from '../../base-utils/owner';
import { activeElement, contains, getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { signal } from '../../base-utils/signal';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { FilterDropdownList } from '../../filter-dropdown/list/FilterDropdownList';
import {
  useFilterDropdownItemContext,
  useFilterDropdownRootContext,
  useFilterDropdownValueContext,
} from '../../filter-dropdown/root/FilterDropdownRootContext';
import { refocusOwner } from '../../filter-dropdown/utils/refocusOwner';
import { useCompositeListContext } from '../../internals/composite/list/CompositeListContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { resolveAriaLabelledBy } from '../../utils/resolveAriaLabelledBy';
import { resolvePopupLabel } from '../../internals/resolvePopupLabel';
import { styleDisableScrollbar } from '../../utils/styles';
import { dispatchClickWithModifiers } from '../../utils/dispatchClickWithModifiers';
import type { HTMLProps } from '../../internals/types';
import { useSelectRootContext } from '../root/SelectRootContext';
import type { SelectListProps } from '../list/SelectList';
import { useSelectFilterKeyDown } from './useSelectFilterKeyDown';

type Ref<T> = ((instance: T) => void) | { current: T | null } | null | undefined;

/**
 * The option list of a filterable select: a listbox inside the popup dialog that holds the
 * input. Keys that land on an option are handed back to the input. A screen reader can focus the
 * list itself, which then navigates in place.
 */
export function SelectFilterList(componentProps: SelectListProps): JSX.Element {
  const store = useSelectRootContext();
  const labelable = useLabelableContext();
  const { onItemsChange, focusOwnerRef } = useFilterDropdownRootContext();
  const { listRef } = useFilterDropdownItemContext();
  const { subscribeMapChange } = useCompositeListContext();

  const id = store.useState('id');
  const labelId = store.useState('labelId');
  const multiple = store.useState('multiple');
  const readOnly = store.useState('readOnly');
  const hasScrollArrows = store.useState('hasScrollArrows');
  const openMethod = store.useState('openMethod');
  const setListElement = store.useStateSetter('listElement');
  const highlightedItemId = store.useState('highlightedItemId');

  const [listFocused, setListFocused] = signal(false);

  const value = useFilterDropdownValueContext();
  const handleInputKeyDown = useSelectFilterKeyDown(() => value() !== '');

  const handleKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
    const owner = focusOwnerRef.current;
    if (
      owner == null ||
      activeElement(ownerDocument(owner)) === owner ||
      !contains(event.currentTarget, getTarget(event) as Element) ||
      // An option that already acted on the key keeps it.
      event.defaultPrevented
    ) {
      return;
    }

    // Safari VoiceOver focuses the list as its cursor moves onto it, and only reads the options
    // through the focused list's `aria-activedescendant`. Navigate in place there, like a
    // standalone listbox, until the highlight steps back out to the input.
    if (getTarget(event) === event.currentTarget) {
      const { key } = event;
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
        event.stopPropagation();
        (store.state.inputProps.onKeyDown as ((event: KeyboardEvent) => void) | undefined)?.(
          event,
        );
        if (store.state.activeIndex === null) {
          refocusOwner(owner);
        }
        return;
      }
      const activeItem = store.state.highlightedItem;
      if ((key === 'Enter' || key === ' ') && activeItem) {
        event.preventDefault();
        dispatchClickWithModifiers(activeItem, event);
        return;
      }
    }

    // Real focus can land inside the list while the input still owns the keyboard: a scrollbar
    // press focuses the list itself, and a screen reader following `aria-activedescendant`
    // focuses the highlighted option. Hand focus back and route the key as the input would; a
    // typing key's default action follows the moved focus into the input.
    refocusOwner(owner);
    handleInputKeyDown(event);
  };

  // `null` distinguishes the initial registration from a list emptied by filtering.
  const previousItemsRef = { current: null as readonly (HTMLElement | null)[] | null };

  const handleItemMapChange = () => {
    const items = [...listRef.current];
    const previousItems = previousItemsRef.current;
    const changed =
      previousItems === null ||
      previousItems.length !== items.length ||
      items.some((item, index) => item !== previousItems[index]);
    if (!changed) {
      return;
    }
    previousItemsRef.current = items;

    if (previousItems !== null) {
      // A positional highlight must not silently move to another option when live items are
      // inserted, removed, or reordered.
      onItemsChange(previousItems);
      // The list's scroll range changed with its content.
      const listElement = store.state.listElement;
      if (listElement) {
        store.context.handleScrollArrowVisibility(listElement);
      }
    }
  };

  onCleanup(subscribeMapChange(handleItemMapChange));

  const internalProps: HTMLProps = createLiveProps(
    () =>
      ({
        role: 'listbox',
        'aria-multiselectable': multiple() || undefined,
        'aria-readonly': readOnly() || undefined,
        'aria-labelledby': resolvePopupLabel(
          componentProps as Parameters<typeof resolvePopupLabel>[0],
          null,
          resolveAriaLabelledBy(labelable.labelId, labelId()) ?? null,
        ),
        'aria-activedescendant': listFocused() ? highlightedItemId() : undefined,
        onKeyDown: handleKeyDown,
        onFocus(event: FocusEvent) {
          if (getTarget(event) === event.currentTarget) {
            setListFocused(true);
          }
        },
        onBlur(event: FocusEvent) {
          if (getTarget(event) === event.currentTarget) {
            setListFocused(false);
          }
        },
        onScroll(event: Event & { currentTarget: HTMLDivElement }) {
          store.context.scrollHandlerRef.current?.(event.currentTarget);
        },
        class:
          hasScrollArrows() && openMethod() !== 'touch'
            ? styleDisableScrollbar.className
            : undefined,
      }) as HTMLProps,
  );

  // Solid: refs are never called with `null` (see the file header).
  let listElement: HTMLDivElement | null = null;
  onCleanup(() => {
    if (listElement && store.state.listElement === listElement) {
      setListElement(null);
    }
    listElement = null;
  });

  // Solid: a memo, so the list's id ref can read it outside a tracking scope.
  const listId = createMemo(() => {
    const currentId = id();
    return currentId === undefined ? undefined : `${currentId}-list`;
  });

  const ref = useMergedRefs<HTMLDivElement>(
    untrack(() => (componentProps as { ref?: Ref<HTMLDivElement> }).ref),
    (element: HTMLDivElement) => {
      listElement = element;
      setListElement(element);
    },
  );

  // Solid: the compiler drops a component `ref` written as a logical expression
  // (`ref={ref ?? undefined}`), so the list never registered as `listElement`. Upstream passes
  // `ref` directly; it is resolved into a plain binding first here.
  const listElementRef = ref ?? undefined;

  return (
    <FilterDropdownList
      // The list's id is resolved with the rendered element's, which the input's
      // `aria-controls` follows.
      id={listId()}
      {...(componentProps as FilterDropdownList.Props)}
      internalProps={internalProps}
      ref={listElementRef}
    />
  );
}
