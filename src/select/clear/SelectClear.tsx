// Port of packages/react/src/select/clear/SelectClear.tsx
import type { JSX } from '@solidjs/web';
import { FilterDropdownClear } from '../../filter-dropdown/clear/FilterDropdownClear';
import type {
  FilterDropdownClearProps,
  FilterDropdownClearState,
} from '../../filter-dropdown/clear/FilterDropdownClear';
import { useSelectFilterPart } from '../filter-root/SelectFilterContext';

/**
 * A button that clears the input text, not the selected value.
 * It's hidden from assistive technology and isn't focusable.
 * Requires the select to be wrapped in `Select.FilterProvider`.
 * Renders a `<button>` element when the input has text.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectClear(props: SelectClear.Props): JSX.Element {
  useSelectFilterPart('Clear');
  return <FilterDropdownClear {...props} />;
}

export interface SelectClearState extends FilterDropdownClearState {}
export interface SelectClearProps extends FilterDropdownClearProps {}

export namespace SelectClear {
  export type State = SelectClearState;
  export type Props = SelectClearProps;
}
