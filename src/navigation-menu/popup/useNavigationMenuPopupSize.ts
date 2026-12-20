// Port of packages/react/src/navigation-menu/popup/useNavigationMenuPopupSize.ts
//
// Solid: runs once. `parameters` is read lazily (pass getters). Layout and passive effects become
// two-phase effects whose compute reads every dependency; the unmount-only effect becomes
// `onCleanup`. The returned refs also take `null`, which the popup and positioner pass when they
// unmount (Solid never calls refs with `null`).
// The passive effect that observes the active content relies on upstream's ordering: it runs after
// every layout effect, by which time the active content has claimed the shared ref. Here the
// active content claims it from its ref, before effects run; when no content has claimed it yet,
// the effect defers its work with `queueMicrotask` (see PORTING.md). Attaching synchronously
// otherwise keeps the observer in place for content that moves later in the same flush (a
// `keepMounted` nested content moving into its viewport).
import { createEffect, onCleanup, untrack } from 'solid-js';
import { addEventListener } from '../../base-utils/addEventListener';
import { ownerWindow } from '../../base-utils/owner';
import { useAnimationFrame } from '../../base-utils/useAnimationFrame';
import { signal } from '../../base-utils/signal';
import { useAnimationsFinished } from '../../internals/useAnimationsFinished';
import { TransitionStatusDataAttributes } from '../../internals/stateAttributesMapping';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { getCssDimensions } from '../../utils/getCssDimensions';
import { setPopupSize, setPositionerSize, setSharedFixedSize } from '../utils/setSharedFixedSize';
import * as NavigationMenuPopupCssVars from './NavigationMenuPopupCssVars';
import * as NavigationMenuPositionerCssVars from '../positioner/NavigationMenuPositionerCssVars';
import { abortQuietly } from '../../internals/abortQuietly';

interface Size {
  width: number;
  height: number;
}

const EMPTY_SIZE: Size = { width: 0, height: 0 };

export interface UseNavigationMenuPopupSizeParameters {
  /**
   * Whether the navigation menu is open.
   */
  open: boolean;
  /**
   * The active item's value. A change starts a size transition to the new content.
   */
  value: unknown;
  /**
   * Whether the popup is mounted.
   */
  mounted: boolean;
  /**
   * The popup's transition status.
   */
  transitionStatus: TransitionStatus;
  /**
   * The active content, observed for mutations that change the popup size.
   */
  contentRef: { current: HTMLElement | null };
}

export interface UseNavigationMenuPopupSizeReturnValue {
  /**
   * Connect to the popup. The hook writes its `--popup-width` and `--popup-height` variables.
   */
  popupRef: (element: HTMLElement | null) => void;
  /**
   * Connect to the positioner. The hook writes its `--positioner-width` and
   * `--positioner-height` variables.
   */
  positionerRef: (element: HTMLElement | null) => void;
}

/**
 * Owns the popup and positioner size variables for the whole navigation menu.
 * The popup is shared by every item, so a single owner runs one size transition at a time:
 * starting a new transition (value switch, content mutation, window resize or close) cancels
 * the pending work of the previous one.
 */
