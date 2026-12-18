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
  idOverride?: Accessor<string | undefined> | string,
  prefix?: string,
): Accessor<string | undefined> {
  const generated = createUniqueId();
  const id = prefix ? `${prefix}-${generated}` : generated;
  return () => (typeof idOverride === 'function' ? idOverride() : idOverride) ?? id;
}
