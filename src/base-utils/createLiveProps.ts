// Solid-only: no upstream counterpart (see PORTING.md).
// Upstream rebuilds props objects on every render, so their key set can change. Solid props must
// stay one live object: this proxy follows `compute` (a memo), keys included, so upstream's
// "a present key overrides props merged to its left" rule still holds in `mergeProps`.
import { $PROXY, createMemo } from 'solid-js';

export function createLiveProps<T extends object>(
  compute: () => T,
  options?: { equals?: (prev: T, next: T) => boolean },
): T {
  const current = createMemo(compute, options);
  const proxy: any = new Proxy(
    {},
    {
      get(_, key) {
        if (key === $PROXY) {
          return proxy;
        }
        return typeof key === 'string' ? (current() as any)[key] : undefined;
      },
      has(_, key) {
        return key === $PROXY || (typeof key === 'string' && key in current());
      },
      ownKeys: () => Object.keys(current()),
      getOwnPropertyDescriptor(_, key) {
        if (typeof key !== 'string' || !(key in current())) {
          return undefined;
        }
        return { configurable: true, enumerable: true, get: () => (current() as any)[key] };
      },
    },
  );
  return proxy as T;
}

/**
 * Whether two flat records hold the same keys and values. For `createLiveProps` results made of
 * plain data (such as state attributes), so an equal result doesn't re-run the readers.
 */
export function shallowEqualRecords(prev: object, next: object): boolean {
  if (prev === next) {
    return true;
  }
  const prevKeys = Object.keys(prev);
  if (prevKeys.length !== Object.keys(next).length) {
    return false;
  }
  for (let i = 0; i < prevKeys.length; i += 1) {
    const key = prevKeys[i];
    if (
      !Object.prototype.hasOwnProperty.call(next, key) ||
      !Object.is((prev as Record<string, unknown>)[key], (next as Record<string, unknown>)[key])
    ) {
      return false;
    }
  }
  return true;
}
