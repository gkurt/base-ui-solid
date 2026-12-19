// Port of packages/react/src/drawer/popup/DrawerPopup.tsx
//
// Solid: a plain function component; the component's `ref` stays in the element props. Store and
// context reads are accessors or getters, the state is a getter object, and the inline style is a
// getter recomputed from them. Layout effects become two-phase effects; the nested swipe progress
// subscription has stable deps upstream, so it runs once in `onSettled`. Solid never calls refs
// with `null`, so the popup clears `popupRef` and `popupElement` in `onCleanup` when it unmounts.
import { createEffect, omit, onCleanup, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { error } from '../../base-utils/error';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { signal } from '../../base-utils/signal';
import { FloatingFocusManager } from '../../utils/popups/focus/FloatingFocusManager';
import { useDialogRootContext } from '../../dialog/root/DialogRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import * as DrawerBackdropCssVars from '../backdrop/DrawerBackdropCssVars';
import * as DrawerPopupCssVars from './DrawerPopupCssVars';
import * as DrawerPopupDataAttributes from './DrawerPopupDataAttributes';
import { useDialogPortalContext } from '../../dialog/portal/DialogPortalContext';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useDialogPopupKeyDown } from '../../dialog/popup/useDialogPopupKeyDown';
import { useDrawerRootContext } from '../root/DrawerRootContext';
import type { DrawerSwipeDirection } from '../root/DrawerRootContext';
import { getSnapPointSwipeMovement, useDrawerSnapPoints } from '../root/useDrawerSnapPoints';
import { useDrawerViewportContext } from '../viewport/DrawerViewportContext';
import { FOCUSABLE_POPUP_PROPS } from '../../utils/popups/popupStoreUtils';

// Module-level flag to ensure we only register the CSS properties once,
// regardless of how many Drawer components are mounted.
let drawerSwipeVarsRegistered = false;

/**
 * Removes inheritance of high-frequency drawer swipe CSS variables, which
 * reduces style recalculation cost in complex drawers with deep subtrees.
 * See https://motion.dev/blog/web-animation-performance-tier-list
 * under the "Improving CSS variable performance" section.
 */
function removeCSSVariableInheritance() {
  if (drawerSwipeVarsRegistered) {
    return;
  }

  // Intentionally keep inheritance disabled on WebKit as well. Safari doesn't support
  // opting descendants back in via `--var: inherit` for custom properties registered
  // with `inherits: false`, but Drawer does not rely on descendant access to these vars
  // (unlike ScrollArea), so we keep the performance optimization enabled.
  if (typeof CSS !== 'undefined' && 'registerProperty' in CSS) {
    [
      [DrawerPopupCssVars.swipeMovementX, '<length>', '0px'],
      [DrawerPopupCssVars.swipeMovementY, '<length>', '0px'],
      [DrawerPopupCssVars.snapPointOffset, '<length>', '0px'],
      [DrawerBackdropCssVars.swipeProgress, '<number>', '0'],
      [DrawerPopupCssVars.swipeStrength, '<number>', '1'],
    ].forEach(([name, syntax, initialValue]) => {
      try {
        CSS.registerProperty({ name, syntax, inherits: false, initialValue });
      } catch {
        /* ignore already-registered */
      }
    });
  }

  drawerSwipeVarsRegistered = true;
}

const stateAttributesMapping: StateAttributesMapping<DrawerPopupState> = {
  ...popupTransitionStateMapping,
  expanded(value) {
    return value ? { [DrawerPopupDataAttributes.expanded]: '' } : null;
  },
  nestedDrawerOpen(value) {
    return value ? { [DrawerPopupDataAttributes.nestedDrawerOpen]: '' } : null;
  },
  nestedDrawerSwiping(value) {
    return value ? { [DrawerPopupDataAttributes.nestedDrawerSwiping]: '' } : null;
  },
  swipeDirection(value) {
    return { [DrawerPopupDataAttributes.swipeDirection]: value };
  },
  swiping(value) {
    return value ? { [DrawerPopupDataAttributes.swiping]: '' } : null;
  },
};

