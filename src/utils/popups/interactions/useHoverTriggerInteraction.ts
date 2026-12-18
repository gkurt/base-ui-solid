// Port of packages/react/src/utils/popups/interactions/useHoverTriggerInteraction.ts
//
// Solid:
// - Runs once at setup. `props` is read lazily, so pass getters for values that change.
// - A trigger can move to another store (a detached trigger moving from its handle's fallback store
//   to the Root's), which upstream handles by re-running its effects on `store`. So `store` may
//   also be an accessor here, like the `store` of the trigger registration hooks.
// - `useValueAsRef(x)` becomes a `{ get current() }` object reading the latest prop.
// - The render-time `intent.handleCloseOptions` assignment becomes an effect on its inputs.
// - Upstream returns `undefined` while disabled. Solid props must stay one live object, so this
//   returns a live props object that has no keys while disabled.
import { createEffect, untrack, type Accessor } from 'solid-js';
import { addEventListener } from '../../../base-utils/addEventListener';
import { mergeCleanups } from '../../../base-utils/mergeCleanups';
import { contains } from '../../../base-utils/shadowDom';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import { isElement } from '@floating-ui/utils/dom';
import { REASONS } from '../../../internals/reasons';
import type { FloatingUIOpenChangeDetails, HTMLProps } from '../../../internals/types';
import type { Delay, PopupInteractionStore } from '../types';
import { getHoverIntent } from './hoverIntent';
import type { HoverIntentTriggerOptions } from './hoverIntent';
import type { HandleClose, HandleCloseContextBase } from './useHoverShared';

export interface UseHoverTriggerInteractionProps {
  enabled?: boolean | undefined;
  handleClose?: HandleClose | null | undefined;
  restMs?: number | (() => number) | undefined;
  delay?: Delay | (() => Delay) | undefined;
  move?: boolean | undefined;
  mouseOnly?: boolean | undefined;
  /**
   * Whether the hook controls the active trigger. When false, the props are
   * returned under the `trigger` key so they can be applied to inactive
   * triggers via `getTriggerProps`.
   * @default true
   */
  isActiveTrigger?: boolean | undefined;
  triggerElementRef?: Readonly<{ current: Element | null }> | undefined;
  getHandleCloseContext?: (() => HandleCloseContextBase | null) | undefined;
  /**
   * Called before each hover-driven open attempt (immediate, delayed, and rest-ms
   * paths). Return `false` to veto; any other return value permits the open.
   */
  shouldOpen?: (() => boolean) | undefined;
  /**
   * Regression workaround (#5152): also cancels a pending hover-open from the
   * trigger's `mouseout`, backing up a `mouseleave` that Chrome can drop during
   * a fast pointer sweep and leave a submenu stuck open.
   *
   * WARNING: only enable on single-trigger, hover-driven roots (e.g.
   * `Menu.SubmenuTrigger`). It skips the `isClickLikeOpenEvent()` and
   * `isTargetInsideEnabledTrigger()` checks `mouseleave` applies, so on a
   * multi-trigger or click-driven root it cancels legitimate opens/closes.
   * @default false
   */
  guardStaleOpen?: boolean | undefined;
}

const EMPTY_REF: Readonly<{ current: Element | null }> = { current: null };

/**
 * Provides hover interactions that should be attached to trigger elements.
 */
