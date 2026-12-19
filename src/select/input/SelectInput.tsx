// Port of packages/react/src/select/input/SelectInput.tsx
// Solid: a plain function component; `ref` stays in the props. The navigation props, whose key
// set follows the store, are a live props object.
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { FilterDropdownInput } from '../../filter-dropdown/input/FilterDropdownInput';
import type {
  FilterDropdownInputProps,
  FilterDropdownInputState,
} from '../../filter-dropdown/input/FilterDropdownInput';
import { useFilterDropdownValueContext } from '../../filter-dropdown/root/FilterDropdownRootContext';
import { mergeProps } from '../../merge-props';
import type { HTMLProps } from '../../internals/types';
import { useSelectFilterPart } from '../filter-root/SelectFilterContext';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useSelectFilterKeyDown } from '../filter-root/useSelectFilterKeyDown';

/**
 * A search field that filters the select items.
 * Requires the select to be wrapped in `Select.FilterProvider`.
 * Renders an `<input>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectInput(componentProps: SelectInput.Props): JSX.Element {
  useSelectFilterPart('Input');
  const store = useSelectRootContext();
  const value = useFilterDropdownValueContext();

  const inputProps = store.useState('inputProps');
  const navigationProps = createLiveProps(() => {
    const { onKeyDown, ...rest } = inputProps() as HTMLProps;
    return rest;
  });
  const activeItemId = store.useState('highlightedItemId');

  const handleKeyDown = useSelectFilterKeyDown(() => value() !== '');

  const mergedProps = mergeProps<FilterDropdownInputProps>(
    { onKeyDown: handleKeyDown },
    componentProps,
  );

  return (
    <FilterDropdownInput
      {...mergedProps}
      activeItemId={activeItemId()}
      navigationProps={navigationProps}
    />
  );
}

export interface SelectInputState extends FilterDropdownInputState {}
export interface SelectInputProps extends FilterDropdownInputProps {}

export namespace SelectInput {
  export type State = SelectInputState;
  export type Props = SelectInputProps;
}
