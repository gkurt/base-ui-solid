// Port of packages/react/src/menu/filter-provider/MenuFilterProviderContext.ts
//
// Solid: `Menu.FilterProvider` and the filterable roots are not ported yet, so nothing provides
// this context and `Menu.Root` / `Menu.SubmenuRoot` always take their plain path. The root types
// are restated as components (upstream: `typeof MenuFilterRoot`, `typeof MenuFilterSubmenuRoot`),
// and the options as a plain object (upstream: `MenuFilterProviderOptions`).
import { createContext } from 'solid-js';
import type { JSX } from '@solidjs/web';

/**
 * What `Menu.FilterProvider` hands to the root directly inside it: the filterable root
 * implementations (the provider is their only importer) and the filter props.
 */
export interface MenuFilterProviderContext {
  Root: (props: any) => JSX.Element;
  SubmenuRoot: (props: any) => JSX.Element;
  options: Record<string, unknown>;
}

/**
 * Non-null only directly below a provider. The root that consumes it resets it, so a plain
 * `Menu.SubmenuRoot` inside a filterable menu stays plain.
 */
export const MenuFilterProviderContext = createContext<MenuFilterProviderContext | null>(null);
