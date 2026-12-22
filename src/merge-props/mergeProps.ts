// Port of packages/react/src/merge-props/mergeProps.ts
//
// Solid: upstream copies props eagerly on every render. Solid components run once, so the merged
// props are a lazy proxy over the inputs: every read resolves through the sources, which may be
// Solid props proxies or objects with getters, and stays reactive. The merge rules are upstream's:
// - rightmost plain props win (a key that is present overwrites, even when `undefined`);
// - event handlers chain, rightmost first, and `event.preventBaseUIHandler()` skips the rest;
// - `class` values concatenate (rightmost first) and `style` objects merge;
// - props getters `(merged) => props` receive the props merged so far and replace them;
// - `ref` is not merged (last wins).
// Solid-only additions:
// - `ref` resolves untracked: Solid reads it inside the spread's own effects, and tracking state
//   there would re-run refs. `children` is tracked, like Solid's own prop getters.
// - Chained handlers keep their identity while the underlying handlers are the same, because
//   Solid re-binds a handler whenever its identity changes.
// - Boolean `aria-*` values become `"true"`/`"false"`: Solid 2.0 treats booleans as attribute
//   presence.
// - A merged proxy passed to another merge contributes its layers instead of itself, so reads
//   don't recurse through nested proxies (each `key in proxy` would walk the inner layers again).
//   The result is the same: the merge rules are associative.
import { $PROXY, getObserver, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { mergeObjects } from '../base-utils/mergeObjects';
import type { BaseUIEvent } from '../internals/types';

type PropsOf = Record<string, any>;
// Solid: inputs are untyped props objects; the result type is a parameter (upstream: an element type).
type InputProps = PropsOf | ((otherProps: any) => PropsOf) | undefined | null;

const EMPTY_PROPS = {};

// Solid: the layers of each merged proxy, so a later merge can flatten it (see the header).
const mergedLayers = new WeakMap<object, PropsOf[]>();

/* eslint-disable id-denylist */
/**
 * Merges multiple sets of props. It follows the Object.assign pattern where the rightmost object's fields overwrite
 * the conflicting ones from others. This doesn't apply to event handlers, `class` and `style` props.
 *
 * Event handlers are merged and called in right-to-left order (rightmost handler executes first, leftmost last).
 * For DOM events, the rightmost handler can prevent prior (left-positioned) handlers from executing
 * by calling `event.preventBaseUIHandler()`. For non-DOM events (custom events with primitive/object values),
 * all handlers always execute without prevention capability.
 *
 * The `class` prop is merged by concatenating classes in right-to-left order (rightmost class appears first).
 * The `style` prop is merged with rightmost styles overwriting the prior ones.
 *
 * Props can either be provided as objects or as functions that take the previous props as an argument.
 * The function will receive the merged props up to that point (going from left to right):
 * so in the case of `(obj1, obj2, fn, obj3)`, `fn` will receive the merged props of `obj1` and `obj2`.
 * The function is responsible for chaining event handlers if needed (that is, we don't run the merge logic).
 *
 * Event handlers returned by the functions are not automatically prevented when `preventBaseUIHandler` is called.
 * They must check `event.baseUIHandlerPrevented` themselves and bail out if it's true.
 *
 * @important **`ref` is not merged.**
 * @returns The merged props.
 * @public
 */
export function mergeProps<T = PropsOf>(
  a: InputProps,
  b: InputProps,
  c?: InputProps,
  d?: InputProps,
  e?: InputProps,
): T {
  return mergePropsN([a, b, c, d, e]);
}
/* eslint-enable id-denylist */

/**
 * Merges an arbitrary number of props using the same logic as {@link mergeProps}.
 * This function accepts an array of props instead of individual arguments.
 *
 * @param props Array of props to merge.
 * @returns The merged props.
 * @see mergeProps
 * @public
 */
export function mergePropsN<T = PropsOf>(props: InputProps[]): T {
  // The layers merged so far. A props getter replaces them with its result.
  let layers: PropsOf[] = [];
  for (const inputProps of props) {
    if (!inputProps) {
      continue;
    }
    if (isPropsGetter(inputProps)) {
      const previous = layers.length === 0 ? EMPTY_PROPS : createMergedProxy<PropsOf>(layers);
      // Getter-returned handlers intentionally keep their existing semantics.
      const result = inputProps(previous) ?? EMPTY_PROPS;
      layers = [];
      pushLayer(layers, result);
    } else {
      pushLayer(layers, inputProps);
    }
  }
  return createMergedProxy<T>(layers);
}

function pushLayer(layers: PropsOf[], inputProps: PropsOf) {
  const nested = mergedLayers.get(inputProps);
  if (nested) {
    layers.push(...nested);
  } else {
    layers.push(inputProps);
  }
}

// Avoids building the key list (which
// multiplies across nested merged proxies).
function hasKey(layers: PropsOf[], key: string) {
  // Untracked: live layers (e.g. state attributes) read their memo in `has`, and a presence
  // check must not subscribe whoever asks (Solid checks `'children' in props` while rendering).
  // With no observer there is nothing to subscribe, so production skips `untrack`. Development
  // still needs it: a component body that receives such props (spread from a part's `render`
  // props) checks presence at setup, which Solid's dev build reports as STRICT_READ_UNTRACKED. The
  // values stay live: they are read through `get`.
  if (getObserver() === null && process.env.NODE_ENV === 'production') {
    return someLayerHas(layers, key);
  }
  return untrack(() => someLayerHas(layers, key));
}

function someLayerHas(layers: PropsOf[], key: string) {
  for (let i = 0; i < layers.length; i += 1) {
    if (key in layers[i]) {
      return true;
    }
  }
  return false;
}

/**
 * Own string keys of a layer. Proxies (Solid props, live props) list them with `ownKeys` alone,
 * as Solid's own spread does: `Object.keys` would also ask each key's descriptor.
 */
function layerKeys(layer: PropsOf): string[] {
  if ((layer as any)[$PROXY] === undefined) {
    return Object.keys(layer);
  }
  const keys = Reflect.ownKeys(layer);
  const result: string[] = [];
  for (let i = 0; i < keys.length; i += 1) {
    if (typeof keys[i] === 'string') {
      result.push(keys[i] as string);
    }
  }
  return result;
}

function createMergedProxy<T>(layers: PropsOf[]): T {
  const handlerCache = new Map<string, { handlers: Function[]; fn: Function }>();

  const keys = () => {
    if (layers.length === 1) {
      return layerKeys(layers[0]);
    }
    const set = new Set<string>();
    for (const layer of layers) {
      for (const key of layerKeys(layer)) {
        set.add(key);
      }
    }
    return [...set];
  };

  const read = (key: string): unknown => {
    switch (key) {
      case 'style': {
        let style: any;
        for (const layer of layers) {
          if ('style' in layer) {
            style = mergeStyles(style, layer.style);
          }
        }
        return style;
      }
      case 'class': {
        let className: any;
        for (const layer of layers) {
          if ('class' in layer) {
            className = mergeClassNames(className, layer.class);
          }
        }
        return className;
      }
      case 'children':
        // Tracked, like Solid's own prop getters: the insert that renders the children owns the
        // tracking scope, so a lone reactive child (`{label()}`, `{cond() ? <X /> : null}`) updates.
        return lastValue(layers, key);
      case 'ref': {
        return untrack(() => lastValue(layers, key));
      }
      default: {
        if (isEventHandlerKey(key)) {
          return readEventHandler(layers, key, handlerCache);
        }
        const value = lastValue(layers, key);
        if (typeof value === 'boolean' && key.startsWith('aria-')) {
          return String(value);
        }
        return value;
      }
    }
  };

  const proxy: any = new Proxy(
    {},
    {
      get(_, key) {
        if (key === $PROXY) {
          return proxy;
        }
        if (typeof key === 'symbol') {
          return undefined;
        }
        return read(key);
      },
      has(_, key) {
        if (key === $PROXY) {
          return true;
        }
        return typeof key === 'string' && hasKey(layers, key);
      },
      ownKeys: () => keys(),
      getOwnPropertyDescriptor(_, key) {
        if (typeof key === 'symbol' || !hasKey(layers, key)) {
          return undefined;
        }
        return { configurable: true, enumerable: true, get: () => read(key) };
      },
      set: () => true,
    },
  );
  mergedLayers.set(proxy, layers);
  return proxy as T;
}

function lastValue(layers: PropsOf[], key: string) {
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    if (key in layers[i]) {
      return layers[i][key];
    }
  }
  return undefined;
}

