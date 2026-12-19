// Port of packages/react/src/select/filter-root/SelectFilterRoot.tsx
// Solid: the root's props are split with `omit`; the filter options are read through getters.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { SelectRootInternal } from '../root/SelectRoot';
import type { SelectRoot } from '../root/SelectRoot';
import type { SelectFilterProviderOptions } from '../filter-provider/SelectFilterProviderOptions';
import { SelectFilterProviderContext } from '../filter-provider/SelectFilterProviderContext';
import { SelectFilterDropdown } from './SelectFilterDropdown';

/**
 * The filterable implementation of `Select.Root`, rendered in its place when the root sits inside
 * `Select.FilterProvider`. Reached through the provider only, so a plain select never bundles it.
 *
 * @internal
 */
export function SelectFilterRoot<Value, Multiple extends boolean | undefined = false>(
  props: SelectFilterRoot.Props<Value, Multiple>,
): JSX.Element {
  const otherProps = omit(props, 'children', 'filterOptions');
  const autoHighlight = () => props.filterOptions.autoHighlight ?? false;

  return (
    // The root consumes its provider so a plain select nested inside doesn't inherit it.
    <SelectFilterProviderContext value={null}>
      <SelectRootInternal
        {...(otherProps as SelectRoot.Props<Value, Multiple>)}
        filterable
        allowEscape={!autoHighlight()}
        resetOnPointerLeave={autoHighlight() !== 'always'}
      >
        <SelectFilterDropdown {...props.filterOptions}>{props.children}</SelectFilterDropdown>
      </SelectRootInternal>
    </SelectFilterProviderContext>
  );
}

export interface SelectFilterRootProps<
  Value,
  Multiple extends boolean | undefined = false,
> extends SelectRoot.Props<Value, Multiple> {
  /** The props of `Select.FilterProvider`, kept apart since the query's `value` would clash. */
  filterOptions: SelectFilterProviderOptions;
}

export namespace SelectFilterRoot {
  export type Props<Value, Multiple extends boolean | undefined = false> = SelectFilterRootProps<
    Value,
    Multiple
  >;
}