export function useHoverTriggerInteraction(
  storeParam: PopupInteractionStore | Accessor<PopupInteractionStore>,
  props: UseHoverTriggerInteractionProps = {},
): HTMLProps {
  // Solid: see the file header.
  const store =
    typeof storeParam === 'function' ? storeParam : (): PopupInteractionStore => storeParam;
  const enabled = () => props.enabled ?? true;
  const delay = () => props.delay ?? 0;
  const handleClose = () => props.handleClose ?? null;
  const mouseOnly = () => props.mouseOnly ?? false;
  const restMs = () => props.restMs ?? 0;
  const move = () => props.move ?? true;
  const triggerElementRef = props.triggerElementRef ?? EMPTY_REF;
  const isActiveTrigger = () => props.isActiveTrigger ?? true;
  const getHandleCloseContext = () => props.getHandleCloseContext;
  const guardStaleOpen = () => props.guardStaleOpen ?? false;

  const intent = () => getHoverIntent(store());
  const isHoverCloseActiveRef = { current: false };

  const handleCloseRef = {
    get current() {
      return untrack(handleClose);
    },
  };
  const delayRef = {
    get current() {
      return untrack(delay);
    },
  };
  const restMsRef = {
    get current() {
      return untrack(restMs);
    },
  };
  const enabledRef = {
    get current() {
      return untrack(enabled);
    },
  };

  const checkShouldOpen = () => {
    return untrack(() => props.shouldOpen)?.() !== false;
  };

  createEffect(
    () => [isActiveTrigger(), handleClose(), intent()] as const,
    ([isActive, currentHandleClose, currentIntent]) => {
      if (isActive) {
        // eslint-disable-next-line no-underscore-dangle
        currentIntent.handleCloseOptions = currentHandleClose?.__options;
      }
    },
  );

  // Clears the timers and the safe polygon when the trigger unmounts or moves to another store,
  // such as a detached trigger moving from its handle's fallback store to the Root's.
  createEffect(intent, (currentIntent) => () => {
    currentIntent.cancelPendingOpen();
    currentIntent.stopSafePolygon();
  });

  // When closing before opening, clear the delay timeouts to cancel it
  // from showing.
  createEffect(
    () => [enabled(), store(), intent()] as const,
    ([isEnabled, currentStore, currentIntent]) => {
      if (!isEnabled) {
        return undefined;
      }

      const { events } = currentStore.context;

      function onOpenChangeLocal(details: FloatingUIOpenChangeDetails) {
        if (!details.open) {
          isHoverCloseActiveRef.current = details.reason === REASONS.triggerHover;
          currentIntent.cancel();
        } else {
          isHoverCloseActiveRef.current = false;
        }
      }

      events.on('openChange', onOpenChangeLocal);
      return () => {
        events.off('openChange', onOpenChangeLocal);
      };
    },
  );

  createEffect(
    () =>
      [
        store(),
        enabled(),
        intent(),
        isActiveTrigger(),
        mouseOnly(),
        move(),
        getHandleCloseContext(),
        guardStaleOpen(),
      ] as const,
    ([
      currentStore,
      isEnabled,
      currentIntent,
      isActive,
      isMouseOnly,
      isMove,
      currentGetHandleCloseContext,
      isGuardStaleOpen,
    ]) => {
      if (!isEnabled) {
        return undefined;
      }

      const trigger =
        (triggerElementRef.current as HTMLElement | null) ??
        (isActive ? (currentStore.select('anchorElement') as HTMLElement | null) : null);

      if (!isElement(trigger)) {
        return undefined;
      }

      const options: HoverIntentTriggerOptions = {
        delay: delayRef,
        restMs: restMsRef,
        handleClose: handleCloseRef,
        enabled: enabledRef,
        isHoverCloseActive: isHoverCloseActiveRef,
        triggerElementRef,
        mouseOnly: isMouseOnly,
        shouldOpen: checkShouldOpen,
        getHandleCloseContext: currentGetHandleCloseContext,
      };

      function onMouseEnter(event: MouseEvent) {
        currentIntent.onTriggerMouseEnter(event, options);
      }

      function onMouseLeave(event: MouseEvent) {
        currentIntent.onTriggerMouseLeave(event, options);
      }

      // Backup cancellation for Chrome's dropped `mouseleave` — see `guardStaleOpen`.
      function onMouseOut(event: MouseEvent) {
        if (contains(trigger, event.relatedTarget as Element | null)) {
          return; // moved within the trigger's own subtree
        }
        currentIntent.cancelPendingOpen();
      }

      return mergeCleanups(
        isMove && addEventListener(trigger, 'mousemove', onMouseEnter, { once: true }),
        addEventListener(trigger, 'mouseenter', onMouseEnter),
        addEventListener(trigger, 'mouseleave', onMouseLeave),
        isGuardStaleOpen && addEventListener(trigger, 'mouseout', onMouseOut),
      );
    },
  );

  // Solid: handlers are created once and read the current store and props when they run.
  function setPointerRef(event: PointerEvent) {
    getHoverIntent(untrack(store)).pointerType = event.pointerType;
  }

  const hoverProps: HTMLProps = {
    onPointerDown: setPointerRef,
    onPointerEnter: setPointerRef,
    onMouseMove(event: MouseEvent) {
      getHoverIntent(untrack(store)).onTriggerMouseMove(event, {
        restMs: restMsRef,
        mouseOnly: untrack(mouseOnly),
        shouldOpen: checkShouldOpen,
      });
    },
  };

  return createLiveProps<HTMLProps>(() => (enabled() ? hoverProps : {}));
}
