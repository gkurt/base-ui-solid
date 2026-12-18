// Solid-only test: upstream has no unit test for useUnmountAfterClose (popup tests cover it).
// Covers its documented behaviours, which `useTransitionStatus`/`useOpenChangeComplete` feed.
import { expect, describe, it, vi, beforeEach, afterEach } from 'vitest';
import { createSignal } from 'solid-js';
import { render, flush } from 'test-utils';
import { useUnmountAfterClose } from './useUnmountAfterClose';

async function flushMicrotasks() {
  for (let i = 0; i < 10; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

describe('useUnmountAfterClose', () => {
  let animationsDisabled: boolean;
  beforeEach(() => {
    animationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
    // Run completions synchronously: no animations to wait for.
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });
  afterEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = animationsDisabled;
  });

  function setup(initialOpen: boolean, initialPrevent = false) {
    const [open, setOpen] = createSignal(initialOpen);
    const [prevent, setPrevent] = createSignal(initialPrevent, { ownedWrite: true });
    const onUnmount = vi.fn();
    const ref = { current: document.createElement('div') as HTMLElement | null };
    let api!: ReturnType<typeof useUnmountAfterClose>;
    render(() => {
      api = useUnmountAfterClose({
        get open() {
          return open();
        },
        ref,
        get preventUnmountOnClose() {
          return prevent();
        },
        setPreventUnmountOnClose: setPrevent,
        onUnmount,
      });
      return null;
    });
    return {
      api,
      onUnmount,
      prevent,
      setOpen(value: boolean) {
        setOpen(value);
        flush();
      },
      setPrevent(value: boolean) {
        setPrevent(value);
        flush();
      },
    };
  }

  it('unmounts once the close completes', async () => {
    const t = setup(true);
    expect(t.api.mounted()).toBe(true);

    t.setOpen(false);
    await flushMicrotasks();

    expect(t.api.mounted()).toBe(false);
    expect(t.onUnmount).toHaveBeenCalledTimes(1);
  });

  it('stays mounted when the close cycle prevents unmounting, until forceUnmount', async () => {
    const t = setup(true);
    t.setPrevent(true);
    t.setOpen(false);
    await flushMicrotasks();

    expect(t.api.mounted()).toBe(true);
    expect(t.api.preventUnmountingOnClose()).toBe(true);
    expect(t.onUnmount).not.toHaveBeenCalled();

    t.api.forceUnmount();
    t.api.forceUnmount();
    flush();
    expect(t.api.mounted()).toBe(false);
    expect(t.onUnmount).toHaveBeenCalledTimes(1);
  });

  it('clears preventUnmountOnClose when opening', () => {
    const t = setup(false, true);
    t.setOpen(true);
    expect(t.prevent()).toBe(false);
  });

  it('drops a forceUnmount call made while open unless a close lands in the same batch', async () => {
    const t = setup(true);
    t.api.forceUnmount();
    flush();
    expect(t.api.mounted()).toBe(true);
    expect(t.onUnmount).not.toHaveBeenCalled();

    // `close(); unmount()` in one batch.
    t.setPrevent(true);
    t.api.forceUnmount();
    t.setOpen(false);
    await flushMicrotasks();
    expect(t.api.mounted()).toBe(false);
    expect(t.onUnmount).toHaveBeenCalledTimes(1);
  });
});
