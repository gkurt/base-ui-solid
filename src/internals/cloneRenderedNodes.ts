// Solid-only: upstream has no counterpart. React elements are descriptions, so upstream can render
// the same `ReactNode` value in several places (a toast and its alert region, a `Select.Value` and
// the matching item). A Solid value can hold DOM nodes, and a DOM node can only be in one place, so
// the second place renders a deep copy. The copy has no listeners and does not update on its own;
// callers use it only for display copies of user content.
import type { JSX } from '@solidjs/web';

export function cloneRenderedNodes(value: JSX.Element): JSX.Element {
  if (typeof Node !== 'undefined' && value instanceof Node) {
    return value.cloneNode(true) as JSX.Element;
  }
  if (Array.isArray(value)) {
    return value.map(cloneRenderedNodes) as JSX.Element;
  }
  return value;
}
