// Port of packages/react/src/select/filter-provider/SelectFilterProvider.tsx
// Solid: the context value is a static object; `options` reads the props through getters.
import type { JSX } from '@solidjs/web';
import { SelectFilterRoot } from '../filter-root/SelectFilterRoot';
import type { SelectFilterProviderOptions } from './SelectFilterProviderOptions';
import { SelectFilterProviderContext } from './SelectFilterProviderContext';
import type { FilterDropdownRoot } from '../../filter-dropdown/root/FilterDropdownRootContext';

/**
 * Enables filtering for the select it wraps. Add `Select.Input` to the popup and place its items
 * in `Select.List`.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectFilterProvider(props: SelectFilterProvider.Props): JSX.Element {
  const contextValue: SelectFilterProviderContext = {
    Root: SelectFilterRoot,
    options: {
      get filter() {
        return props.filter;
      },
      get value() {
        return props.value;
      },
      get defaultValue() {
        return props.defaultValue;
      },
      get onValueChange() {
        return props.onValueChange;
      },
      get autoHighlight() {
        return props.autoHighlight;
      },
      get locale() {
        return props.locale;
      },
    },
  };

  return (
    <SelectFilterProviderContext value={contextValue}>{props.children}</SelectFilterProviderContext>
  );
}

export interface SelectFilterProviderState {}

export interface SelectFilterProviderProps extends SelectFilterProviderOptions {
  /**
   * The `<Select.Root>` to make filterable.
   */
  children?: JSX.Element;
}

export type SelectFilterProviderChangeEventReason = FilterDropdownRoot.ChangeEventReason;
export type SelectFilterProviderChangeEventDetails = FilterDropdownRoot.ChangeEventDetails & {
  /**
   * When `reason` is `input-clear` in multiple mode, indicates whether an item press caused the
   * clear.
   */
  isItemPress?: boolean | undefined;
};

export namespace SelectFilterProvider {
  export type State = SelectFilterProviderState;
  export type Props = SelectFilterProviderProps;
  export type ChangeEventReason = SelectFilterProviderChangeEventReason;
  export type ChangeEventDetails = SelectFilterProviderChangeEventDetails;
}
