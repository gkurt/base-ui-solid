// Port of packages/react/src/combobox/collection/ComboboxCollection.tsx
// Solid: `items.map(children)` becomes `<For>`, which passes the item as a value and the index as
// an accessor. Each row is created once with its index at creation; the items register their
// current index through the composite list.
import { For, untrack, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useComboboxDerivedItemsContext } from '../root/ComboboxRootContext';
import { GroupCollectionContext } from './GroupCollectionContext';

/**
 * Renders filtered list items.
 * Doesn't render its own HTML element.
 *
 * If rendering a flat list, pass a function child to the `List` component instead, which implicitly wraps it.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxCollection(props: ComboboxCollection.Props): JSX.Element {
  const derivedItems = useComboboxDerivedItemsContext();
  const groupItems = useContext(GroupCollectionContext);
  const itemsToRender = () => groupItems?.() || derivedItems.filteredItems;

  const renderItem = untrack(() => props.children);

  return <For each={itemsToRender()}>{(item, index) => renderItem(item, untrack(index))}</For>;
}

export interface ComboboxCollectionState {}

export interface ComboboxCollectionProps {
  children: (item: any, index: number) => JSX.Element;
}

export namespace ComboboxCollection {
  export type State = ComboboxCollectionState;
  export type Props = ComboboxCollectionProps;
}
