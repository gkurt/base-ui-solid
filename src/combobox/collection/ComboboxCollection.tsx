// Port of packages/react/src/combobox/collection/ComboboxCollection.tsx
// Solid: `items.map(children)` becomes `<For>`, which passes the item as a value and the index as
// an accessor. A row whose render function takes no index is created once (the items register
// their current index through the composite list); one that takes the index is re-created when
// its index changes, as React re-renders it with the new index. A new `children` function
// re-creates the rows (upstream maps the items with the current function on every render).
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

  return (
    <For each={itemsToRender()}>
      {(item, index) => (
        <>
          {(() => {
            const renderItem = props.children;
            const usesIndex = renderItem.length > 1;
            return usesIndex ? renderItem(item, index()) : untrack(() => renderItem(item, 0));
          })()}
        </>
      )}
    </For>
  );
}

export interface ComboboxCollectionState {}

export interface ComboboxCollectionProps {
  children: (item: any, index: number) => JSX.Element;
}

export namespace ComboboxCollection {
  export type State = ComboboxCollectionState;
  export type Props = ComboboxCollectionProps;
}
