// Port of packages/react/src/internals/resolvePopupLabel.test.tsx
// Dropped (React elements in `render`, which have no Solid counterpart): "uses a render element's
// own label instead of the trigger", "reads a server-created render element's label" (React Server
// Components). The Solid-only cases below cover the label props this port can see.
import { expect, describe, it } from 'vitest';
import { resolvePopupLabel } from './resolvePopupLabel';

describe('resolvePopupLabel', () => {
  it('falls back to the trigger id', () => {
    expect(resolvePopupLabel({}, null, 'trigger')).toBe('trigger');
  });

  it('uses its own aria-label instead of the trigger', () => {
    expect(resolvePopupLabel({ 'aria-label': 'Commands' }, null, 'trigger')).toBe(undefined);
  });

  it("prefers the trigger element's live id", () => {
    const trigger = document.createElement('button');
    trigger.id = 'live';
    expect(resolvePopupLabel({}, trigger, 'trigger')).toBe('live');
  });
});