/**
 * A container for the drawer contents.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Drawer](https://base-ui.com/react/components/drawer)
 */
export function DrawerPopup(componentProps: DrawerPopup.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'finalFocus',
    'initialFocus',
    'id',
  );

  const store = useDialogRootContext();
  const onKeyDown = useDialogPopupKeyDown();
  const popupRef = store.context.popupRef;

  const drawerRootContext = useDrawerRootContext();
  const {
    nestedSwipeProgressStore,
    onPopupHeightChange,
    notifyParentFrontmostHeight,
    notifyParentHasNestedDrawer,
  } = drawerRootContext;
  const swipeDirection = () => drawerRootContext.swipeDirection;
  const frontmostHeight = () => drawerRootContext.frontmostHeight;
  const hasNestedDrawer = () => drawerRootContext.hasNestedDrawer;
  const nestedSwiping = () => drawerRootContext.nestedSwiping;

  const descriptionElementId = store.useState('descriptionElementId');
  const disablePointerDismissal = store.useState('disablePointerDismissal');
  const rootPopupProps = store.useState('popupProps');
  const modal = store.useState('modal');
  const mounted = store.useState('mounted');
  const nested = store.useState('nested');
  const nestedOpenDrawerCount = store.useState('nestedOpenDrawerCount');
  const transitionStatus = store.useState('transitionStatus');
  const open = store.useState('open');
  const openMethod = store.useState('openMethod');
  const titleElementId = store.useState('titleElementId');
  const role = store.useState('role');
  const defaultPopupId = store.useState('defaultPopupId');

  const popupId = () => componentProps.id ?? defaultPopupId();

  const swipe = useDrawerViewportContext();
  useDialogPortalContext();
  const { snapPoints, activeSnapPoint, activeSnapPointOffset } = useDrawerSnapPoints();

  const nestedDrawerOpen = () => nestedOpenDrawerCount() > 0;
  const swiping = () => swipe?.swiping ?? false;
  const swipeStrength = () => swipe?.swipeStrength;

  const [popupHeight, setPopupHeight] = signal(0);
  const popupHeightRef = { current: 0 };

  /* istanbul ignore else -- process.env.NODE_ENV is a build-time constant. */
  if (process.env.NODE_ENV !== 'production') {
    onSettled(() => {
      if (swipe) {
        return;
      }

      const message =
        '<Drawer.Popup> expected to be rendered within <Drawer.Viewport>. Omitting the ' +
        'viewport disables drawer swipe handling and touch scroll locking. Wrap ' +
        '<Drawer.Popup> in <Drawer.Viewport>.';
      error(message);
    });
  }

  // Solid: called from effects and the resize observer, so the context values are read untracked.
  const measureHeight = () => {
    const popupElement = popupRef.current;
    if (!popupElement) {
      return;
    }

    const offsetHeight = popupElement.offsetHeight;

    untrack(() => {
      // Only skip while the element is still actually stretched beyond its last measured height.
      if (
        popupHeightRef.current > 0 &&
        frontmostHeight() > popupHeightRef.current &&
        offsetHeight > popupHeightRef.current
      ) {
        return;
      }

      // Keep the last measured height while a nested drawer is present.
      if (!(popupHeightRef.current > 0 && hasNestedDrawer())) {
        if (offsetHeight === popupHeightRef.current) {
          return;
        }

        popupHeightRef.current = offsetHeight;
      }

      setPopupHeight(popupHeightRef.current);
      onPopupHeightChange(popupHeightRef.current);
    });
  };

  createEffect(
    () => [mounted(), nestedDrawerOpen()] as const,
    ([isMounted]) => {
      if (!isMounted) {
        popupHeightRef.current = 0;
        setPopupHeight(0);
        onPopupHeightChange(0);
        return undefined;
      }

      const popupElement = popupRef.current;
      if (!popupElement) {
        return undefined;
      }

      removeCSSVariableInheritance();
      measureHeight();

      if (typeof ResizeObserver !== 'function') {
        return undefined;
      }

      const resizeObserver = new ResizeObserver(measureHeight);

      resizeObserver.observe(popupElement);
      return () => {
        resizeObserver.disconnect();
      };
    },
  );

  onSettled(() => {
    const syncNestedSwipeProgress = () => {
      const popupElement = popupRef.current;
      if (!popupElement) {
        return;
      }

      const progress = nestedSwipeProgressStore.getSnapshot();
      popupElement.style.setProperty(
        DrawerBackdropCssVars.swipeProgress,
        progress > 0 ? `${progress}` : '0',
      );
    };

    syncNestedSwipeProgress();
    const unsubscribe = nestedSwipeProgressStore.subscribe(syncNestedSwipeProgress);
    const popupElement = popupRef.current;

    return () => {
      unsubscribe();
      if (popupElement) {
        popupElement.style.setProperty(DrawerBackdropCssVars.swipeProgress, '0');
      }
    };
  });

  createEffect(
    () => [frontmostHeight(), open()] as const,
    ([height, isOpen]) => {
      if (!isOpen) {
        return undefined;
      }

      notifyParentFrontmostHeight?.(height);

      return () => {
        notifyParentFrontmostHeight?.(0);
      };
    },
  );

  if (notifyParentHasNestedDrawer) {
    createEffect(
      () => open() || transitionStatus() === 'ending',
      (present) => {
        notifyParentHasNestedDrawer(present);

        return () => {
          notifyParentHasNestedDrawer(false);
        };
      },
    );
  }

  useOpenChangeComplete({
    get open() {
      return open();
    },
    ref: popupRef,
    onComplete() {
      if (untrack(open)) {
        store.context.onOpenChangeComplete?.(true);
      }
    },
  });

  const resolvedInitialFocus = () =>
    componentProps.initialFocus === undefined ? popupRef : componentProps.initialFocus;

  const setPopupElement = store.useStateSetter('popupElement');

  // Solid: refs are never called with `null` (see the file header).
  let popupElement: HTMLElement | null = null;
  onCleanup(() => {
    if (popupRef.current === popupElement) {
      popupRef.current = null;
    }
    if (store.state.popupElement === popupElement) {
      setPopupElement(null);
    }
  });

  const state: DrawerPopupState = {
    get open() {
      return open();
    },
    get nested() {
      return nested();
    },
    get transitionStatus() {
      return transitionStatus();
    },
    get expanded() {
      return activeSnapPoint() === 1;
    },
    get nestedDrawerOpen() {
      return nestedDrawerOpen();
    },
    get nestedDrawerSwiping() {
      return nestedSwiping();
    },
    get swipeDirection() {
      return swipeDirection();
    },
    get swiping() {
      return swiping();
    },
  };

  const getStyle = (): JSX.CSSProperties => {
    const direction = swipeDirection();
    const points = snapPoints();
    const offset = activeSnapPointOffset();
    const isSwiping = swiping();
    const height = popupHeight();
    const frontmost = frontmostHeight();
    const strength = swipeStrength();

    // The measured height only applies while a nested drawer is present or the popup is closing.
    const usesMeasuredHeight = hasNestedDrawer() || transitionStatus() === 'ending';

    const shouldApplySnapPoints =
      points && points.length > 0 && (direction === 'down' || direction === 'up');
    let snapPointOffsetValue = 0;
    if (shouldApplySnapPoints && offset !== null) {
      snapPointOffsetValue = direction === 'up' ? -offset : offset;
    }

    let dragStyles: Record<string, any> = swipe ? swipe.getDragStyles() : {};
    if (shouldApplySnapPoints && direction === 'down') {
      const movementValue = Number.parseFloat(
        String(dragStyles[DrawerPopupCssVars.swipeMovementY]),
      );

      // The movement variable is always present when its value parses, so overriding it keeps the
      // style order.
      dragStyles = {
        ...dragStyles,
        transform: undefined,
        ...(isSwiping &&
          Number.isFinite(movementValue) && {
            [DrawerPopupCssVars.swipeMovementY]: `${getSnapPointSwipeMovement(
              offset ?? 0,
              movementValue,
            )}px`,
          }),
      };
    }

    return {
      ...dragStyles,
      [DrawerBackdropCssVars.swipeProgress]: '0',
      [DrawerPopupCssVars.nestedDrawers]: nestedOpenDrawerCount(),
      [DrawerPopupCssVars.height]: height && usesMeasuredHeight ? `${height}px` : undefined,
      [DrawerPopupCssVars.snapPointOffset]: `${snapPointOffsetValue}px`,
      [DrawerPopupCssVars.frontmostHeight]: frontmost ? `${frontmost}px` : undefined,
      [DrawerPopupCssVars.swipeStrength]:
        strength && Number.isFinite(strength) && strength > 0 ? `${strength}` : '1',
    } as JSX.CSSProperties;
  };

  const element = useRenderElement('div', componentProps, {
    state,
    props: [
      createLiveProps(() => rootPopupProps() as Record<string, any>),
      {
        get id() {
          return popupId();
        },
        get 'aria-labelledby'() {
          return titleElementId();
        },
        get 'aria-describedby'() {
          return descriptionElementId();
        },
        get role() {
          return role();
        },
        ...FOCUSABLE_POPUP_PROPS,
        get hidden() {
          return !mounted();
        },
        onKeyDown,
        get style() {
          return getStyle();
        },
      },
      elementProps,
    ],
    ref: [
      popupRef,
      (node: HTMLElement) => {
        popupElement = node;
      },
      setPopupElement,
    ],
    stateAttributesMapping,
  });

  return (
    <FloatingFocusManager
      store={store}
      openInteractionType={openMethod()}
      disabled={!mounted()}
      closeOnFocusOut={!disablePointerDismissal()}
      initialFocus={resolvedInitialFocus()}
      returnFocus={componentProps.finalFocus}
      modal={modal() !== false}
      restoreFocus="popup"
    >
      {element}
    </FloatingFocusManager>
  );
}