function readEventHandler(
  layers: PropsOf[],
  key: string,
  cache: Map<string, { handlers: Function[]; fn: Function }>,
) {
  const handlers: Function[] = [];
  for (const layer of layers) {
    const handler = layer[key];
    if (typeof handler === 'function') {
      handlers.push(handler);
    } else if (Array.isArray(handler) && typeof handler[0] === 'function') {
      // Solid's bound handler form: [fn, data].
      const [fn, data] = handler;
      handlers.push((event: unknown) => fn(data, event));
    }
  }
  if (handlers.length === 0) {
    return undefined;
  }

  const cached = cache.get(key);
  if (
    cached &&
    cached.handlers.length === handlers.length &&
    cached.handlers.every((handler, index) => handler === handlers[index])
  ) {
    return cached.fn;
  }

  let fn: Function | undefined;
  for (const handler of handlers) {
    fn = wrapEventHandler(handler, fn);
  }
  cache.set(key, { handlers, fn: fn! });
  return fn;
}

function mergeStyles(a: any, b: any) {
  // Solid: `false` removes the attribute; it merges as no style.
  if (a === false) {
    a = undefined;
  }
  if (b === false) {
    b = undefined;
  }
  if (typeof a === 'string' || typeof b === 'string') {
    if (a == null) {
      return b;
    }
    if (b == null) {
      return a;
    }
    // Solid: either side may be a CSS string.
    return `${styleToString(a)};${styleToString(b)}`;
  }
  return mergeObjects(a as JSX.CSSProperties | undefined, b as JSX.CSSProperties | undefined);
}

