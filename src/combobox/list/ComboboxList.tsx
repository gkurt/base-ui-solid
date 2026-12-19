// Port of packages/react/src/combobox/list/ComboboxList.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props. Store and
//   context reads are accessors and the state is a getter object. Events are native.
// - A function child is read once at setup (upstream memoizes it on its identity).
// - The element is created inside `CompositeList`, so the items in its children register with it.
// - Solid never calls refs with `null`, so the list clears `listElement` (and `positionerElement`
//   when it published it) in `onCleanup`.
import { omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  useComboboxDerivedItemsContext,
  useComboboxRootContext,
} from '../root/ComboboxRootContext';
import { useComboboxPositionerContext } from '../positioner/ComboboxPositionerContext';
import { ComboboxCollection } from '../collection/ComboboxCollection';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import { stopEvent } from '../../utils/popups/event';
import { clickHighlightedItem } from '../utils/parts';

/**
 * A list container for the items.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxList(componentProps: ComboboxList.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'children');

  const store = useComboboxRootContext();
  const hasPositionerContext = Boolean(useComboboxPositionerContext(true));
  const derivedItems = useComboboxDerivedItemsContext();

  const selectionMode = store.useState('selectionMode');
  const grid = store.useState('grid');
  const readOnly = store.useState('readOnly');
  const listProps = store.useState('listProps');
  const virtualized = store.useState('virtualized');
  const forceMounted = store.useState('forceMounted');

  const multiple = () => selectionMode() === 'multiple';
  const empty = () => derivedItems.filteredItems.length === 0;

  const setPositionerElement = store.useStateSetter('positionerElement');
  const setListElement = store.useStateSetter('listElement');

  // Solid: refs are never called with `null` (see the file header).
  let listElement: HTMLDivElement | null = null;
  onCleanup(() => {
    if (listElement && store.state.listElement === listElement) {
      setListElement(null);
    }
    if (!hasPositionerContext && listElement && store.state.positionerElement === listElement) {
      setPositionerElement(null);
    }
    listElement = null;
  });

  // Support "closed template" API: if children is a function, implicitly wrap it
  // with a Combobox.Collection that reads items from context/root.
  // Ensures this component's `listProps` subscription does not cause <Combobox.Item>
  // to re-render on every active index change.
  const childrenProp = untrack(() => componentProps.children);
  const resolvedChildren = (): JSX.Element => {
    if (typeof childrenProp === 'function' && childrenProp.length > 0) {
      return (
        <ComboboxCollection>
          {childrenProp as (item: any, index: number) => JSX.Element}
        </ComboboxCollection>
      );
    }
    return componentProps.children as JSX.Element;
  };

  const state: ComboboxListState = {
    get empty() {
      return empty();
    },
  };

  const defaultPopupId = store.useState('defaultPopupId');

  const renderElement = () =>
    useRenderElement('div', componentProps, {
      state,
      ref: [
        (node: HTMLDivElement) => {
          listElement = node;
        },
        setListElement,
        hasPositionerContext ? null : setPositionerElement,
      ],
      props: [
        createLiveProps(() => listProps() as HTMLProps),
        {
          get children() {
            return resolvedChildren();
          },
          tabindex: -1,
          get id() {
            return defaultPopupId();
          },
          get role() {
            return grid() ? 'grid' : 'listbox';
          },
          get 'aria-multiselectable'() {
            return multiple() ? 'true' : undefined;
          },
          // On a grid the attribute describes cell editability, not selection, so it's left to the
          // combobox element in that mode.
          get 'aria-readonly'() {
            return !grid() && readOnly() ? 'true' : undefined;
          },
          onKeyDown(event: KeyboardEvent) {
            if (store.state.disabled || store.state.readOnly) {
              return;
            }

            if (event.key === 'Enter') {
              const activeIndex = store.state.activeIndex;

              if (activeIndex == null) {
                // Allow form submission when no item is highlighted.
                return;
              }

              stopEvent(event);
              clickHighlightedItem(store, activeIndex, event);
            }
          },
        } as HTMLProps,
        elementProps,
      ],
    });

  if (untrack(virtualized)) {
    return renderElement();
  }

  // With the `items` prop, typeahead labels are derived from the items so they survive the list
  // unmounting (unmounting clears the registered labels). Rendered labels only need to be
  // registered when the list is force-mounted to match browser autofill against rendered text.
  return (
    <CompositeList
      elementsRef={store.context.listRef}
      labelsRef={
        derivedItems.hasItems && !forceMounted() ? undefined : store.context.labelsRef
      }
    >
      {renderElement()}
    </CompositeList>
  );
}

export interface ComboboxListState {
  /**
   * Whether the list is empty.
   */
  empty: boolean;
}

export interface ComboboxListProps extends Omit<
  BaseUIComponentProps<'div', ComboboxListState>,
  'children'
> {
  children?: JSX.Element | ((item: any, index: number) => JSX.Element);
}

export namespace ComboboxList {
  export type State = ComboboxListState;
  export type Props = ComboboxListProps;
}
