// Port of packages/react/src/unstable-use-media-query/index.ts
import { createEffect, createMemo, type Accessor } from 'solid-js';
import { isServer } from '@solidjs/web';
import { addEventListener } from '../base-utils/addEventListener';
import { signal } from '../base-utils/signal';
import { useIsHydrating } from '../utils/useIsHydrating';

/**
 * Solid:
 * - The hook runs once, so it returns an accessor (upstream: the boolean of the current render).
 *   `query` may be an accessor and `options` are read lazily, so either can change.
 * - `useSyncExternalStore` becomes a version signal bumped by the `change` listener. The server
 *   snapshot is used on the server and while hydrating (`useIsHydrating`).
 */
export function useMediaQuery(
  query: string | Accessor<string>,
  options: useMediaQuery.Options,
): Accessor<boolean> {
  // Wait for jsdom to support the match media feature.
  // All the browsers Base UI support have this built-in.
  // This defensive check is here for simplicity.
  // Most of the time, the match media logic isn't central to people's tests.
  const supportMatchMedia =
    typeof window !== 'undefined' && typeof window.matchMedia !== 'undefined';

  const resolvedQuery = () =>
    (typeof query === 'function' ? query() : query).replace(/^@media( ?)/m, '');

  const defaultMatches = () => options.defaultMatches ?? false;
  const matchMedia = () =>
    options.matchMedia === undefined
      ? supportMatchMedia
        ? window.matchMedia
        : null
      : options.matchMedia;
  const ssrMatchMedia = () => options.ssrMatchMedia ?? null;
  const noSsr = () => options.noSsr ?? false;

  // The value the server renders: a hydrating client renders it too, then switches to the live
  // value, as upstream's `useSyncExternalStore` server snapshot does.
  const serverSnapshot = () => {
    const matchMediaValue = matchMedia();
    if (noSsr() && matchMediaValue) {
      return matchMediaValue(resolvedQuery()).matches;
    }
    const ssrMatchMediaValue = ssrMatchMedia();
    if (ssrMatchMediaValue !== null) {
      return ssrMatchMediaValue(resolvedQuery()).matches;
    }
    return defaultMatches();
  };

  // Solid: the same memos and effect on the server and the client, so the owners (and the
  // hydration keys counted from them) match.
  const isHydrating = useIsHydrating();

  const mediaQueryList = createMemo(() => {
    const matchMediaValue = isServer ? null : matchMedia();
    if (matchMediaValue == null) {
      return null;
    }
    return matchMediaValue(resolvedQuery());
  });

  const [version, setVersion] = signal(0);

  createEffect(mediaQueryList, (list) => {
    if (list === null) {
      return undefined;
    }
    return addEventListener(list, 'change', () => setVersion((v) => v + 1));
  });

  const match = createMemo(() => {
    version();
    if (isServer || isHydrating()) {
      return serverSnapshot();
    }
    const list = mediaQueryList();
    return list === null ? defaultMatches() : list.matches;
  });

  return match;
}

export interface UseMediaQueryOptions {
  /**
   * As `window.matchMedia()` is unavailable on the server,
   * it returns a default matches during the first mount.
   * @default false
   */
  defaultMatches?: boolean | undefined;
  /**
   * You can provide your own implementation of matchMedia.
   * This can be used for handling an iframe content window.
   */
  matchMedia?: typeof window.matchMedia | undefined;
  /**
   * To perform the server-side hydration, the hook needs to render twice.
   * A first time with `defaultMatches`, the value of the server, and a second time with the resolved value.
   * This double pass rendering cycle comes with a drawback: it's slower.
   * You can set this option to `true` if you use the returned value **only** client-side.
   * @default false
   */
  noSsr?: boolean | undefined;
  /**
   * You can provide your own implementation of `matchMedia`, it's used when rendering server-side.
   */
  ssrMatchMedia?: ((query: string) => { matches: boolean }) | undefined;
}

export interface UseMediaQueryState {}

export namespace useMediaQuery {
  export type State = UseMediaQueryState;
  export type Options = UseMediaQueryOptions;
}