export function useNavigationMenuPopupSize(
  parameters: UseNavigationMenuPopupSizeParameters,
): UseNavigationMenuPopupSizeReturnValue {
  const open = () => parameters.open;
  const value = () => parameters.value;
  const mounted = () => parameters.mounted;
  const transitionStatus = () => parameters.transitionStatus;
  const contentRef = parameters.contentRef;

  const [popupElement, setPopupElement] = signal<HTMLElement | null>(null);
  const [positionerElement, setPositionerElement] = signal<HTMLElement | null>(null);

  const sizeFrame = useAnimationFrame();
  const mutationFrame = useAnimationFrame();
  const resizeFrame = useAnimationFrame();
  const runOnceAnimationsFinish = useAnimationsFinished(popupElement);

  // Last rendered popup size, kept by the ResizeObserver. Content has already
  // changed by the time a transition starts, so this is the size to animate from.
  const renderedSizeRef: { current: Size } = { current: EMPTY_SIZE };
  const autoSizeResetRef: { current: AbortController | null } = { current: null };

  const cancelPendingWork = () => {
    sizeFrame.cancel();
    mutationFrame.cancel();
    abortQuietly(autoSizeResetRef.current);
    autoSizeResetRef.current = null;
  };

  function scheduleAutoSizeReset(popup: HTMLElement) {
    const abortController = new AbortController();
    autoSizeResetRef.current = abortController;

    runOnceAnimationsFinish(() => {
      autoSizeResetRef.current = null;
      applyAutoSize(popup);
    }, abortController.signal);
  }

  const transitionToContentSize = (popup: HTMLElement, positioner: HTMLElement, from: Size) => {
    cancelPendingWork();

    const measured = measureWithoutFixedSizes(popup, positioner);
    const target = {
      width: measured.width || renderedSizeRef.current.width,
      height: measured.height || renderedSizeRef.current.height,
    };
    const start = from.width === 0 || from.height === 0 ? target : from;

    setPopupSize(popup, start.width, start.height);
    setPositionerSize(positioner, target.width, target.height);

    sizeFrame.request(() => {
      setPopupSize(popup, target.width, target.height);
      scheduleAutoSizeReset(popup);
    });
  };

  const transitionInterruptedMutation = (
    popup: HTMLElement,
    positioner: HTMLElement,
    from: Size,
  ) => {
    cancelPendingWork();

    if (from.width === 0 || from.height === 0) {
      return;
    }

    setSharedFixedSize(popup, positioner, from.width, from.height);

    mutationFrame.request(() => {
      mutationFrame.request(() => {
        const measured = measureWithoutFixedSizes(popup, positioner);
        const target = {
          width: measured.width || from.width,
          height: measured.height || from.height,
        };

        setSharedFixedSize(popup, positioner, from.width, from.height);

        sizeFrame.request(() => {
          setSharedFixedSize(popup, positioner, target.width, target.height);
          scheduleAutoSizeReset(popup);
        });
      });
    });
  };

  const syncToContentSize = (popup: HTMLElement, positioner: HTMLElement) => {
    cancelPendingWork();

    const measured = measureWithoutFixedSizes(popup, positioner);

    if (measured.width === 0 || measured.height === 0) {
      return;
    }

    renderedSizeRef.current = measured;
    applyAutoSize(popup);
    setPositionerSize(positioner, measured.width, measured.height);
  };

  createEffect(
    () => [mounted(), popupElement(), positionerElement()] as const,
    ([isMounted, popup, positioner]) => {
      if (isMounted) {
        return;
      }

      renderedSizeRef.current = EMPTY_SIZE;

      // A kept-mounted popup still holds the size frozen for its exit transition,
      // which the next open would otherwise animate from.
      if (popup && positioner) {
        clearFixedSizes(popup, positioner);
      }
    },
  );

  createEffect(popupElement, (popup) => {
    if (!popup || typeof ResizeObserver !== 'function') {
      return undefined;
    }

    const resizeObserver = new ResizeObserver(() => {
      renderedSizeRef.current = {
        width: popup.offsetWidth,
        height: popup.offsetHeight,
      };
    });

    resizeObserver.observe(popup);

    return () => {
      resizeObserver.disconnect();
    };
  });

  // The value whose content the popup was last sized for. A value switch has already
  // replaced the content when the layout effect runs, so the popup can no longer be
  // measured for the size to animate from.
  const sizedValueRef: { current: unknown } = { current: null };

  createEffect(
    () => [open(), value(), transitionStatus(), popupElement(), positionerElement()] as const,
    ([isOpen, currentValue, , popup, positioner]) => {
      if (!isOpen || !popup || !positioner) {
        sizedValueRef.current = null;
        return;
      }

      const contentReplaced =
        sizedValueRef.current != null && sizedValueRef.current !== currentValue;
      sizedValueRef.current = currentValue;

      const currentSize = getCurrentSize(popup, contentReplaced ? renderedSizeRef.current : null);
      transitionToContentSize(popup, positioner, currentSize);
    },
  );

  // Freeze the last positioner size on close so the exit transition has a stable
  // size to animate from, including controlled closes that skip the interaction path.
  createEffect(
    () => [open(), popupElement(), positionerElement()] as const,
    ([isOpen, popup, positioner]) => {
      if (isOpen || !positioner || !popup) {
        return;
      }

      cancelPendingWork();

      const { style } = positioner;
      const positionerWidth = style.getPropertyValue(
        NavigationMenuPositionerCssVars.positionerWidth,
      );
      const positionerHeight = style.getPropertyValue(
        NavigationMenuPositionerCssVars.positionerHeight,
      );
      const width = parseFloat(positionerWidth);
      const height = parseFloat(positionerHeight);

      if (width > 0 && height > 0) {
        setSharedFixedSize(popup, positioner, width, height);
      }
    },
  );

  createEffect(
    () => [open(), popupElement(), positionerElement()] as const,
    ([isOpen, popup, positioner]) => {
      if (!isOpen || !popup || !positioner) {
        return undefined;
      }

      const win = ownerWindow(positioner);
      const unsubscribe = addEventListener(win, 'resize', () => {
        resizeFrame.request(() => syncToContentSize(popup, positioner));
      });

      return () => {
        resizeFrame.cancel();
        unsubscribe();
      };
    },
  );

  createEffect(
    () =>
      [open(), value(), popupElement(), positionerElement(), transitionStatus()] as const,
    ([isOpen, , popup, positioner, status]) => {
      let mutationObserver: MutationObserver | null = null;
      let disposed = false;

      // Solid: see the file header.
      const attach = () => {
        if (disposed) {
          return;
        }

        // Passive effects run after every layout effect, so the active content has
        // claimed the shared ref by now regardless of where it renders in the tree.
        const observedElement = contentRef.current;

        if (
          !isOpen ||
          !observedElement ||
          !popup ||
          !positioner ||
          typeof MutationObserver !== 'function'
        ) {
          return;
        }

        mutationObserver = new MutationObserver(() => {
          if (isStartingTransition(popup, status)) {
            syncToContentSize(popup, positioner);
            return;
          }

          if (hasFixedPopupSize(popup)) {
            transitionInterruptedMutation(popup, positioner, {
              width: popup.offsetWidth || renderedSizeRef.current.width,
              height: popup.offsetHeight || renderedSizeRef.current.height,
            });
          } else {
            transitionToContentSize(popup, positioner, renderedSizeRef.current);
          }
        });

        mutationObserver.observe(observedElement, {
          childList: true,
          subtree: true,
          characterData: true,
          // `keepMounted` submenu switches update dimensions by toggling hidden
          // content rather than inserting or removing content nodes.
          attributes: true,
          attributeFilter: ['hidden'],
        });
      };

      if (contentRef.current) {
        attach();
      } else {
        queueMicrotask(attach);
      }

      return () => {
        disposed = true;
        mutationObserver?.disconnect();
      };
    },
  );

  onCleanup(cancelPendingWork);

  return {
    popupRef: (element) => setPopupElement(element),
    positionerRef: (element) => setPositionerElement(element),
  };
}

