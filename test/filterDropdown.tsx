// Port of packages/react/test/filterDropdown.tsx
// Solid: the hosts are plain components whose props are merged live with `mergeProps`.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useBaseUiId } from '../src/internals/useBaseUiId';
import { resolvePopupLabel } from '../src/internals/resolvePopupLabel';
import { mergeProps } from '../src/merge-props';
import { useFilterDropdownPopup } from '../src/filter-dropdown/popup/useFilterDropdownPopup';
import { useFilterDropdownRootContext } from '../src/filter-dropdown/root/FilterDropdownRootContext';
import { FilterDropdownList } from '../src/filter-dropdown/list/FilterDropdownList';

export { FilterDropdownRoot as Root } from '../src/filter-dropdown/root/FilterDropdownRoot';
export { FilterDropdownInput as Input } from '../src/filter-dropdown/input/FilterDropdownInput';
export { FilterDropdownClear as Clear } from '../src/filter-dropdown/clear/FilterDropdownClear';
export { FilterDropdownEmpty as Empty } from '../src/filter-dropdown/empty/FilterDropdownEmpty';

// Menu-shaped hosts for testing the filter engine without a floating popup or navigation.
export function Popup(props: JSX.HTMLAttributes<HTMLDivElement> & { id?: string | undefined }) {
  const otherProps = omit(props, 'id');
  const id = useBaseUiId(() => props.id);
  const context = useFilterDropdownRootContext();
  const interactionProps = useFilterDropdownPopup('vertical', 'Menu');
  return (
    <div
      {...mergeProps<JSX.HTMLAttributes<HTMLDivElement>>(
        {
          get id() {
            return id();
          },
          role: 'dialog',
          get 'aria-labelledby'() {
            return context.triggerId;
          },
        },
        interactionProps,
        otherProps,
      )}
    />
  );
}

export function List(props: FilterDropdownList.Props) {
  const context = useFilterDropdownRootContext();
  return (
    <FilterDropdownList
      {...mergeProps<FilterDropdownList.Props>(
        {
          role: 'menu',
          get 'aria-labelledby'() {
            return resolvePopupLabel(props as Parameters<typeof resolvePopupLabel>[0], null, context.triggerId ?? null);
          },
        },
        props,
      )}
    />
  );
}
