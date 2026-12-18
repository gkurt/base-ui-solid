import type { Accessor } from 'solid-js';

/**
 * Port of Base UI's `useButton`: native buttons get `disabled` (or aria-disabled when they must
 * stay focusable); non-native elements get role=button, tabindex and Enter/Space activation.
 */
export function buttonProps(options: {
  disabled: Accessor<boolean>;
  native: Accessor<boolean>;
  focusableWhenDisabled?: Accessor<boolean>;
}) {
  return {
    get role() {
      return options.native() ? undefined : 'button';
    },
    get disabled() {
      return options.native() && options.disabled() && !options.focusableWhenDisabled?.() ? true : undefined;
    },
    get 'aria-disabled'() {
      return options.disabled() && (!options.native() || options.focusableWhenDisabled?.()) ? 'true' : undefined;
    },
    get tabindex() {
      if (options.native()) return undefined;
      return options.disabled() && !options.focusableWhenDisabled?.() ? -1 : 0;
    },
    onKeyDown(event: KeyboardEvent) {
      if (options.native() || event.target !== event.currentTarget) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!options.disabled()) (event.currentTarget as HTMLElement).click();
      }
    },
    onClick(event: MouseEvent) {
      if (options.disabled()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
  };
}