/**
 * The status in the observer's closure can be stale, so the popup's starting style
 * attribute is checked as well.
 */
function isStartingTransition(popup: Readonly<HTMLElement>, transitionStatus: TransitionStatus) {
  return (
    transitionStatus === 'starting' ||
    popup.hasAttribute(TransitionStatusDataAttributes.startingStyle)
  );
}

function hasFixedPopupSize(popup: HTMLElement) {
  const width = popup.style.getPropertyValue(NavigationMenuPopupCssVars.popupWidth);
  const height = popup.style.getPropertyValue(NavigationMenuPopupCssVars.popupHeight);
  return width !== '' && width !== 'auto' && height !== '' && height !== 'auto';
}

/**
 * While a size transition is running the popup has fixed size variables, so its
 * rendered size is the in-flight animated size. Otherwise the popup is sized by its
 * content, so after the content was replaced the last observed size is used instead.
 */
function getCurrentSize(popup: HTMLElement, sizeBeforeContentChange: Size | null): Size {
  const canMeasure =
    hasFixedPopupSize(popup) ||
    sizeBeforeContentChange == null ||
    sizeBeforeContentChange.width === 0 ||
    sizeBeforeContentChange.height === 0;

  return canMeasure ? getCssDimensions(popup) : sizeBeforeContentChange;
}

function applyAutoSize(popup: HTMLElement) {
  popup.style.setProperty(NavigationMenuPopupCssVars.popupWidth, 'auto');
  popup.style.setProperty(NavigationMenuPopupCssVars.popupHeight, 'auto');
}

function clearFixedSizes(popup: HTMLElement, positioner: HTMLElement) {
  popup.style.removeProperty(NavigationMenuPopupCssVars.popupWidth);
  popup.style.removeProperty(NavigationMenuPopupCssVars.popupHeight);
  positioner.style.removeProperty(NavigationMenuPositionerCssVars.positionerWidth);
  positioner.style.removeProperty(NavigationMenuPositionerCssVars.positionerHeight);
}

function measureWithoutFixedSizes(popup: HTMLElement, positioner: HTMLElement) {
  clearFixedSizes(popup, positioner);
  return getCssDimensions(popup);
}
