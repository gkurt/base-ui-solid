// Port of packages/react/src/internals/composite/item/useCompositeItem.ts
// Solid: `params` is read lazily, `index` is an accessor, and `compositeProps` is a props object
// whose `tabindex` getter follows the highlighted index.
import { useMergedRefs } from '../../../base-utils/useMergedRefs';
import { isElementDisabled } from '../../../base-utils/isElementDisabled';
import { useCompositeRootContext } from '../root/CompositeRootContext';
import { useCompositeListItem } from '../list/useCompositeListItem';
import type { UseCompositeListItemParameters } from '../list/useCompositeListItem';
import type { HTMLProps } from '../../types';

export interface UseCompositeItemParameters<Metadata> extends Pick<
  UseCompositeListItemParameters<Metadata>,
  'metadata'
> {}

export function useCompositeItem<Metadata>(params: UseCompositeItemParameters<Metadata> = {}) {
  const rootContext = useCompositeRootContext();
  const { ref, index } = useCompositeListItem(params);

  const isHighlighted = () => rootContext.highlightedIndex === index();

  const itemRef = { current: null as HTMLElement | null };
  const mergedRef = useMergedRefs<HTMLElement>(ref, itemRef);

  const compositeProps: HTMLProps = {
    get tabindex() {
      return isHighlighted() ? 0 : -1;
    },
    onFocus() {
      rootContext.onHighlightedIndexChange(index());
    },
    onMouseMove() {
      const item = itemRef.current;
      if (!rootContext.highlightItemOnHover || !item) {
        return;
      }

      if (!isHighlighted() && !isElementDisabled(item)) {
        item.focus();
      }
    },
  } as HTMLProps;

  return {
    compositeProps,
    compositeRef: mergedRef as (instance: HTMLElement | null) => void,
    index,
  };
}
