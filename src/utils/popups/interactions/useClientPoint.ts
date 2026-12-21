// Port of packages/react/src/utils/popups/interactions/useClientPoint.ts
//
// Solid: runs once. `props` is read lazily (pass getters for values that change); the store reads
// are accessors. The effects are two-phase effects on the values upstream lists as dependencies,
// and the unmount effect becomes `onSettled`. The reference props are built once and the returned
// props object follows `enabled` (`createLiveProps`).
import { createEffect, onSettled, untrack } from 'solid-js';
import { addEventListener } from '../../../base-utils/addEventListener';
import { contains, getTarget } from '../../../base-utils/shadowDom';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import { signal } from '../../../base-utils/signal';
import { rectToClientRect } from '@floating-ui/utils';
import { getWindow } from '@floating-ui/utils/dom';
import type { ElementProps, PopupInteractionContext, PopupInteractionStore } from '../types';
import { isMouseLikePointerType } from '../event';

function createVirtualElement(
  domElement: Element | null | undefined,
  {
    axis,
    storeContext,
    pointerType,
  }: {
    axis: 'x' | 'y' | 'both';
    storeContext: Pick<PopupInteractionContext, 'openEvent'>;
    pointerType: string | undefined;
  },
  { clientX: x, clientY: y }: Pick<MouseEvent, 'clientX' | 'clientY'>,
) {
  const trackX = axis !== 'y';
  const trackY = axis !== 'x';
  let offsetX = 0;
  let offsetY = 0;
  let firstRead = true;

  return {
    contextElement: domElement ?? undefined,
    getBoundingClientRect() {
      const rect = domElement?.getBoundingClientRect() ?? { x: 0, y: 0, width: 0, height: 0 };
      const followCursor =
        firstRead ||
        (['mouseenter', 'mousemove'].includes(storeContext.openEvent?.type || '') &&
          pointerType !== 'touch');

      if (firstRead) {
        // Keep the original offsets for later updates that follow the reference element.
        offsetX = trackX ? rect.x - x : 0;
        offsetY = trackY ? rect.y - y : 0;
        firstRead = false;
      }

      return rectToClientRect({
        x: followCursor && trackX ? x : rect.x - offsetX,
        y: followCursor && trackY ? y : rect.y - offsetY,
        width: trackX ? 0 : rect.width,
        height: trackY ? 0 : rect.height,
      });
    },
  };
}

function canTrackEvent(event: Event | undefined) {
  return !event || (event as MouseEvent).clientX != null;
}

export interface UseClientPointProps {
  /**
   * Whether the Hook is enabled, including all internal Effects and event
   * handlers.
   * @default true
   */
  enabled?: boolean | undefined;
  /**
   * Whether to restrict the client point to an axis and use the reference
   * element (if it exists) as the other axis. This can be useful if the
   * floating element is also interactive.
   * @default 'both'
   */
  axis?: 'x' | 'y' | 'both' | undefined;
}

/**
 * Positions the floating element relative to a client point (in the viewport),
 * such as the mouse position. By default, it follows the mouse cursor.
 * @see https://floating-ui.com/docs/useClientPoint
 *
 * Solid: `props` is read lazily. Returns a live props object.
 */
export function useClientPoint(
  store: PopupInteractionStore,
  props: UseClientPointProps = {},
): ElementProps {
  const enabled = () => props.enabled ?? true;
  const axis = () => props.axis ?? 'both';

  const open = store.useState('open');
  const floating = store.useState('positionerElement');
  const domReference = store.useState('anchorElement');

  const storeContext = store.context;

  const pausedRef = { current: false };
  const cleanupListenerRef: { current: null | (() => void) } = { current: null };

  const [pointerType, setPointerType] = signal<string | undefined>();
  const [reactive, setReactive] = signal<never[]>([]);

  const setReference = (event: MouseEvent, referenceElement?: Element) => {
    // A focus-opened popup should stay anchored to its element when the pointer enters.
    if (pausedRef.current || !canTrackEvent(storeContext.openEvent)) {
      return;
    }

    // Solid: can run from an effect (through a listener it adds), so the reads are untracked.
    untrack(() => {
      store.set(
        'anchorOverride',
        createVirtualElement(
          referenceElement ?? domReference(),
          {
            axis: axis(),
            storeContext,
            pointerType: pointerType(),
          },
          event,
        ),
      );
    });
  };

  const handleReferenceEnterOrMove = (event: MouseEvent) => {
    if (open() && cleanupListenerRef.current) {
      return;
    }

    setReference(event, event.currentTarget as Element);
    if (open()) {
      // Restore the listener after the pointer returns from an interactive popup.
      setReactive([]);
    }
  };

  // If the pointer is a mouse-like pointer, we want to continue following the
  // mouse even if the floating element is transitioning out. On touch
  // devices, this is undesirable because the floating element will move to
  // the dismissal touch point.
  const openCheck = () => (isMouseLikePointerType(pointerType()) ? floating() : open());

  createEffect(
    () => [openCheck(), enabled(), floating(), domReference(), reactive()] as const,
    ([openCheckValue, isEnabled, floatingElement, domReferenceElement]) => {
      if (isEnabled && !openCheckValue) {
        return undefined;
      }

      if (!isEnabled || !canTrackEvent(storeContext.openEvent)) {
        store.set('anchorOverride', domReferenceElement);
        return undefined;
      }

      function cleanupListener() {
        cleanupListenerRef.current?.();
        cleanupListenerRef.current = null;
      }

      function handleMouseMove(event: MouseEvent) {
        const target = getTarget(event) as Element | null;

        if (!contains(floatingElement, target)) {
          setReference(event);
        } else {
          cleanupListener();
        }
      }

      cleanupListenerRef.current = addEventListener(
        getWindow(floatingElement),
        'mousemove',
        handleMouseMove,
      );
      return cleanupListener;
    },
  );

  // Clear virtual cursor references when the hook unmounts. Enabled flips are handled above.
  onSettled(() => () => {
    store.set('anchorOverride', null);
  });

  createEffect(
    () => [enabled(), floating(), open()] as const,
    ([isEnabled, floatingElement, isOpen]) => {
      if (isEnabled && !floatingElement) {
        pausedRef.current = false;
      } else if (!isEnabled && isOpen) {
        pausedRef.current = true;
      }
    },
  );

  const reference: ElementProps['reference'] = (() => {
    function handlePointerType(event: PointerEvent) {
      setPointerType(event.pointerType);
    }

    return {
      onPointerDown: handlePointerType,
      onPointerEnter: handlePointerType,
      onMouseMove: handleReferenceEnterOrMove,
      onMouseEnter: handleReferenceEnterOrMove,
    } as ElementProps['reference'];
  })();

  return createLiveProps(() => (enabled() ? { reference } : {}));
}
