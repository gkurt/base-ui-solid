// Port of packages/react/src/internals/useValueChanged.test.tsx 
// Dropped: the `strict: true` row (React StrictMode).
import { expect, vi, describe, it } from 'vitest';
import { createSignal } from 'solid-js';
import { render, flush } from 'test-utils';
import { useValueChanged } from './useValueChanged';

describe('useValueChanged', () => {
  it.each([false])(
    'retains -0 as the previous value without treating it as a change from 0 (strict: %s)',
    () => {
    const onChange = vi.fn();
    // Solid: `Object.is` equality so the -0 write notifies, as React's dependency check does.
    const [value, setValue] = createSignal(0, { equals: Object.is });

    render(() => {
      useValueChanged(value, onChange);
      return null;
    });

    setValue(-0);
    flush();
    expect(onChange).not.toHaveBeenCalled();

    setValue(1);
    flush();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(Object.is(onChange.mock.calls[0][0], -0)).toBe(true);
    },
  );
});
