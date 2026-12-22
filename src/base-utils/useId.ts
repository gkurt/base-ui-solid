// Port of packages/utils/src/useId.ts
// Solid: `createUniqueId` replaces `React.useId` (and the React 17 global-id fallback). The id is
// fixed at setup; pass an accessor override to follow a changing `id` prop.
import { createUniqueId, type Accessor } from 'solid-js';

/**
 *
 * @example <div id={useId()()} />
 * @param {Accessor<string | undefined> | string | undefined} idOverride overrides the generated id when provided
 * @param {string | undefined} prefix prefixes the generated id when provided
 * @returns {Accessor<string | undefined>}
 */
export function useId(
  idOverride?: Accessor<IdProp> | string | false,
  prefix?: string,
): Accessor<string | undefined> {
  const generated = createUniqueId();
  const id = prefix ? `${prefix}-${generated}` : generated;
  return () => idFromProp(typeof idOverride === 'function' ? idOverride() : idOverride) ?? id;
}

/**
 * Solid: an `id` prop as Solid's JSX types it. `false` removes the attribute, so parts accept it
 * as a native element does (the props a part hands to `render` carry this type).
 */
export type IdProp = string | false | undefined;

/**
 * Solid: reads an `id` prop. `false` (no id) becomes upstream's explicitly empty id, `''`, which
 * consumers treat as "no id" rather than falling back to a generated one.
 */
export function idFromProp(id: IdProp): string | undefined {
  return id === false ? '' : id;
}
