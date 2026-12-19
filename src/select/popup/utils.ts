// Port of packages/react/src/select/popup/utils.ts
// Solid: style objects are `JSX.CSSProperties` (kebab-case names), and `clearStyles` writes them
// with `style.setProperty`.
import type { JSX } from '@solidjs/web';
import { getMaxScrollOffset } from '../../utils/scrollEdges';

export function clearStyles(element: HTMLElement | null, originalStyles: JSX.CSSProperties) {
  if (element) {
    for (const [property, value] of Object.entries(originalStyles)) {
      element.style.setProperty(property, value == null ? '' : String(value));
    }
  }
}

export function getMaxScrollTop(scroller: HTMLElement) {
  return getMaxScrollOffset(scroller.scrollHeight, scroller.clientHeight);
}

export const LIST_FUNCTIONAL_STYLES = {
  position: 'relative',
  'max-height': '100%',
  'overflow-x': 'hidden',
  'overflow-y': 'auto',
} as const;
