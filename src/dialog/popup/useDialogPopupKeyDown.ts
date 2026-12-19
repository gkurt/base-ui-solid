// Port of packages/react/src/dialog/popup/useDialogPopupKeyDown.ts
import { useContext } from 'solid-js';
import { closest } from '../../base-utils/shadowDom';
import { COMPOSITE_KEYS } from '../../internals/composite/composite';
import { COMPOSITE_ROOT_ATTRIBUTE } from '../../internals/composite/constants';
import { MenuPositionerContext } from '../../menu/positioner/MenuPositionerContext';

export function useDialogPopupKeyDown() {
  const insideMenu = useContext(MenuPositionerContext) != null;

  return function onKeyDown(event: KeyboardEvent & { currentTarget: Element }) {
    // Menus handle keys from portaled children. Composite roots only handle keys from their DOM.
    if (
      COMPOSITE_KEYS.has(event.key) &&
      (insideMenu || closest(event.currentTarget, `[${COMPOSITE_ROOT_ATTRIBUTE}]`))
    ) {
      event.stopPropagation();
    }
  };
}
