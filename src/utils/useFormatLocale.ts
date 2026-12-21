// Port of packages/react/src/utils/useFormatLocale.ts
// Solid: called once at setup; `locale` is an accessor and so is the result. Hydration is told
// from a client-only mount by `useIsHydrating`. The React 17 fallback has no counterpart.
import type { Accessor } from 'solid-js';
import { useIsHydrating } from './useIsHydrating';

/**
 * The server can't know the visitor's locale, so format with a fixed one until hydration finishes.
 * The server markup then matches the hydration render, and the visitor's locale is applied after.
 */
export function useFormatLocale(
  locale: Accessor<Intl.LocalesArgument | undefined>,
): Accessor<Intl.LocalesArgument | undefined> {
  const isHydrating = useIsHydrating();
  return () => locale() ?? (isHydrating() ? 'en-US' : undefined);
}
