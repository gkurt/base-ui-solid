// Port of packages/react/src/select/filter-root/useSelectFilterTriggerProps.ts
// Solid: one live props object; `aria-controls` is a getter over the store, and the handlers read
// the store when they fire. Events are native.
import { useFilterDropdownRootContext } from '../../filter-dropdown/root/FilterDropdownRootContext';
import { isTypingKey } from '../../filter-dropdown/utils/isTypingKey';
import { isVirtualPointerEvent } from '../../utils/popups/event';
import { getFloatingFocusElement } from '../../utils/popups/element';
import type { BaseUIEvent, HTMLProps } from '../../internals/types';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useSelectFilterNavigationContext } from './SelectFilterContext';
import { useSelectFilterKeyDown } from './useSelectFilterKeyDown';

/**
 * The props a filterable select adds to its trigger: screen reader press tracking, and a relay of
 * list navigation and typing on the trigger to the input, which holds real focus while the popup
 * is open. Typing on the closed trigger selects a matching item, as in a plain select.
 * The trigger stays a combobox, but its popup is a dialog holding the input and the list.
 */
export function useSelectFilterTriggerProps(): HTMLProps {
  const store = useSelectRootContext();
  const open = store.useState('open');
  const positionerElement = store.useState('positionerElement');
  const { focusOwnerRef } = useFilterDropdownRootContext();
  const { virtualPressRef } = useSelectFilterNavigationContext();
  // The trigger only relays the vertical arrows, which navigate whether or not the input has text.
  const handleInputKeyDown = useSelectFilterKeyDown(() => false);

  return {
    'aria-haspopup': 'dialog',
    get 'aria-controls'() {
      return open() ? getFloatingFocusElement(positionerElement())?.id : undefined;
    },
    onPointerDown(event: PointerEvent) {
      virtualPressRef.current = isVirtualPointerEvent(event);
    },
    onKeyDown(event: BaseUIEvent<KeyboardEvent>) {
      const focusOwner = focusOwnerRef.current;
      if (!store.select('open') || !focusOwner) {
        return;
      }

      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        focusOwner.focus({ preventScroll: true });
        handleInputKeyDown(event);
        event.preventDefault();
        event.preventBaseUIHandler();
      } else if (isTypingKey(event)) {
        focusOwner.focus({ preventScroll: true });
      }
    },
  } as unknown as HTMLProps;
}
