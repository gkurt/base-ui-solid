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
import { getWindow } from '@floating-ui/utils/dom';
import type { ElementProps, PopupInteractionContext, PopupInteractionStore } from '../types';
import { isMouseLikePointerType } from '../event';

function createVirtualElement(
  domElement: Element | null | undefined,
  data: {
    axis: 'x' | 'y' | 'both';
    storeContext: Pick<PopupInteractionContext, 'openEvent'>;
    pointerType: string | undefined;
    x: number | null;
    y: number | null;
  },
) {
  let offsetX: number | null = null;
  let offsetY: number | null = null;
  let isAutoUpdateEvent = false;

  return {
    contextElement: domElement || undefined,
    getBoundingClientRect() {
      const domRect = domElement?.getBoundingClientRect() || {
        width: 0,
        height: 0,
        x: 0,
        y: 0,
      };

      const isXAxis = data.axis === 'x' || data.axis === 'both';
      const isYAxis = data.axis === 'y' || data.axis === 'both';
      const canTrackCursorOnAutoUpdate =
        ['mouseenter', 'mousemove'].includes(data.storeContext.openEvent?.type || '') &&
        data.pointerType !== 'touch';

      const width = data.axis === 'y' ? domRect.width : 0;
      const height = data.axis === 'x' ? domRect.height : 0;
      let x = domRect.x;
      let y = domRect.y;

      if (offsetX == null && data.x && isXAxis) {
        offsetX = domRect.x - data.x;
      }

      if (offsetY == null && data.y && isYAxis) {
        offsetY = domRect.y - data.y;
      }

      x -= offsetX || 0;
      y -= offsetY || 0;

      if (!isAutoUpdateEvent || canTrackCursorOnAutoUpdate) {
        x = isXAxis && data.x != null ? data.x : x;
        y = isYAxis && data.y != null ? data.y : y;
      }

      isAutoUpdateEvent = true;

      return {
        width,
        height,
        x,
        y,
        top: y,
        right: x + width,
        bottom: y + height,
        left: x,
      };
    },
  };
}

function isMouseBasedEvent(event: Event | undefined): event is MouseEvent {
  return event != null && (event as MouseEvent).clientX != null;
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

  const initialRef = { current: false };
  const cleanupListenerRef: { current: null | (() => void) } = { current: null };

  const [pointerType, setPointerType] = signal<string | undefined>();
  const [reactive, setReactive] = signal<never[]>([]);

  const resetReference = (reference: Element | null) => {
    store.set('anchorOverride', reference);
  };

  const setReference = (newX: number | null, newY: number | null, referenceElement?: Element | null) => {
    if (initialRef.current) {
      return;
    }

    // Prevent setting if the open event was not a mouse-like one
    // (e.g. focus to open, then hover over the reference element).
    // Only apply if the event exists.
    if (storeContext.openEvent && !isMouseBasedEvent(storeContext.openEvent)) {
      return;
    }

    // Solid: can run from an effect (through a listener it adds), so the reads are untracked.
    untrack(() => {
      store.set(
        'anchorOverride',
        createVirtualElement(referenceElement ?? domReference(), {
          x: newX,
          y: newY,
          axis: axis(),
          storeContext,
          pointerType: pointerType(),
        }),
      );
    });
  };

  const handleReferenceEnterOrMove = (event: MouseEvent) => {
    if (!open()) {
      setReference(event.clientX, event.clientY, event.currentTarget as Element);
    } else if (!cleanupListenerRef.current) {
      // If there's no cleanup, there's no listener, but we want to ensure
      // we add the listener if the cursor landed on the floating element and
      // then back on the reference (i.e. it's interactive).
      setReference(event.clientX, event.clientY, event.currentTarget as Element);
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
      if (!isEnabled) {
        resetReference(domReferenceElement);
        return undefined;
      }

      if (!openCheckValue) {
        return undefined;
      }

      function cleanupListener() {
        cleanupListenerRef.current?.();
        cleanupListenerRef.current = null;
      }

      const win = getWindow(floatingElement);

      function handleMouseMove(event: MouseEvent) {
        const target = getTarget(event) as Element | null;

        if (!contains(floatingElement, target)) {
          setReference(event.clientX, event.clientY);
        } else {
          cleanupListener();
        }
      }

      if (!storeContext.openEvent || isMouseBasedEvent(storeContext.openEvent)) {
        cleanupListenerRef.current = addEventListener(win, 'mousemove', handleMouseMove);
      } else {
        resetReference(domReferenceElement);
      }

      return cleanupListener;
    },
  );

  // Clear virtual cursor references when the hook unmounts. Enabled flips are handled above.
  onSettled(() => () => {
    store.set('anchorOverride', null);
  });

  createEffect(
    () => [enabled(), floating()] as const,
    ([isEnabled, floatingElement]) => {
      if (isEnabled && !floatingElement) {
        initialRef.current = false;
      }
    },
  );

  createEffect(
    () => [enabled(), open()] as const,
    ([isEnabled, isOpen]) => {
      if (!isEnabled && isOpen) {
        initialRef.current = true;
      }
    },
  );

  const reference: ElementProps['reference'] = (() => {
    function setPointerTypeRef(event: PointerEvent) {
      setPointerType(event.pointerType);
    }

    return {
      onPointerDown: setPointerTypeRef,
      onPointerEnter: setPointerTypeRef,
      onMouseMove: handleReferenceEnterOrMove,
      onMouseEnter: handleReferenceEnterOrMove,
    } as ElementProps['reference'];
  })();

  return createLiveProps(() => (enabled() ? { reference } : {}));
}
