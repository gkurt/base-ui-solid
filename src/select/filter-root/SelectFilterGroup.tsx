// Port of packages/react/src/select/filter-root/SelectFilterGroup.tsx
// Solid: a plain function component; `ref` stays in the props.
import type { JSX } from '@solidjs/web';
import { useFilterDropdownGroup } from '../../filter-dropdown/group/useFilterDropdownGroup';
import { FilterDropdownGroupContext } from '../../filter-dropdown/group/FilterDropdownGroupContext';
import { SelectGroupPlain } from '../group/SelectGroup';
import type { SelectGroupProps } from '../group/SelectGroup';

/**
 * `Select.Group` in a filterable select: hidden, label included, once the query filters out all
 * of its items.
 *
 * @internal
 */
export function SelectFilterGroup(props: SelectGroupProps): JSX.Element {
  const { hidden, context } = useFilterDropdownGroup();

  return (
    <FilterDropdownGroupContext value={context}>
      <SelectGroupPlain {...props} hidden={hidden() || props.hidden || undefined} />
    </FilterDropdownGroupContext>
  );
}