function styleToString(style: string | Record<string, unknown>) {
  if (typeof style === 'string') {
    return style;
  }
  return Object.entries(style)
    .map(([property, value]) => `${property}:${value}`)
    .join(';');
}

function isEventHandlerKey(key: string) {
  // Only event props (on followed by an uppercase ASCII letter) need a wrapper.
  if (!key.startsWith('on')) {
    return false;
  }

  const code = key.charCodeAt(2);
  return code >= 65 /* A */ && code <= 90 /* Z */;
}

function isPropsGetter(inputProps: InputProps): inputProps is (props: any) => PropsOf {
  return typeof inputProps === 'function';
}

function wrapEventHandler(handler: Function | undefined, previousHandler?: Function) {
  if (!handler) {
    return previousHandler;
  }

  return (...args: unknown[]) => {
    const event = args[0];
    const baseUIEvent = isDomEvent(event) ? makeEventPreventable(event as BaseUIEvent<Event>) : null;

    const result = handler(...args);
    if (previousHandler && !baseUIEvent?.baseUIHandlerPrevented) {
      previousHandler(...args);
    }
    return result;
  };
}

export function makeEventPreventable<T extends Event>(event: BaseUIEvent<T>) {
  event.preventBaseUIHandler = () => {
    (event.baseUIHandlerPrevented as boolean) = true;
  };

  return event;
}

/**
 * Solid: `class` accepts strings, arrays and objects. Strings concatenate as upstream; other
 * values nest in an array (rightmost first).
 */
export function mergeClassNames(ourClassName: any, theirClassName: any) {
  if (theirClassName) {
    if (ourClassName) {
      if (typeof ourClassName === 'string' && typeof theirClassName === 'string') {
        // eslint-disable-next-line prefer-template
        return theirClassName + ' ' + ourClassName;
      }
      return [theirClassName, ourClassName];
    }

    return theirClassName;
  }

  return ourClassName;
}

function isDomEvent(event: unknown): event is Event {
  return typeof Event !== 'undefined' && event instanceof Event;
}
