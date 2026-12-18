// Solid-only: no upstream counterpart (see PORTING.md).
// Upstream rebuilds props objects on every render, so their key set can change. Solid props must
// stay one live object: this proxy follows `compute` (a memo), keys included, so upstream's
// "a present key overrides props merged to its left" rule still holds in `mergeProps`.
import { $PROXY, createMemo } from 'solid-js';

export function createLiveProps<T extends object>(compute: () => T): T {
  const current = createMemo(compute);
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
