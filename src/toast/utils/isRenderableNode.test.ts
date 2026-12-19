// Port of packages/react/src/toast/utils/isRenderableNode.test.ts
// Solid: the `hasRenderableChildren` block (React elements) is replaced by `shouldRenderPart`
// cases (see isRenderableNode.ts).
import { expect, describe, it } from 'vitest';
import { isRenderableNode, shouldRenderPart } from './isRenderableNode';

describe('isRenderableNode', () => {
  it('treats renderable primitives as content', () => {
    expect(isRenderableNode(0)).toBe(true);
    expect(isRenderableNode(0n)).toBe(true);
    expect(isRenderableNode(Number.NaN)).toBe(true);
    expect(isRenderableNode('text')).toBe(true);
  });

  it('treats non-rendering values as empty', () => {
    expect(isRenderableNode(null)).toBe(false);
    expect(isRenderableNode(undefined)).toBe(false);
    expect(isRenderableNode(true)).toBe(false);
    expect(isRenderableNode(false)).toBe(false);
    expect(isRenderableNode('')).toBe(false);
  });

  it('recurses into arrays', () => {
    expect(isRenderableNode([])).toBe(false);
    expect(isRenderableNode([null, undefined, false])).toBe(false);
    expect(isRenderableNode([null, 0])).toBe(true);
    expect(isRenderableNode([[null]])).toBe(false);
    expect(isRenderableNode([[0]])).toBe(true);
  });
});

describe('shouldRenderPart', () => {
  it('requires renderable children unless a render function renders the part', () => {
    expect(shouldRenderPart(undefined, 'text')).toBe(true);
    expect(shouldRenderPart(undefined, 0)).toBe(true);
    expect(shouldRenderPart(undefined, undefined)).toBe(false);
    expect(shouldRenderPart(undefined, [])).toBe(false);
    expect(shouldRenderPart('div', null)).toBe(false);
    expect(shouldRenderPart(() => null, null)).toBe(true);
  });
});
