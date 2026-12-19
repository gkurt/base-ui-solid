// Solid-only test helper: no upstream counterpart. Wraps user-event so every keyboard/pointer
// action flushes Solid writes and the composite's microtask focus move (see PORTING.md).
import userEvent from '@testing-library/user-event';
import { flush } from 'test-utils';

export function setupUser() {
  const user = userEvent.setup();
  const settle = async () => {
    await Promise.resolve();
    flush();
  };
  return {
    async keyboard(keys: string) {
      await user.keyboard(keys);
      await settle();
    },
    async click(element: Element) {
      await user.click(element);
      await settle();
    },
    async hover(element: Element) {
      await user.hover(element);
      await settle();
    },
  };
}