export interface DrawerPopupProps extends BaseUIComponentProps<'div', DrawerPopupState> {
  /**
   * Determines the element to focus when the drawer is opened.
   *
   * - `false`: Do not move focus.
   * - `true`: Move focus based on the default behavior (first tabbable element or popup).
   * - `RefObject`: Move focus to the ref element.
   * - `function`: Called with the interaction type (`mouse`, `touch`, `pen`, or `keyboard`).
   *   Return an element to focus, `true` to use the default behavior, or `false`/`undefined` to do nothing.
   */
  initialFocus?:
    | boolean
    | { current: HTMLElement | null }
    | ((openType: InteractionType) => boolean | HTMLElement | null | void)
    | undefined;
  /**
   * Determines the element to focus when the drawer is closed.
   *
   * - `false`: Do not move focus.
   * - `true`: Move focus based on the default behavior (trigger or previously focused element).
   * - `RefObject`: Move focus to the ref element.
   * - `function`: Called with the interaction type (`mouse`, `touch`, `pen`, or `keyboard`).
   *   Return an element to focus, `true` to use the default behavior, or `false`/`undefined` to do nothing.
   */
  finalFocus?:
    | boolean
    | { current: HTMLElement | null }
    | ((closeType: InteractionType) => boolean | HTMLElement | null | void)
    | undefined;
}

export interface DrawerPopupState {
  /**
   * Whether the drawer is currently open.
   */
  open: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * Whether the active snap point is the full-height expanded state.
   */
  expanded: boolean;
  /**
   * Whether the drawer is nested within a parent drawer.
   */
  nested: boolean;
  /**
   * Whether the drawer has nested drawers open.
   */
  nestedDrawerOpen: boolean;
  /**
   * Whether a nested drawer is currently being swiped.
   */
  nestedDrawerSwiping: boolean;
  /**
   * The swipe direction used to dismiss the drawer.
   */
  swipeDirection: DrawerSwipeDirection;
  /**
   * Whether the drawer is being swiped.
   */
  swiping: boolean;
}

export namespace DrawerPopup {
  export type Props = DrawerPopupProps;
  export type State = DrawerPopupState;
}
