// Port of packages/react/src/internals/resolvePopupLabel.test.tsx
// Solid: `render` is never an element, so the render-element cases have no counterpart.
import { expect, describe, it } from 'vitest';
import { resolvePopupLabel } from './resolvePopupLabel';

describe('resolvePopupLabel', () => {
  it('falls back to the trigger id', () => {
    expect(resolvePopupLabel({}, null, 'trigger')).toBe('trigger');
  });

  // Solid-only: the label props this port can see.
  it('uses its own aria-label instead of the trigger', () => {
    expect(resolvePopupLabel({ 'aria-label': 'Commands' }, null, 'trigger')).toBe(undefined);
  });

  it("prefers the trigger element's live id", () => {
    const trigger = document.createElement('button');
    trigger.id = 'live';
    expect(resolvePopupLabel({}, trigger, 'trigger')).toBe('live');
  });
});
