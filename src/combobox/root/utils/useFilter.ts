// Port of packages/react/src/combobox/root/utils/useFilter.ts
// Solid: `options` is read lazily (pass getters for `multiple`, `value` and the collator options),
// and the returned filter is a static object whose `contains` reads them when it runs.
// `useCallback`/`useMemo` are not needed.
import { createCollatorItemFilter, createSingleSelectionCollatorFilter } from './index';
import { getFilter } from '../../../internals/filter';
import type { Filter, GetFilterParameters as UseFilterOptions } from '../../../internals/filter';

export type { Filter, UseFilterOptions };

/**
 * Matches items against a query using `Intl.Collator` for robust string matching.
 */
export const useCoreFilter = getFilter;

export interface UseComboboxFilterOptions extends UseFilterOptions {
  /**
   * Whether the combobox is in multiple selection mode.
   * @default false
   */
  multiple?: boolean | undefined;
  /**
   * The current value of the combobox, used to keep every item visible while the query still
   * matches the selection.
   */
  value?: any;
}

/**
 * Matches items against a query using `Intl.Collator` for robust string matching.
 */
export function useComboboxFilter(options: UseComboboxFilterOptions = {}): Filter {
  const getCoreFilter = () => {
    const { multiple, value, ...collatorOptions } = options;
    return getFilter(collatorOptions);
  };

  const contains: Filter['contains'] = (
    item: any,
    query: string,
    itemToString?: (item: any) => string,
  ) => {
    const coreFilter = getCoreFilter();
    if (options.multiple ?? false) {
      return createCollatorItemFilter(coreFilter, itemToString)(item, query);
    }
    return createSingleSelectionCollatorFilter(coreFilter, itemToString, options.value)(
      item,
      query,
    );
  };

  return {
    startsWith: (item, query, itemToString) => getCoreFilter().startsWith(item, query, itemToString),
    endsWith: (item, query, itemToString) => getCoreFilter().endsWith(item, query, itemToString),
    contains,
  };
}
