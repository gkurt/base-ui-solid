// Port of packages/react/src/utils/popups/interactions/useOpenInteractionType.ts
//
// Solid: `open` is an accessor and `openMethod` is returned as one. The trigger props are built once
// (their handlers are already stable).
import { untrack, type Accessor } from 'solid-js';
import type { InteractionType } from '../../../base-utils/useEnhancedClickHandler';
import { useEnhancedClickHandler } from '../../../base-utils/useEnhancedClickHandler';
import { platform } from '../../../base-utils/platform';
import { signal } from '../../../base-utils/signal';
import { useValueChanged } from '../../../internals/useValueChanged';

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
  const [openMethod, setOpenMethod] = signal<InteractionType | null>(null);

  const triggerProps = useOpenMethodTriggerProps(open, (interactionType) =>
    setOpenMethod(interactionType),
  );

  useValueChanged(open, (previousOpen) => {
    // Solid: runs in the effect's apply phase.
    if (previousOpen && !untrack(open)) {
      setOpenMethod(null);
    }
  });

  return {
    openMethod,
    triggerProps,
  };
}
