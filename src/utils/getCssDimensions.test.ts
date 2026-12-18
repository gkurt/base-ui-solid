// Port of packages/react/src/utils/getCssDimensions.test.ts (verbatim but for the isJSDOM import)
import { expect, describe, it } from 'vitest';
// '#test-utils' re-exports isJSDOM from packages/utils/src/testUtils.ts upstream.
import { isJSDOM } from '../base-utils/testUtils';
import { getCssDimensions } from './getCssDimensions';

describe('getCssDimensions', () => {
  // Parts that accept a `render` prop can be SVG elements, which have no `offsetWidth`/`offsetHeight`.
  it.skipIf(isJSDOM)('reads the CSS size of an SVG element', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '80');
    svg.setAttribute('height', '24');
    document.body.appendChild(svg);

    try {
      expect(getCssDimensions(svg)).toEqual({ width: 80, height: 24 });
    } finally {
      svg.remove();
    }
  });
});
