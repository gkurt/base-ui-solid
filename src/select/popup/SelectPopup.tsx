// Port of packages/react/src/select/popup/SelectPopup.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props.
// - Layout effects become two-phase effects whose compute reads upstream's dependencies; their
//   bodies read everything else untracked.
// - `React.useImperativeHandle` on `scrollHandlerRef` becomes an assignment, cleared on cleanup.
// - The default props whose key set changes (`listElement`, `alignItemWithTriggerActive`) are a
//   live props object; the handlers keep one identity.
// - Styles are `JSX.CSSProperties` (kebab-case names) and `className` is `class`.
// - Solid never calls refs with `null`, so the popup clears `popupRef` and `popupElement` in
//   `onCleanup`.
import { createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { rectToClientRect } from '@floating-ui/utils';
import { platform as floatingPlatform } from '@floating-ui/dom';
import type { ClientRectObject } from '@floating-ui/dom';
import { addEventListener } from '../../base-utils/addEventListener';
import { platform } from '../../base-utils/platform';
import { ownerDocument, ownerWindow } from '../../base-utils/owner';
import { useAnimationFrame } from '../../base-utils/useAnimationFrame';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { clamp } from '../../base-utils/clamp';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { FloatingFocusManager } from '../../utils/popups/focus/FloatingFocusManager';
import type { FloatingFocusManagerProps } from '../../utils/popups/focus/FloatingFocusManager';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useSelectRootContext } from '../root/SelectRootContext';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import type { Side, Align } from '../../internals/useAnchorPositioning';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useSelectPositionerContext } from '../positioner/SelectPositionerContext';
import { styleDisableScrollbar } from '../../utils/styles';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useRenderElement } from '../../internals/useRenderElement';
import { clearStyles, getMaxScrollTop, LIST_FUNCTIONAL_STYLES } from './utils';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { useToolbarRootContext } from '../../toolbar/root/ToolbarRootContext';
import { COMPOSITE_KEYS } from '../../internals/composite/composite';
import { getDisabledMountTransitionStyles } from '../../internals/getDisabledMountTransitionStyles';
import { SCROLL_EDGE_TOLERANCE_PX } from '../../utils/scrollEdges';
import { useCSPContext } from '../../internals/csp-context/CSPContext';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import * as SelectPositionerCssVars from '../positioner/SelectPositionerCssVars';
import { useSelectFilterImpl } from '../filter-root/SelectFilterContext';

interface SelectPopupPlainProps extends SelectPopupProps {
  /** A filter root's own initial focus target; the plain default focuses the highlighted item. */
  initialFocus?: FloatingFocusManagerProps['initialFocus'] | undefined;
}

