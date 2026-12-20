// Port of packages/react/src/utils/popups/interactions/useOpenInteractionType.ts
//
// Solid: `open` is an accessor and `openMethod` is returned as one. The trigger props are built once
// (their handlers are already stable).
import { createSignal, type Accessor } from 'solid-js';
import type { InteractionType } from '../../../base-utils/useEnhancedClickHandler';
import { useEnhancedClickHandler } from '../../../base-utils/useEnhancedClickHandler';
import { platform } from '../../../base-utils/platform';

export function useOpenMethodTriggerProps(
  open: boolean | (() => boolean),
  setOpenMethod: (interactionType: InteractionType | null) => void,
) {
  const handleTriggerClick = (_: MouseEvent, interactionType: InteractionType) => {
    const isOpen = typeof open === 'function' ? open() : open;

    if (!isOpen) {
      setOpenMethod(
        interactionType ||
          // On iOS Safari, the hitslop around touch targets means tapping outside an element's
          // bounds does not fire `pointerdown` but does fire `mousedown`. The `interactionType`
          // will be "" in that case.
          (platform.os.ios ? 'touch' : ''),
      );
    }
  };

  const { onClick, onPointerDown } = useEnhancedClickHandler(handleTriggerClick);

  return {
    onClick,
    onPointerDown,
  };
}

/**
 * Determines the interaction type (keyboard, mouse, touch, etc.) that opened the component.
 *
 * @param open The open state of the component. Solid: an accessor.
 * @returns Solid: `openMethod` is an accessor.
 */
export function useOpenInteractionType(open: Accessor<boolean>) {
  // Solid: upstream resets `openMethod` from a layout effect (`useValueChanged`) when `open` turns
  // false. As an effect, the reset landed a flush after `open`, so readers of both (positioning,
  // scroll lock) ran twice per close (EFFECT_RELAY_TEAR). A writable derived signal applies it in
  // the same flush: it recomputes only when `open` changes, and a trigger's write holds until then.
  const [openMethod, setOpenMethod] = createSignal<InteractionType | null>(
    (prev) => (open() ? (prev ?? null) : null),
    { ownedWrite: true },
  );

  const triggerProps = useOpenMethodTriggerProps(open, (interactionType) =>
    setOpenMethod(interactionType),
  );

  return {
    openMethod,
    triggerProps,
  };
}
