// Port of packages/react/src/utils/popups/floating-root/getEmptyRootStore.ts (verbatim)
import { PopupTriggerMap } from '../popupTriggerMap';
import { FloatingRootStore } from './FloatingRootStore';

/**
 * Creates a closed `FloatingRootStore` with no anchor or elements, for parts that need a store
 * before the real one exists, such as a Navigation Menu positioner whose item hasn't opened yet.
 */
export function getEmptyRootStore(): FloatingRootStore {
  return new FloatingRootStore({
    open: false,
    positionerElement: null,
    anchorElement: null,
    triggerElements: new PopupTriggerMap(),
    defaultPopupId: undefined,
    onOpenChange: undefined,
  });
}