export function SelectPopupPlain(componentProps: SelectPopupPlainProps): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'finalFocus',
    'initialFocus',
  );

  const store = useSelectRootContext();
  const multiple = store.useState('multiple');
  const readOnly = store.useState('readOnly');
  const highlightItemOnHover = store.useState('highlightItemOnHover');
  const positionerContext = useSelectPositionerContext();
  const alignItemWithTriggerActive = () => positionerContext.alignItemWithTriggerActive;
  const insideToolbar = useToolbarRootContext(true) != null;
  const direction = useDirection();

  const { nonce, disableStyleElements } = useCSPContext();

  const id = store.useState('id');
  const open = store.useState('open');
  const openMethod = store.useState('openMethod');
  const instantType = store.useState('instantType');
  const mounted = store.useState('mounted');
  const popupProps = store.useState('popupProps');
  const transitionStatus = store.useState('transitionStatus');
  const triggerElement = store.useState('triggerElement');
  const positionerElement = store.useState('positionerElement');
  const listElement = store.useState('listElement');
  const reachedMaxHeightRef = { current: false };
  const initialPlacedRef = { current: false };
  const originalPositionerStylesRef: { current: JSX.CSSProperties } = { current: {} };

  const scrollArrowFrame = useAnimationFrame();

  const handleScroll = (scroller: HTMLDivElement) => {
    const currentPositionerElement = untrack(positionerElement);
    if (
      !currentPositionerElement ||
      !store.context.popupRef.current ||
      !initialPlacedRef.current
    ) {
      return;
    }

    const isTopPositioned = currentPositionerElement.style.top === '0px';
    const isBottomPositioned = currentPositionerElement.style.bottom === '0px';

    if (
      reachedMaxHeightRef.current ||
      !untrack(alignItemWithTriggerActive) ||
      (!isTopPositioned && !isBottomPositioned)
    ) {
      store.context.handleScrollArrowVisibility(scroller);
      return;
    }

    const scale = getScale(currentPositionerElement);
    const currentHeight = currentPositionerElement.getBoundingClientRect().height / scale.y;
    const doc = ownerDocument(currentPositionerElement);
    const win = ownerWindow(currentPositionerElement);
    const positionerStyles = win.getComputedStyle(currentPositionerElement);
    const marginTop = parseFloat(positionerStyles.marginTop);
    const marginBottom = parseFloat(positionerStyles.marginBottom);
    const maxPopupHeight = getMaxPopupHeight(win.getComputedStyle(store.context.popupRef.current));
    const maxAvailableHeight = Math.min(
      doc.documentElement.clientHeight - marginTop - marginBottom,
      maxPopupHeight,
    );

    const scrollTop = scroller.scrollTop;
    const maxScrollTop = getMaxScrollTop(scroller);

    // `Infinity` requests a scroll to the recomputed maximum offset.
    let nextScrollTop: number | null = null;

    const setHeight = (height: number) => {
      currentPositionerElement.style.height = `${height}px`;
    };

    const diff = isTopPositioned ? maxScrollTop - scrollTop : scrollTop;
    const nextHeight = Math.min(currentHeight + diff, maxAvailableHeight);

    if (diff <= SCROLL_EDGE_TOLERANCE_PX) {
      const heightDelta = clamp(diff, 0, maxAvailableHeight - currentHeight);
      if (heightDelta > 0) {
        // Consume the remaining scroll in height.
        setHeight(currentHeight + heightDelta);
      }
      scroller.scrollTop = isTopPositioned ? maxScrollTop : 0;
      if (maxAvailableHeight - (currentHeight + heightDelta) <= SCROLL_EDGE_TOLERANCE_PX) {
        reachedMaxHeightRef.current = true;
      }
      store.context.handleScrollArrowVisibility(scroller);
      return;
    }

    if (maxAvailableHeight - nextHeight > SCROLL_EDGE_TOLERANCE_PX) {
      nextScrollTop = isTopPositioned ? Infinity : 0;
    } else if (isBottomPositioned && scrollTop < maxScrollTop) {
      const overshoot = currentHeight + diff - maxAvailableHeight;
      nextScrollTop = scrollTop - (diff - overshoot);
    }

    const nextPositionerHeight = Math.ceil(nextHeight);

    if (nextPositionerHeight !== 0) {
      setHeight(nextPositionerHeight);
    }

    if (nextScrollTop != null) {
      // Recompute bounds after resizing (clientHeight likely changed).
      const target = clamp(nextScrollTop, 0, getMaxScrollTop(scroller));

      // Avoid adjustments that re-trigger scroll events forever.
      if (Math.abs(scroller.scrollTop - target) > SCROLL_EDGE_TOLERANCE_PX) {
        scroller.scrollTop = target;
      }
    }

    if (nextPositionerHeight >= maxAvailableHeight - SCROLL_EDGE_TOLERANCE_PX) {
      reachedMaxHeightRef.current = true;
    }

    store.context.handleScrollArrowVisibility(scroller);
  };

  // React.useImperativeHandle
  store.context.scrollHandlerRef.current = handleScroll;
  onCleanup(() => {
    if (store.context.scrollHandlerRef.current === handleScroll) {
      store.context.scrollHandlerRef.current = null;
    }
  });

  useOpenChangeComplete({
    get open() {
      return open();
    },
    ref: store.context.popupRef,
    onComplete() {
      if (untrack(open)) {
        store.context.onOpenChangeComplete?.(true);
      }
    },
  });

  const state: SelectPopupState = {
    get open() {
      return open();
    },
    get transitionStatus() {
      return transitionStatus();
    },
    get side() {
      return positionerContext.side;
    },
    get align() {
      return positionerContext.align;
    },
    get instant() {
      return instantType();
    },
  };

  createEffect(positionerElement, (currentPositionerElement) => {
    if (
      !currentPositionerElement ||
      !store.context.popupRef.current ||
      Object.keys(originalPositionerStylesRef.current).length
    ) {
      return;
    }

    originalPositionerStylesRef.current = {
      top: currentPositionerElement.style.top || '0',
      left: currentPositionerElement.style.left || '0',
      right: currentPositionerElement.style.right,
      height: currentPositionerElement.style.height,
      bottom: currentPositionerElement.style.bottom,
      'min-height': currentPositionerElement.style.minHeight,
      'max-height': currentPositionerElement.style.maxHeight,
      'margin-top': currentPositionerElement.style.marginTop,
      'margin-bottom': currentPositionerElement.style.marginBottom,
    };
  });

  createEffect(
    () => [open(), alignItemWithTriggerActive(), positionerElement()] as const,
    ([isOpen, isAlignItemWithTriggerActive, currentPositionerElement]) => {
      if (isOpen || isAlignItemWithTriggerActive) {
        return;
      }

      initialPlacedRef.current = false;
      reachedMaxHeightRef.current = false;
      clearStyles(currentPositionerElement, originalPositionerStylesRef.current);
    },
  );

  createEffect(
    () =>
      [
        open(),
        positionerElement(),
        triggerElement(),
        alignItemWithTriggerActive(),
        listElement(),
        highlightItemOnHover(),
        direction(),
        positionerContext.isPositioned,
      ] as const,
    ([
      isOpen,
      currentPositionerElement,
      currentTriggerElement,
      isAlignItemWithTriggerActive,
      currentListElement,
      isHighlightItemOnHover,
      currentDirection,
      isPositioned,
    ]) => {
      untrack(() => {
        const popupElement = store.context.popupRef.current;

        // Wait for Floating UI's first positioning pass before reading DOM geometry.
        // We replace the final coordinates for aligned selects, but still need middleware
        // like `size()` to set CSS variables such as `--anchor-width`.
        if (
          !isOpen ||
          !currentTriggerElement ||
          !currentPositionerElement ||
          !popupElement ||
          (isAlignItemWithTriggerActive && !isPositioned) ||
          store.state.transitionStatus === 'ending'
        ) {
          return;
        }

        initialPlacedRef.current = true;
        popupElement.style.removeProperty(SelectPositionerCssVars.transformOrigin);

        if (!isAlignItemWithTriggerActive) {
          // The wrapper supplies the scroller: the list owns scrolling once it has mounted, and
          // this effect re-runs (cancelling the stale frame) when that happens.
          scrollArrowFrame.request(() =>
            store.context.handleScrollArrowVisibility(currentListElement || popupElement),
          );
          return;
        }

        // Ensure we remove any transforms that can affect the location of the popup
        // and therefore the calculations.
        const restoreTransformStyles = unsetTransformStyles(popupElement);

        try {
          const { selectedIndex } = store.state;
          let textElement =
            selectedIndex === null
              ? null
              : (store.context.itemTextRefsRef.current[selectedIndex]?.current ?? null);

          if (!textElement?.isConnected) {
            const hasSelectedValue = store.select('hasSelectedValue');
            textElement =
              !hasSelectedValue && store.context.firstItemTextRef.current?.isConnected
                ? store.context.firstItemTextRef.current
                : null;
          }

          const valueElement = store.context.valueRef.current;

          const win = ownerWindow(currentPositionerElement);
          const positionerStyles = win.getComputedStyle(currentPositionerElement);
          const popupStyles = win.getComputedStyle(popupElement);

          const doc = ownerDocument(currentTriggerElement);
          const scale = getScale(currentTriggerElement);
          const triggerRect = normalizeRect(currentTriggerElement.getBoundingClientRect(), scale);

          const positionerRect = normalizeRect(
            currentPositionerElement.getBoundingClientRect(),
            scale,
          );
          const triggerHeight = triggerRect.height;
          const scroller = currentListElement || popupElement;
          const scrollHeight = scroller.scrollHeight;

          const borderBottom = parseFloat(popupStyles.borderBottomWidth);
          // The `|| N` fallbacks cover an unset/`auto` value (parses to `NaN`). Note a literal `0`
          // also resolves to the fallback, so an explicit `margin: 0` or `min-height: 0` still
          // takes the default below.
          const marginTop = parseFloat(positionerStyles.marginTop) || 10;
          const marginBottom = parseFloat(positionerStyles.marginBottom) || 10;
          const minHeight = parseFloat(positionerStyles.minHeight) || 100;
          const maxPopupHeight = getMaxPopupHeight(popupStyles);

          const paddingLeft = 5;
          const paddingRight = 5;
          const triggerCollisionThreshold = 20;

          const viewportHeight = doc.documentElement.clientHeight - marginTop - marginBottom;
          const viewportWidth = doc.documentElement.clientWidth;
          const availableSpaceBeneathTrigger = viewportHeight - triggerRect.bottom + triggerHeight;

          let textRect: ClientRectObject | undefined;
          let alignedLeft =
            currentDirection === 'rtl'
              ? triggerRect.right - positionerRect.width
              : triggerRect.left;
          let offsetY = 0;

          if (textElement && valueElement) {
            const valueRect = normalizeRect(valueElement.getBoundingClientRect(), scale);
            textRect = normalizeRect(textElement.getBoundingClientRect(), scale);

            alignedLeft =
              positionerRect.left +
              (currentDirection === 'rtl'
                ? valueRect.right - textRect.right
                : valueRect.left - textRect.left);
            const valueCenterFromTriggerTop =
              valueRect.top - triggerRect.top + valueRect.height / 2;
            const textCenterFromPositionerTop =
              textRect.top - positionerRect.top + textRect.height / 2;

            offsetY = textCenterFromPositionerTop - valueCenterFromTriggerTop;
          }

          const idealHeight = availableSpaceBeneathTrigger + offsetY + marginBottom + borderBottom;
          let height = Math.min(viewportHeight, idealHeight);
          const maxHeight = viewportHeight - marginTop - marginBottom;
          const scrollTop = idealHeight - height;

          const maxRight = viewportWidth - paddingRight;

          currentPositionerElement.style.left = `${clamp(
            alignedLeft,
            paddingLeft,
            maxRight - positionerRect.width,
          )}px`;
          currentPositionerElement.style.height = `${height}px`;
          // `none` (not the invalid `auto`) so the explicit height governs in align mode and isn't
          // clamped by a `max-height` from user CSS.
          currentPositionerElement.style.maxHeight = 'none';
          currentPositionerElement.style.marginTop = `${marginTop}px`;
          currentPositionerElement.style.marginBottom = `${marginBottom}px`;
          popupElement.style.height = '100%';

          const maxScrollTop = getMaxScrollTop(scroller);
          const isTopPositioned = scrollTop >= maxScrollTop - SCROLL_EDGE_TOLERANCE_PX;

          if (isTopPositioned) {
            height = Math.min(viewportHeight, positionerRect.height) - (scrollTop - maxScrollTop);
          }

          // When the trigger is too close to the top or bottom of the viewport, or the minHeight
          // is reached, we fallback to aligning the popup to the trigger as the UX is poor
          // otherwise.
          const fallbackToAlignPopupToTrigger =
            triggerRect.top < triggerCollisionThreshold ||
            triggerRect.bottom > viewportHeight - triggerCollisionThreshold ||
            Math.ceil(height) + SCROLL_EDGE_TOLERANCE_PX < Math.min(scrollHeight, minHeight);

          // Safari doesn't position the popup correctly when pinch-zoomed.
          const isPinchZoomed = (win.visualViewport?.scale ?? 1) !== 1 && platform.engine.webkit;

          if (fallbackToAlignPopupToTrigger || isPinchZoomed) {
            clearStyles(currentPositionerElement, originalPositionerStylesRef.current);
            // Solid: the switch is decided from layout and turns off a value this effect reads, so
            // it is written after the flush (still before paint) instead of from the effect itself
            // (`EFFECT_WRITES_OWN_SOURCE`). Upstream sets the state from its layout effect.
            queueMicrotask(() => {
              positionerContext.setControlledAlignItemWithTrigger(false);
            });
            return;
          }

          const initialHeight = Math.max(minHeight, height);

          if (isTopPositioned) {
            const topOffset = Math.max(0, viewportHeight - idealHeight);
            currentPositionerElement.style.top =
              positionerRect.height >= maxHeight ? '0' : `${topOffset}px`;
            currentPositionerElement.style.height = `${height}px`;
            scroller.scrollTop = getMaxScrollTop(scroller);
          } else {
            currentPositionerElement.style.bottom = '0';
            scroller.scrollTop = scrollTop;
          }

          if (textRect) {
            const popupTop = positionerRect.top;
            const popupHeight = positionerRect.height;
            const textCenterY = textRect.top + textRect.height / 2;

            const clampedY = clamp(
              popupHeight > 0 ? ((textCenterY - popupTop) / popupHeight) * 100 : 50,
              0,
              100,
            );

            popupElement.style.setProperty(
              SelectPositionerCssVars.transformOrigin,
              `50% ${clampedY}%`,
            );
          }

          if (initialHeight === viewportHeight || height >= maxPopupHeight) {
            reachedMaxHeightRef.current = true;
          }

          store.context.handleScrollArrowVisibility(scroller);

          if (
            isHighlightItemOnHover &&
            store.state.selectedIndex === null &&
            store.state.activeIndex === null &&
            store.context.listRef.current[0] != null
          ) {
            store.set('activeIndex', 0);
          }
        } finally {
          restoreTransformStyles();
        }
      });
    },
  );

  createEffect(
    () => [alignItemWithTriggerActive(), positionerElement(), open()] as const,
    ([isAlignItemWithTriggerActive, currentPositionerElement, isOpen]) => {
      if (!isAlignItemWithTriggerActive || !currentPositionerElement || !isOpen) {
        return undefined;
      }

      const win = ownerWindow(currentPositionerElement);

      function handleResize(event: UIEvent) {
        store.setOpen(false, createChangeEventDetails(REASONS.windowResize, event));
      }

      return addEventListener(win, 'resize', handleResize);
    },
  );

  const onKeyDown = (event: KeyboardEvent) => {
    if (insideToolbar && COMPOSITE_KEYS.has(event.key)) {
      event.stopPropagation();
    }
  };
  const onScroll = (event: Event & { currentTarget: HTMLDivElement }) => {
    if (store.state.listElement) {
      return;
    }
    handleScroll(event.currentTarget);
  };

  const defaultProps: HTMLProps = createLiveProps(() => {
    const currentListElement = listElement();
    const isAlignItemWithTriggerActive = alignItemWithTriggerActive();
    return {
      ...(currentListElement
        ? {
            role: 'presentation',
          }
        : {
            role: 'listbox',
            'aria-multiselectable': multiple() || undefined,
            'aria-readonly': readOnly() || undefined,
            id: `${id()}-list`,
          }),
      onKeyDown,
      onScroll,
      ...(isAlignItemWithTriggerActive && {
        style: currentListElement ? { height: '100%' } : LIST_FUNCTIONAL_STYLES,
      }),
      class:
        !currentListElement && isAlignItemWithTriggerActive
          ? styleDisableScrollbar.className
          : undefined,
    } as HTMLProps;
  });

  const setPopupElement = store.useStateSetter('popupElement');

  // Solid: refs are never called with `null` (see the file header).
  let popupElement: HTMLDivElement | null = null;
  onCleanup(() => {
    if (store.context.popupRef.current === popupElement) {
      store.context.popupRef.current = null;
    }
    if (popupElement && store.state.popupElement === popupElement) {
      setPopupElement(null);
    }
    popupElement = null;
  });

  const element = useRenderElement('div', componentProps, {
    ref: [
      store.context.popupRef,
      (node: HTMLDivElement) => {
        popupElement = node;
      },
      setPopupElement,
    ],
    state,
    stateAttributesMapping: popupTransitionStateMapping,
    props: [
      createLiveProps(() => popupProps() as HTMLProps),
      defaultProps,
      createLiveProps(() => getDisabledMountTransitionStyles(transitionStatus())),
      elementProps,
    ],
  });

  return (
    <>
      {!disableStyleElements && styleDisableScrollbar.getElement(nonce)}
      <FloatingFocusManager
        store={store}
        modal={false}
        disabled={!mounted()}
        openInteractionType={openMethod()}
        initialFocus={componentProps.initialFocus}
        returnFocus={componentProps.finalFocus}
        restoreFocus
        previousFocusableElement={triggerElement()}
      >
        {element}
      </FloatingFocusManager>
    </>
  );
}

