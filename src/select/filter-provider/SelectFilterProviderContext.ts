// Port of packages/react/src/select/filter-provider/SelectFilterProviderContext.ts
// Solid: `SelectFilterRoot` and `SelectFilterProviderOptions` are not ported yet (they build on
// `filter-dropdown/**`), so the root is typed as a plain component and the options loosely. No
// provider sets the context yet.
import { createContext } from 'solid-js';
import type { JSX } from '@solidjs/web';

/**
 * What `Select.FilterProvider` hands to the root directly inside it: the filterable root
 * implementation (the provider is its only importer) and the filter props.
 */
export interface SelectFilterProviderContext {
  Root: (props: any) => JSX.Element;
  options: Record<string, unknown>;
}

/** Non-null only directly below a provider. The root that consumes it resets it. */
export const SelectFilterProviderContext = createContext<SelectFilterProviderContext | null>(
  null,
);
