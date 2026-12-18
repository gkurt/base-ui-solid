// Port of packages/react/src/internals/resolveRenderedAriaLabel.ts
// Solid: `render` is a tag name or a function, never an element whose props could be read, so
// upstream's `React.isValidElement(render)` branch (and `unwrapLazyRenderProp`) has no counterpart.

interface ResolveRenderedAriaLabelProps {
  'aria-label'?: string | undefined;
  render?: unknown;
}

/**
 * Resolves an element's `aria-label` using the same precedence as `useRenderElement`, where a
 * render element's own props win over the component's. Render callbacks are opaque and are
 * expected to keep the `aria-labelledby` passed to them in sync with any `aria-label` they add.
 *
 * @internal
 */
export function resolveRenderedAriaLabel(props: ResolveRenderedAriaLabelProps) {
  return props['aria-label'];
}