/**
 * A container for the select list.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectPopup(props: SelectPopup.Props): JSX.Element {
  const Popup = useSelectFilterImpl()?.Popup ?? SelectPopupPlain;
  return <Popup {...props} />;
}

export interface SelectPopupProps extends BaseUIComponentProps<'div', SelectPopupState> {
  children?: JSX.Element;
  /**
   * Determines the element to focus when the select popup is closed.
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

export interface SelectPopupState {
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side | 'none';
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * Whether the component is open.
   */
  open: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * Whether transitions should be skipped.
   */
  instant: 'click' | 'dismiss' | undefined;
}

export namespace SelectPopup {
  export type Props = SelectPopupProps;
  export type State = SelectPopupState;
}

function getMaxPopupHeight(popupStyles: CSSStyleDeclaration) {
  const maxHeightStyle = popupStyles.maxHeight;
  return maxHeightStyle.endsWith('px') ? parseFloat(maxHeightStyle) || Infinity : Infinity;
}

function getScale(element: HTMLElement) {
  // The platform API is async-capable, but the DOM platform returns a plain scale object.
  return floatingPlatform.getScale(element) as unknown as { x: number; y: number };
}

function normalizeRect(
  rect: DOMRect | DOMRectReadOnly,
  scale: { x: number; y: number },
): ClientRectObject {
  return rectToClientRect({
    x: rect.x / scale.x,
    y: rect.y / scale.y,
    width: rect.width / scale.x,
    height: rect.height / scale.y,
  });
}

const TRANSFORM_STYLE_RESETS = [
  ['transform', 'none'],
  ['scale', '1'],
  ['translate', '0 0'],
] as const;

type TransformStyleProperty = (typeof TRANSFORM_STYLE_RESETS)[number][0];

function unsetTransformStyles(popupElement: HTMLElement) {
  const { style } = popupElement;
  const originalStyles = {} as Record<TransformStyleProperty, string>;

  for (const [property, value] of TRANSFORM_STYLE_RESETS) {
    originalStyles[property] = style.getPropertyValue(property);
    style.setProperty(property, value, 'important');
  }

  return () => {
    for (const [property] of TRANSFORM_STYLE_RESETS) {
      const originalValue = originalStyles[property];
      if (originalValue) {
        style.setProperty(property, originalValue);
      } else {
        style.removeProperty(property);
      }
    }
  };
}
