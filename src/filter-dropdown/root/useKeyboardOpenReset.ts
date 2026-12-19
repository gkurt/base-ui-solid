// Port of packages/react/src/filter-dropdown/root/useKeyboardOpenReset.ts
// Solid: `open` and `keyboardOpen` are accessors; the layout effects are two-phase `createEffect`s.
import { createEffect, type Accessor } from 'solid-js';
import { useTimeout } from '../../base-utils/useTimeout';

interface KeyboardOpenStore {
  select: (key: 'open') => boolean;
  set: (key: 'keyboardOpen', value: boolean) => void;
}

/**
 * A keyboard open is recorded with the open request, so a controlled close that bypasses it, or a
 * controlled `open` that ignores it, must not leave the next programmatic open looking like one.
 * An ignored request is cleared a task later, once a controlled `open` prop could have caught up
 * with it.
 */
export function useKeyboardOpenReset(
  store: KeyboardOpenStore,
  open: Accessor<boolean>,
  keyboardOpen: Accessor<boolean>,
) {
  const timeout = useTimeout();
  createEffect(open, (isOpen) => {
    if (!isOpen) {
      store.set('keyboardOpen', false);
    }
  });
  createEffect(
    () => [open(), keyboardOpen()] as const,
    ([isOpen, isKeyboardOpen]) => {
      if (isOpen || !isKeyboardOpen) {
        return;
      }
      timeout.start(0, () => {
        if (!store.select('open')) {
          store.set('keyboardOpen', false);
        }
      });
    },
  );
}
