// Port of packages/react/src/select/filter-root/SelectFilterContext.ts
// Solid:
// - The filter parts (`SelectFilterPopup`, `SelectFilterList`, `SelectFilterGroup`,
//   `SelectFilterItem`) are not ported yet: they build on `filter-dropdown/**`. Until then the
//   implementation's parts are typed as plain components, and no provider ever sets the context, so
//   a select always renders its plain parts.
// - Contexts without a real default are `createContext<T | null>(null)` (see PORTING.md).
import { createContext, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import type { HTMLProps } from '../../internals/types';
import { SelectRootContext } from '../root/SelectRootContext';

type FilterPart = (props: any) => JSX.Element;

/**
 * The filter implementation that the filterable root hands to the parts below it. Only the root
 * that `Select.FilterProvider` renders imports it, so a plain select never bundles it.
 */
export interface SelectFilterImpl {
  Popup: FilterPart;
  List: FilterPart;
  Group: FilterPart;
  Item: FilterPart;
  /** The props the filter adds to the trigger. */
  useTriggerProps: () => HTMLProps;
}

/** Static below a filter root: the implementation never changes, so subscribers never re-render. */
export const SelectFilterImplContext = createContext<SelectFilterImpl | null>(null);

/** The filter implementation when the select is filterable, otherwise `null`. */
export function useSelectFilterImpl(): SelectFilterImpl | null {
  const impl = useContext(SelectFilterImplContext);
  // A plain select nested inside a filterable one keeps its own parts.
  return useContext(SelectRootContext)?.context.filterable ? impl : null;
}

/** Throws when a filter part renders in a select that isn't wrapped in `Select.FilterProvider`. */
export function useSelectFilterPart(part: string) {
  if (useSelectFilterImpl() === null) {
    throw new Error(
      `<Select.${part}> must be placed in a select wrapped in <Select.FilterProvider>. ` +
        'It reads the filter query and the matching items from the provider, which a plain ' +
        'select does not have. Wrap the <Select.Root> it belongs to in <Select.FilterProvider>. ' +
        'See https://base-ui.com/react/components/select#filtering',
    );
  }
}

/** The hook a plain select's trigger calls in place of the injected one. */
export function useUnfilteredTriggerProps(): HTMLProps {
  return EMPTY_OBJECT as HTMLProps;
}

export interface SelectFilterNavigationContext {
  /** Whether the trigger was last pressed by a screen reader. */
  virtualPressRef: { current: boolean };
}

// The engine's own context check fires first when a part renders outside the provider.
export const SelectFilterNavigationContext = createContext<SelectFilterNavigationContext>({
  virtualPressRef: { current: false },
});

export function useSelectFilterNavigationContext(): SelectFilterNavigationContext {
  return useContext(SelectFilterNavigationContext);
}
