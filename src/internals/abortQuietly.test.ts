import { describe, expect, it } from 'vitest';
import { abortQuietly } from './abortQuietly';

describe('abortQuietly', () => {
  it('aborts with a shared AbortError reason and fires abort listeners', () => {
    const a = new AbortController();
    const b = new AbortController();
    let fired = 0;
    a.signal.addEventListener('abort', () => {
      fired += 1;
    });
    abortQuietly(a);
    abortQuietly(b);
    expect(a.signal.aborted).toBe(true);
    expect(fired).toBe(1);
    expect((a.signal.reason as DOMException).name).toBe('AbortError');
    expect(a.signal.reason).toBe(b.signal.reason);
  });

  it('ignores a missing controller', () => {
    expect(() => abortQuietly(null)).not.toThrow();
    expect(() => abortQuietly(undefined)).not.toThrow();
  });
});
