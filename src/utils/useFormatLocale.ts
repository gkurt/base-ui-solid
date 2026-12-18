// Port of packages/react/src/utils/useFormatLocale.ts
// React-only: isReactVersionAtLeast, useIsHydrating. Upstream formats with a fixed locale until
// React hydration finishes (and keeps the runtime locale on React 17); without the hydration
// hook this is upstream's `useFormatLocaleLegacy`, which returns the locale as is.

/**
 * The server can't know the visitor's locale, so format with a fixed one until hydration finishes.
 * The server markup then matches the hydration render, and the visitor's locale is applied after.
 * React 17 can't tell hydration from a client-only mount, so it keeps the runtime locale.
 */
export function useFormatLocale(locale: Intl.LocalesArgument | undefined) {
  return locale;
}
