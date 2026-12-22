// Port of packages/react/src/internals/useBaseUiId.ts
// Solid: `idOverride` may be an accessor (to follow an `id` prop); the result is an accessor.
import type { Accessor } from 'solid-js';
import { useId, type IdProp } from '../base-utils/useId';

/**
 * Wraps `useId` and prefixes generated `id`s with `base-ui-`
 * @param {Accessor<string | undefined> | string | undefined} idOverride overrides the generated id when provided
 * @returns {Accessor<string | undefined>}
 */
export function useBaseUiId(
  idOverride?: Accessor<IdProp> | string | false,
): Accessor<string | undefined> {
  return useId(idOverride, 'base-ui');
}
