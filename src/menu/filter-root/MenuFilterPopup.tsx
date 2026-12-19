// Port of packages/react/src/menu/filter-root/MenuFilterPopup.tsx
// Solid: a plain function component; `ref` stays in the props. `initialFocus` is decided when the
// focus manager reads it, from the store's accessors.
import type { JSX } from '@solidjs/web';
import { useFilterDropdownPopup } from '../../filter-dropdown/popup/useFilterDropdownPopup';
import type { FloatingFocusManagerProps } from '../../utils/popups/focus/FloatingFocusManager';
import { MenuPopupPlain } from '../popup/MenuPopup';
import type { MenuPopupProps } from '../popup/MenuPopup';
import { useMenuRootContext } from '../root/MenuRootContext';
import { mergeProps } from '../../merge-props';
import { REASONS } from '../../internals/reasons';

/**
 * A container for the filter input and item list.
 * Renders a `<div>` element with a `dialog` role.
 */
export function MenuFilterPopup(props: MenuPopupProps): JSX.Element {
  const rootContext = useMenuRootContext();
  const { store } = rootContext;

  const open = store.useState('open');
  const parent = store.useState('parent');
  const openMethod = store.useState('openMethod');
  const lastOpenChangeReason = store.useState('lastOpenChangeReason');

  const interactionProps = useFilterDropdownPopup(() => rootContext.orientation, 'Menu');

  const initialFocus = (): FloatingFocusManagerProps['initialFocus'] => {
    const openedByHover = open() && lastOpenChangeReason() === REASONS.triggerHover;
    const mayFocusInput =
      parent().type !== 'menu' ||
      (open() &&
        (openMethod() === 'keyboard' ||
          lastOpenChangeReason() === REASONS.listNavigation ||
          lastOpenChangeReason() === REASONS.triggerHover ||
          lastOpenChangeReason() === REASONS.triggerPress));

    // The input holds real focus; the popup is never the focus target.
    if (!mayFocusInput) {
      return false;
    }
    const currentOpenMethod = openMethod();
    return () => {
      // A tap would raise the on-screen keyboard, but a screen reader press (such as an iOS
      // VoiceOver double-tap) still reports a touch and needs the input focused.
      const touchOpen =
        (currentOpenMethod === 'touch' || currentOpenMethod === 'pen') &&
        !store.context.virtualPress;
      if (openedByHover || touchOpen) {
        return false;
      }
      return store.context.virtualFocusRef?.current ?? false;
    };
  };

  const popupProps = mergeProps<MenuPopupProps>(interactionProps, props);

  return <MenuPopupPlain {...popupProps} role="dialog" initialFocus={initialFocus()} />;
}
