// Port of packages/react/src/combobox/utils/handleInputPress.ts
// Solid: events are native, so `event.nativeEvent` is the event itself.
import { isElement } from '@floating-ui/utils/dom';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { isInteractiveElement } from '../../utils/popups/element';
import type { ComboboxStore } from '../store';

export function handleInputPress(
  event: MouseEvent & { currentTarget: HTMLElement; baseUIHandlerPrevented?: boolean | undefined },
  store: ComboboxStore,
  disabled: boolean,
  shouldIgnoreTarget?: ((target: Element | null) => boolean) | undefined,
) {
  if (event.baseUIHandlerPrevented) {
    return;
  }

  const target = getTarget(event);
  const targetElement = isElement(target) ? target : null;

  if (targetElement && !contains(event.currentTarget, targetElement)) {
    return;
  }

  if (
    targetElement !== event.currentTarget &&
    (shouldIgnoreTarget?.(targetElement) ||
      isInteractiveElement(targetElement, event.currentTarget))
  ) {
    return;
  }

  event.preventDefault();

  if (disabled) {
    return;
  }

  store.context.inputRef.current?.focus();

  if (store.state.openOnInputClick) {
    store.setOpen(true, createChangeEventDetails(REASONS.inputPress, event));
  }
}
