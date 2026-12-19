// Port of packages/react/src/select/filter-provider/SelectFilterProviderContext.ts
// Solid: the context defaults to `null` (see PORTING.md); `options` is a getter object over the
// provider's props.
import { createContext } from 'solid-js';
import type { SelectFilterRoot } from '../filter-root/SelectFilterRoot';
import type { SelectFilterProviderOptions } from './SelectFilterProviderOptions';

/**
 * What `Select.FilterProvider` hands to the root directly inside it: the filterable root
 * implementation (the provider is its only importer) and the filter props.
 */
export interface SelectFilterProviderContext {
  Root: typeof SelectFilterRoot;
  options: SelectFilterProviderOptions;
}

/** Non-null only directly below a provider. The root that consumes it resets it. */
export const SelectFilterProviderContext = createContext<SelectFilterProviderContext | null>(
  null,
);
