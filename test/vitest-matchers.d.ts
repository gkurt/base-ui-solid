// Solid-only: no upstream counterpart. Importing `vitest/browser` (test/resetBrowserPointer.ts and
// browser-gated cases) pulls in its `expect.element` matcher types, whose `toHaveTextContent`
// accepts only `string | number` and shadows the `@testing-library/jest-dom` signature that takes a
// RegExp. Upstream's tsconfig never sees both in one program. Redeclaring the jest-dom signature
// on `Assertion` itself keeps the RegExp form type-checking; the runtime matcher is jest-dom's.
import 'vitest';

declare module 'vitest' {
  interface Assertion<T = any> {
    toHaveTextContent(
      text?: string | number | RegExp,
      options?: { normalizeWhitespace: boolean },
    ): void;
  }
}
