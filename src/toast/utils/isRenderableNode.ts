// Port of packages/react/src/toast/utils/isRenderableNode.ts
// Solid: `JSX.Element` replaces `React.ReactNode`. Upstream's `hasRenderableChildren(element)`
// reads the children of the rendered React element. Solid's `render` is a tag name or an opaque
// function, so the parts decide from the children they pass instead (`shouldRenderPart`).
import type { JSX } from '@solidjs/web';

export function isRenderableNode(node: unknown): boolean {
  if (node == null || typeof node === 'boolean' || node === '') {
    return false;
  }
  if (Array.isArray(node)) {
    return node.some(isRenderableNode);
  }
  return true;
}

/**
 * Solid: replaces `hasRenderableChildren(element)`. A part renders when its resolved children are
 * renderable, or when it renders through a `render` function, whose output (and own children)
 * can't be inspected before it runs.
 */
export function shouldRenderPart(render: unknown, children: JSX.Element | unknown): boolean {
  return typeof render === 'function' || isRenderableNode(children);
}
