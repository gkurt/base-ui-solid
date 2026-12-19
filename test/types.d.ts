// Solid-only: upstream's test/types.d.ts declares CSS modules only. `resetBrowserPointer` imports
// `vitest/browser`, whose matcher types narrow `toHaveTextContent` to `string | number`; this
// restores `@testing-library/jest-dom`'s RegExp overload, which the tests use in both environments.
import 'vitest';

declare module 'vitest' {
  interface Assertion<R, T> {
    toHaveTextContent(
      text?: string | number | RegExp,
      options?: { normalizeWhitespace: boolean },
    ): R;
  }
}
