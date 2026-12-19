// Port of packages/react/src/navigation-menu/utils/useFocusOutClose.ts
// Solid: the handler reads the root context when it runs. Events are native, so
// `event.nativeEvent` is the event itself.
import { untrack } from 'solid-js';
import { contains } from '../../base-utils/shadowDom';
import { usePopupTree } from '../../utils/popups/tree/PopupTree';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import {
  useNavigationMenuRootContext,
  useNavigationMenuTreeContext,
} from '../root/NavigationMenuRootContext';

/**
 * Returns a blur handler for triggers and links that closes the menu when focus leaves it.
 */
export function useFocusOutClose() {
  const rootContext = useNavigationMenuRootContext();
  const nodeId = useNavigationMenuTreeContext();
  const tree = usePopupTree();

  return function handleBlur(event: FocusEvent & { currentTarget: HTMLElement }) {
    const { setValue, popupElement, positionerElement, rootRef } = untrack(() => ({
      setValue: rootContext.setValue,
      popupElement: rootContext.popupElement,
      positionerElement: rootContext.positionerElement,
      rootRef: rootContext.rootRef,
    }));
    const relatedTarget = event.relatedTarget as HTMLElement | null;

    if (
      positionerElement &&
      popupElement &&
      !contains(popupElement, event.currentTarget) &&
      !contains(popupElement, relatedTarget) &&
      !contains(rootRef.current, relatedTarget) &&
      !tree?.descendantContains(nodeId, relatedTarget)
    ) {
      setValue(null, createChangeEventDetails(REASONS.focusOut, event));
    }
  };
}
