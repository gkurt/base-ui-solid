// Solid-only: no upstream counterpart.
//
// Upstream merges an element's props from several layers (`mergeProps`) and spreads the result.
// In Solid that is slow on mount: `spread` walks the merged layers key by key, and a JSX element
// with any `{...spread}` compiles all of its attributes into that spread. A component can instead
// bind its own attributes directly in JSX and spread only the user's other props, through these
// helpers. It keeps the merged path for the cases where the merge decides the outcome:
// - props passed through a spread at the call site (their key set can change);
// - a user prop that sets an attribute the component binds itself (the merge decides which wins).
import { $PROXY, isStatic, untrack } from 'solid-js';
import { spread } from '@solidjs/web';
import { makeEventPreventable, mergeProps } from '../merge-props';
import { canRenderDirectly } from './ssr';
import type { BaseUIEvent } from '../internals/types';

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
 * directly, or `undefined` when the props must go through the merged path, which is also the case
 * on the server and while hydrating (`utils/ssr.ts`).
 */
export function getOtherPropKeys(
  props: object,
  directProps: DirectProps,
): string[] | undefined {
  if (!canRenderDirectly() || (props as any)[$PROXY]) {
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
  if (otherKeys.length === 0) {
    return;
  }
  // The user's own listeners get `event.preventBaseUIHandler()`, as `mergeProps` gives every
  // handler it merges; calling it on a raw listener would throw.
  const source = otherKeys.some(isEventHandlerKey) ? mergeProps(props, undefined) : props;
  spread(element, [source], true, directProps.skip);
}

function isEventHandlerKey(key: string) {
  const code = key.charCodeAt(2);
  return key.startsWith('on') && code >= 65 /* A */ && code <= 90 /* Z */;
}

/** Boolean `aria-*` values become `"true"`/`"false"`, as `mergeProps` writes them. */
export function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

/**
 * Chains the user's handler for `key` with the component's own, in `mergeProps` order: the
 * user's runs first and `event.preventBaseUIHandler()` skips the rest.
 */
export function chainHandlers<E extends Event>(
  props: object,
  key: string,
  ...own: Array<((event: any) => void) | undefined>
): (event: E) => void {
  return (event) => {
    const baseUIEvent = makeEventPreventable(event as BaseUIEvent<E>);
    (props as Record<string, any>)[key]?.(baseUIEvent);
    for (let i = 0; i < own.length; i += 1) {
      if (baseUIEvent.baseUIHandlerPrevented) {
        return;
      }
      own[i]?.(baseUIEvent);
    }
  };
}

/** Whether a component renders its default element (no `render` prop). */
export function isDefaultRender(props: { render?: unknown }) {
  return isStatic(props, 'render') && untrack(() => props.render) === undefined;
}
