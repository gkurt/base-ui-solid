// Solid-only: no upstream counterpart.
//
// Upstream merges an element's props from several layers (`mergeProps`) and spreads the result.
// In Solid that is slow on mount: `spread` walks the merged layers key by key, and a JSX element
// with any `{...spread}` compiles all of its attributes into that spread. A component can instead
// bind its own attributes directly in JSX and spread only the user's other props, through these
// helpers. It keeps the merged path for the cases where the merge decides the outcome:
// - props passed through a spread at the call site (their key set can change);
// - a user prop that sets an attribute the component binds itself (the merge decides which wins).
import { $PROXY } from 'solid-js';
import { spread } from '@solidjs/web';

export interface DirectProps {
  /** The props the component reads itself: they are never spread on the element. */
  consumed: ReadonlySet<string>;
  /** The attributes the component binds itself in JSX. */
  bound: ReadonlySet<string>;
  /** `spread`'s skip predicate for `consumed`. */
  skip: (key: string) => boolean;
}

export function createDirectProps(consumed: string[], bound: string[]): DirectProps {
  const consumedSet = new Set(consumed);
  return {
    consumed: consumedSet,
    bound: new Set(bound),
    skip: (key) => consumedSet.has(key),
  };
}

/**
 * Returns the user's other prop names when the element can be rendered with its attributes bound
 * directly, or `undefined` when the props must go through the merged path.
 */
export function getOtherPropKeys(
  props: object,
  directProps: DirectProps,
): string[] | undefined {
  if ((props as any)[$PROXY]) {
    return undefined;
  }
  const keys = Object.keys(props).filter((key) => !directProps.consumed.has(key));
  return keys.some((key) => directProps.bound.has(key)) ? undefined : keys;
}

/**
 * Spreads the user's other props (those `getOtherPropKeys` returned) on an element rendered with
 * its attributes bound directly. Children are not spread: the component renders them.
 */
export function spreadOtherProps(
  element: Element,
  props: object,
  otherKeys: string[],
  directProps: DirectProps,
) {
  if (otherKeys.length > 0) {
    spread(element, [props], true, directProps.skip);
  }
}
