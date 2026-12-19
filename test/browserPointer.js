// Solid-only: kept in plain JS so `tsc` doesn't load `vitest/browser`'s matcher typings, which
// would change `toHaveTextContent`'s signature for the whole project. See resetBrowserPointer.ts.
export async function unhoverBody() {
  const { userEvent } = await import('vitest/browser');
  await userEvent.unhover(document.body);
}
