// Port of packages/react/src/tooltip/trigger/TooltipTrigger.tsx
//
// Solid: runs once.
// - Props are read lazily; the store is an accessor, since a detached trigger moves from its
//   handle's fallback store to the Root's store when the Root attaches (upstream re-renders).
// - The trigger registers from `useTriggerDataForwarding`'s effect, after the element mounts,
//   instead of from its ref (registering writes store keys the element's own spread reads).
// - `useValueAsRef(disabled)` becomes an untracked read of the accessor.
// - React's bubbling `onFocus` becomes `onFocusIn`, matching `useFocus`.
// - The component's `ref` stays in its element props.
import { createMemo, omit, untrack, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { isElement } from '@floating-ui/utils/dom';
import { useTimeout } from '../../base-utils/useTimeout';
import { closest, contains, getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useTooltipRootContext } from '../root/TooltipRootContext';
import type { BaseUIComponentProps, BaseUIEvent } from '../../internals/types';
import { triggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import { usePopupHandleStore } from '../../utils/popups/usePopupHandleStore';
import { useTriggerDataForwarding } from '../../utils/popups/popupStoreUtils';
import { useBaseUiId } from '../../internals/useBaseUiId';
import type { TooltipHandle } from '../store/TooltipHandle';
import type { TooltipHandleStore } from '../store/TooltipStore';
import { DEFAULT_DELAY_GROUP, useTooltipDelayGroup } from '../provider/TooltipProviderContext';
import { safePolygon } from '../../utils/popups/interactions/safePolygon';
import { useFocus } from '../../utils/popups/interactions/useFocus';
import { useHoverTriggerInteraction } from '../../utils/popups/interactions/useHoverTriggerInteraction';
import { isMouseLikePointerType } from '../../utils/popups/event';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { getHoverIntent } from '../../utils/popups/interactions/hoverIntent';
import type { PopupInteractionStore } from '../../utils/popups/types';
import * as TooltipTriggerDataAttributes from './TooltipTriggerDataAttributes';

import { OPEN_DELAY } from '../utils/constants';

const TOOLTIP_TRIGGER_IDENTIFIER = 'data-base-ui-tooltip-trigger';

type TriggerStore = TooltipHandleStore<unknown>;

function getTargetElement(event: Event): Element | null {
  const target = getTarget(event);
  return isElement(target) ? target : null;
}

/**
 * WORKAROUND(shared bug): `useFocus` takes a fixed store, but a detached trigger's store changes
 * when a Root attaches to its handle (upstream re-runs its effects with the new store). Re-creates
 * the hook under a memo whenever the store changes, which disposes the previous one.
 */
function useWithStore<S, R>(store: Accessor<S>, hook: (store: S) => R): Accessor<R> {
  return createMemo(() => {
    const currentStore = store();
    return untrack(() => hook(currentStore));
  });
}

/**
 * An element to attach the tooltip to.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Tooltip](https://base-ui.com/react/components/tooltip)
 */
export function TooltipTrigger<Payload>(componentProps: TooltipTrigger.Props<Payload>): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'handle',
    'payload',
    'disabled',
    'delay',
    'closeOnClick',
    'closeDelay',
    'id',
  );
  const closeOnClick = () => componentProps.closeOnClick ?? true;

  const rootStore = useTooltipRootContext(true);
  const handleStore = usePopupHandleStore(() => componentProps.handle);
  const store = () => (handleStore() ?? rootStore) as TriggerStore;
  if (!untrack(store)) {
    throw new Error(
      '<Tooltip.Trigger> must be either used within a <Tooltip.Root> component or provided with a handle.',
    );
  }

  const thisTriggerId = useBaseUiId(() => componentProps.id as string | undefined);
  const isTriggerActive = () => store().select('isTriggerActive', thisTriggerId());
  const isOpenedByThisTrigger = () => store().select('isOpenedByTrigger', thisTriggerId());

  const triggerElementRef: { current: Element | null } = { current: null };

  const { isMountedByThisTrigger } = useTriggerDataForwarding(
    thisTriggerId,
    triggerElementRef,
    store as never,
    {
      get payload() {
        return componentProps.payload;
      },
      get closeOnClick() {
        return closeOnClick();
      },
      get closeDelay() {
        return componentProps.closeDelay ?? 0;
      },
    } as never,
  );

  const group = useTooltipDelayGroup(store, isOpenedByThisTrigger);
  // Solid: the store can change, so the hover intent is looked up when it's used.
  const hoverIntent = () => getHoverIntent(untrack(store) as unknown as PopupInteractionStore);

  const rootDisabled = () => store().select('disabled');
  const disabled = () => Boolean(componentProps.disabled) || rootDisabled();
  const disabledRef = {
    get current() {
      return untrack(disabled);
    },
  };
  const trackCursorAxis = () => store().select('trackCursorAxis');
  const disableHoverablePopup = () => store().select('disableHoverablePopup');

  const isNestedTriggerHoveredRef = { current: false };
  const nestedTriggerOpenTimeout = useTimeout();
  // Local copy so it can be cleared on mouseLeave without resetting the hover hook's own pointerType.
  const pointerTypeRef: { current: string | undefined } = { current: undefined };

  function getOpenDelay() {
    // Adjacent tooltips open instantly while the group is active.
    if (group !== DEFAULT_DELAY_GROUP && group.current) {
      return 0;
    }
    return untrack(() => componentProps.delay) ?? group.delay ?? OPEN_DELAY;
  }

  function isEnabledNestedTriggerTarget(target: Element | null) {
    const triggerEl = triggerElementRef.current;
    const nearestTrigger = closest(target, `[${TOOLTIP_TRIGGER_IDENTIFIER}]`);
    // `contains` is false when either element is missing.
    return nearestTrigger !== triggerEl && contains(triggerEl, nearestTrigger);
  }

  const hoverProps = useHoverTriggerInteraction(store as unknown as Accessor<PopupInteractionStore>, {
    get enabled() {
      return !disabled();
    },
    mouseOnly: true,
    move: false,
    get handleClose() {
      return !disableHoverablePopup() && trackCursorAxis() !== 'both' ? safePolygon() : null;
    },
    restMs: getOpenDelay,
    delay: () => ({ close: untrack(() => componentProps.closeDelay) ?? group.closeDelay }),
    triggerElementRef,
    get isActiveTrigger() {
      return isTriggerActive();
    },
    shouldOpen() {
      return !isNestedTriggerHoveredRef.current;
    },
  });

  const focus = useWithStore(store, (currentStore) =>
    useFocus(currentStore as unknown as PopupInteractionStore, {
      get enabled() {
        return !disabled();
      },
    }),
  );
  const focusProps = createLiveProps(() => focus().reference ?? {});

  const handleNestedTriggerHover = (event: MouseEvent) => {
    const currentStore = untrack(store);
    const wasNestedTriggerHovered = isNestedTriggerHoveredRef.current;
    const target = getTargetElement(event);
    const nestedTriggerHovered = isEnabledNestedTriggerTarget(target);
    const triggerEl = triggerElementRef.current as HTMLElement | null;

    isNestedTriggerHoveredRef.current = nestedTriggerHovered;
    if (nestedTriggerHovered) {
      hoverIntent().cancelPendingOpen();
      nestedTriggerOpenTimeout.clear();

      // Only close hover-opened parents. Focus/click-like opens remain owned by
      // their original interaction and should not be clobbered by nested hover.
      if (
        currentStore.select('open') &&
        currentStore.select('lastOpenChangeReason') === REASONS.triggerHover
      ) {
        currentStore.setOpen(false, createChangeEventDetails(REASONS.triggerHover, event));
      }
      return;
    }

    if (
      wasNestedTriggerHovered &&
      triggerEl &&
      contains(triggerEl, target) &&
      !disabledRef.current &&
      !currentStore.select('open') &&
      // Match the hover hook's non-strict mouse fallback for mouse-only event sequences.
      isMouseLikePointerType(pointerTypeRef.current)
    ) {
      const open = () => {
        const latestStore = untrack(store);
        if (
          !isNestedTriggerHoveredRef.current &&
          !disabledRef.current &&
          !latestStore.select('open')
        ) {
          latestStore.setOpen(
            true,
            createChangeEventDetails(REASONS.triggerHover, event, triggerEl),
          );
        }
      };

      const openDelay = getOpenDelay();

      // With `move: false`, the hover hook only listens to mouseenter/mouseleave
      // on the parent trigger. Leaving a nested child for the parent area fires
      // no event the hook can react to, so reopen locally.
      if (openDelay === 0) {
        nestedTriggerOpenTimeout.clear();
        open();
      } else {
        nestedTriggerOpenTimeout.start(openDelay, open);
      }
    }
  };

  const rootTriggerProps = createLiveProps(
    () =>
      (store().select(
        'appliedTriggerProps',
        isMountedByThisTrigger() || trackCursorAxis() !== 'none',
      ) ?? {}) as Record<string, any>,
  );

  const state: TooltipTriggerState = {
    get open() {
      return isOpenedByThisTrigger();
    },
  };

  const element = useRenderElement('button', componentProps, {
    state,
    ref: [
      (node: Element) => {
        triggerElementRef.current = node;
      },
    ],
    props: [
      hoverProps,
      focusProps,
      rootTriggerProps,
      {
        onMouseOver(event: MouseEvent) {
          handleNestedTriggerHover(event);
        },
        onFocusIn(event: FocusEvent) {
          if (isEnabledNestedTriggerTarget(getTargetElement(event))) {
            (event as BaseUIEvent<FocusEvent>).preventBaseUIHandler();
          }
        },
        onMouseLeave() {
          isNestedTriggerHoveredRef.current = false;
          nestedTriggerOpenTimeout.clear();
          pointerTypeRef.current = undefined;
        },
        onPointerEnter(event: PointerEvent) {
          pointerTypeRef.current = event.pointerType;
        },
        onPointerDown(event: PointerEvent) {
          const currentStore = untrack(store);
          const shouldCloseOnClick = untrack(closeOnClick);
          pointerTypeRef.current = event.pointerType;
          currentStore.set('closeOnClick', shouldCloseOnClick);
          if (shouldCloseOnClick && !currentStore.select('open')) {
            currentStore.cancelPendingOpen(event);
          }
        },
        onClick(event: MouseEvent) {
          const currentStore = untrack(store);
          if (untrack(closeOnClick) && !currentStore.select('open')) {
            currentStore.cancelPendingOpen(event);
          }
        },
        get id() {
          return thisTriggerId();
        },
        get [TooltipTriggerDataAttributes.triggerDisabled]() {
          return disabled() ? '' : undefined;
        },
        get [TOOLTIP_TRIGGER_IDENTIFIER]() {
          return disabled() ? undefined : '';
        },
      },
      elementProps,
    ],
    stateAttributesMapping: triggerOpenStateMapping,
  });

  return element;
}

