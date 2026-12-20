// Solid-only: port of `useFloating` from `@floating-ui/react-dom` (v2), which has no Solid build.
// Upstream's `positioning/useFloating.ts` imports it as `usePosition`; this file stands in for that
// import, on top of `@floating-ui/dom`'s `computePosition`. The option and return types are restated
// in `../types.ts` (`UsePositionOptions`, `UsePositionFloatingReturn`).
//
// Solid:
// - Runs once. `options` is read lazily, so pass getters for values that change.
// - The result is an object with getters (`x`, `y`, `placement`, `strategy`, `middlewareData`,
//   `isPositioned`, `floatingStyles`, `elements.*`); `update` and `refs` are stable.
// - react-dom keeps the middleware array in state and swaps it only when it is not `deepEqual` to
//   the previous one, so that a new array built on every render doesn't recompute the position.
//   Solid builds it once per change of its reactive inputs, so the effect below just tracks it.
// - react-dom's `update` changes identity with its config and closes over it; here it is stable and
//   reads the latest config when it runs. The effect tracks the config instead.
// - `ReactDOM.flushSync(() => setData(data))` becomes `setData(data); flush()`.
import { computePosition } from '@floating-ui/dom';
import type { ComputePositionConfig, ComputePositionReturn } from '@floating-ui/dom';
import { createEffect, createSignal, flush, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../../base-utils/signal';
import type { ReferenceType, UsePositionFloatingReturn, UsePositionOptions } from '../types';

type Data = ComputePositionReturn & { isPositioned: boolean };

/**
 * Provides data to position a floating element.
 * @see https://floating-ui.com/docs/useFloating
 */
export function useFloating<RT extends ReferenceType = ReferenceType>(
  options: UsePositionOptions = {},
): UsePositionFloatingReturn<RT> {
  const placement = () => options.placement ?? 'bottom';
  const strategy = () => options.strategy ?? 'absolute';
  const transform = () => options.transform ?? true;

  const initialData: Data = untrack(() => ({
    x: 0,
    y: 0,
    strategy: strategy(),
    placement: placement(),
    middlewareData: {},
    isPositioned: false,
  }));
  let dataRef: Data = initialData;
  // Solid: react-dom clears `isPositioned` from a layout effect once `open` is `false`. As an
  // effect, the write landed a flush after `open`, so readers of both ran twice per close
  // (EFFECT_RELAY_TEAR). The data is a writable derived signal instead: it recomputes when `open`
  // changes and applies the same reset, and `computePosition` results write it as before.
  const [data, setData] = createSignal<Data>(
    (prev) => {
      const current = prev ?? initialData;
      if (options.open === false && current.isPositioned) {
        dataRef = { ...current, isPositioned: false };
        return dataRef;
      }
      return current;
    },
    { ownedWrite: true },
  );

  const [_reference, _setReference] = signal<RT | null>(null);
  const [_floating, _setFloating] = signal<HTMLElement | null>(null);

  const referenceRef: { current: RT | null } = { current: null };
  const floatingRef: { current: HTMLElement | null } = { current: null };

  const setReference = (node: RT | null) => {
    if (node !== referenceRef.current) {
      referenceRef.current = node;
      _setReference(() => node);
    }
  };

  const setFloating = (node: HTMLElement | null) => {
    if (node !== floatingRef.current) {
      floatingRef.current = node;
      _setFloating(() => node);
    }
  };

  const referenceEl = () => (options.elements?.reference as RT | null | undefined) || _reference();
  const floatingEl = () => options.elements?.floating || _floating();

  let isMounted = true;
  onCleanup(() => {
    isMounted = false;
  });

  const update = () => {
    if (!referenceRef.current || !floatingRef.current) {
      return;
    }

    // Solid: read the latest config (see the file header).
    const config: Partial<ComputePositionConfig> = untrack(() => ({
      placement: placement(),
      strategy: strategy(),
      middleware: options.middleware ?? [],
    }));
    const platform = untrack(() => options.platform);
    if (platform) {
      config.platform = platform;
    }

    computePosition(referenceRef.current, floatingRef.current, config).then((nextData) => {
      const fullData = {
        ...nextData,
        // The floating element's position may be recomputed while it's closed
        // but still mounted (such as when transitioning out). To ensure
        // `isPositioned` will be `false` initially on the next open, avoid
        // setting it to `true` when `open === false` (must be specified).
        isPositioned: untrack(() => options.open) !== false,
      };
      if (isMounted && !deepEqual(dataRef, fullData)) {
        dataRef = fullData;
        setData(fullData);
        flush();
      }
    });
  };

  createEffect(
    () => ({
      reference: referenceEl(),
      floating: floatingEl(),
      hasWhileElementsMounted: !!options.whileElementsMounted,
      // `update`'s dependencies in react-dom.
      placement: placement(),
      strategy: strategy(),
      middleware: options.middleware,
      platform: options.platform,
    }),
    ({ reference, floating }) => {
      if (reference) {
        referenceRef.current = reference;
      }
      if (floating) {
        floatingRef.current = floating;
      }

      if (reference && floating) {
        const whileElementsMounted = untrack(() => options.whileElementsMounted);
        if (whileElementsMounted) {
          return whileElementsMounted(reference, floating, update);
        }
        update();
      }
      return undefined;
    },
  );

  const refs = {
    reference: referenceRef,
    floating: floatingRef,
    setReference,
    setFloating,
  };

  const elements = {
    get reference() {
      return referenceEl();
    },
    get floating() {
      return floatingEl();
    },
  };

  const floatingStyles = (): JSX.CSSProperties => {
    const initialStyles: JSX.CSSProperties = {
      position: strategy(),
      left: '0',
      top: '0',
    };

    const floating = elements.floating;
    if (!floating) {
      return initialStyles;
    }

    const x = roundByDPR(floating, data().x);
    const y = roundByDPR(floating, data().y);

    if (transform()) {
      return {
        ...initialStyles,
        transform: `translate(${x}px, ${y}px)`,
        ...(getDPR(floating) >= 1.5 && { 'will-change': 'transform' }),
      };
    }

    return {
      position: strategy(),
      left: `${x}px`,
      top: `${y}px`,
    };
  };

  return {
    get x() {
      return data().x;
    },
    get y() {
      return data().y;
    },
    get strategy() {
      return data().strategy;
    },
    get placement() {
      return data().placement;
    },
    get middlewareData() {
      return data().middlewareData;
    },
    get isPositioned() {
      return data().isPositioned;
    },
    update,
    refs,
    elements,
    get floatingStyles() {
      return floatingStyles();
    },
  };
}

function getDPR(element: Element): number {
  if (typeof window === 'undefined') {
    return 1;
  }
  const win = element.ownerDocument.defaultView || window;
  return win.devicePixelRatio || 1;
}

function roundByDPR(element: Element, value: number) {
  const dpr = getDPR(element);
  return Math.round(value * dpr) / dpr;
}

function deepEqual(a: any, b: any): boolean {
  if (a === b) {
    return true;
  }
  if (typeof a !== typeof b) {
    return false;
  }
  if (typeof a === 'function' && a.toString() === b.toString()) {
    return true;
  }

  let length: number;
  let i: number;
  let keys: string[];

  if (a && b && typeof a === 'object') {
    if (Array.isArray(a)) {
      length = a.length;
      if (length !== b.length) {
        return false;
      }
      for (i = length; i-- !== 0; ) {
        if (!deepEqual(a[i], b[i])) {
          return false;
        }
      }
      return true;
    }

    keys = Object.keys(a);
    length = keys.length;
    if (length !== Object.keys(b).length) {
      return false;
    }

    for (i = length; i-- !== 0; ) {
      if (!{}.hasOwnProperty.call(b, keys[i])) {
        return false;
      }
    }

    for (i = length; i-- !== 0; ) {
      const key = keys[i];
      if (!deepEqual(a[key], b[key])) {
        return false;
      }
    }

    return true;
  }

  // eslint-disable-next-line no-self-compare
  return a !== a && b !== b;
}
