import { $PROXY } from 'solid-js';

/**
 * A source can be a props object (possibly a Solid props proxy with getters)
 * or a function returning one, for sources whose key set changes over time.
 */
export type PropsSource = Record<string, any> | (() => Record<string, any> | undefined) | undefined | null | false;

export interface BaseUIEvent {
  /** Skips Base UI's own handler for this event (call it from your handler). */
  preventBaseUIHandler(): void;
}

const isHandlerKey = (key: string) =>
  key.length > 2 && key[0] === 'o' && key[1] === 'n' && key.charCodeAt(2) >= 65 && key.charCodeAt(2) <= 90;

function resolve(source: PropsSource): Record<string, any> | undefined {
  if (!source) return undefined;
  return typeof source === 'function' ? source() ?? undefined : source;
}

function callHandler(handler: any, event: Event) {
  if (typeof handler === 'function') return handler(event);
  // Solid's bound handler form: [fn, data]
  if (Array.isArray(handler) && typeof handler[0] === 'function') return handler[0](handler[1], event);
}

function mergeStyle(a: any, b: any) {
  if (a == null) return b;
  if (b == null) return a;
  if (typeof a === 'string' || typeof b === 'string') {
    const toStr = (s: any) =>
      typeof s === 'string' ? s : Object.entries(s).map(([k, v]) => `${k}:${v}`).join(';');
    return `${toStr(a)};${toStr(b)}`;
  }
  return { ...a, ...b };
}

/**
 * Reactive props merge with Base UI semantics:
 * - later sources win for plain props;
 * - event handlers are chained, the last source runs first, and it can call
 *   `event.preventBaseUIHandler()` to skip the handlers of earlier (internal) sources;
 * - `class` is concatenated, `style` and `classList` are merged, `ref`s are all called.
 *
 * The result is a proxy that Solid treats like its own props proxies, so keys can come and go.
 */
export function mergeProps<T = Record<string, any>>(...sources: PropsSource[]): T {
  const getValue = (key: string | symbol): any => {
    if (key === $PROXY) return proxy;
    if (typeof key === 'symbol') return undefined;
    const resolved = sources.map(resolve).filter(Boolean) as Record<string, any>[];
    if (key === 'ref') {
      const refs = resolved.filter((s) => 'ref' in s).map((s) => s.ref).filter((r) => typeof r === 'function');
      if (refs.length === 0) return undefined;
      if (refs.length === 1) return refs[0];
      return (el: Element) => refs.forEach((r) => r(el));
    }
    if (key === 'children') {
      for (let i = resolved.length - 1; i >= 0; i--) if ('children' in resolved[i]) return resolved[i].children;
      return undefined;
    }
    if (key === 'class') {
      const parts = resolved.map((s) => s.class).filter((c) => typeof c === 'string' && c.length > 0);
      return parts.length ? parts.join(' ') : undefined;
    }
    if (key === 'style') {
      return resolved.reduce<any>((acc, s) => ('style' in s ? mergeStyle(acc, s.style) : acc), undefined);
    }
    if (key === 'classList') {
      return resolved.reduce<any>((acc, s) => (s.classList ? { ...acc, ...s.classList } : acc), undefined);
    }
    if (isHandlerKey(key)) {
      const handlers = resolved.map((s) => s[key]).filter((h) => h != null);
      if (handlers.length === 0) return undefined;
      if (handlers.length === 1) return handlers[0];
      return (event: Event & Partial<BaseUIEvent>) => {
        let prevented = false;
        const previous = event.preventBaseUIHandler;
        event.preventBaseUIHandler = () => {
          prevented = true;
        };
        try {
          for (let i = handlers.length - 1; i >= 0; i--) {
            callHandler(handlers[i], event);
            if (prevented) break;
          }
        } finally {
          event.preventBaseUIHandler = previous as any;
        }
      };
    }
    for (let i = resolved.length - 1; i >= 0; i--) {
      const v = resolved[i][key];
      if (v !== undefined) return v;
    }
    return undefined;
  };

  const keys = () => {
    const set = new Set<string>();
    for (const s of sources) {
      const r = resolve(s);
      if (r) for (const k of Object.keys(r)) set.add(k);
    }
    return [...set];
  };

  const proxy: any = new Proxy(
    {},
    {
      get: (_, key) => getValue(key),
      has: (_, key) => (key === $PROXY ? true : keys().includes(key as string)),
      ownKeys: () => keys(),
      getOwnPropertyDescriptor: (_, key) => ({
        configurable: true,
        enumerable: true,
        get: () => getValue(key),
      }),
      set: () => true,
    },
  );
  return proxy as T;
}