export interface TooltipTriggerState {
  /**
   * Whether the tooltip is currently open and was opened by this trigger.
   */
  open: boolean;
}

export interface TooltipTriggerProps<Payload = unknown> extends BaseUIComponentProps<
  'button',
  TooltipTriggerState
> {
  /**
   * A handle to associate the trigger with a tooltip.
   */
  handle?: TooltipHandle<Payload> | undefined;
  /**
   * A payload to pass to the tooltip when it is opened.
   */
  payload?: Payload | undefined;
  /**
   * How long to wait before opening the tooltip on hover. Specified in milliseconds.
   * @default 600
   */
  delay?: number | undefined;
  /**
   * Whether the tooltip should close when this trigger is clicked.
   * @default true
   */
  closeOnClick?: boolean | undefined;
  /**
   * How long to wait before closing the tooltip. Specified in milliseconds.
   * @default 0
   */
  closeDelay?: number | undefined;
  /**
   * If `true`, the tooltip will not open when interacting with this trigger.
   * Note that this doesn't apply the `disabled` attribute to the trigger element.
   * If you want to disable the trigger element itself, you can pass the `disabled` prop to the trigger element via the `render` prop.
   * @default false
   */
  disabled?: boolean | undefined;
}

export namespace TooltipTrigger {
  export type State = TooltipTriggerState;
  export type Props<Payload = unknown> = TooltipTriggerProps<Payload>;
}
