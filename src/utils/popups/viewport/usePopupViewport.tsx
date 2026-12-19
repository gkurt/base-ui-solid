// Port of packages/react/src/utils/popups/viewport/usePopupViewport.tsx
//
// Solid: runs once.
// - `parameters` is read lazily: pass getters for `side` and `children`. `children` is read each
//   time the current container mounts, so a getter over the component's `props.children` creates
//   the content anew, as upstream's `key` remounts it.
// - The returned `children` is a JSX element and `state` a getter object.
// - `key={currentContentKey}` becomes a keyed `<Show>`. The previous container is a `<Show>` next to
//   it, so the current container is kept when a transition starts or ends, as React keeps the keyed
//   element when the unkeyed fragment around it comes and goes.
// - Layout effects become two-phase effects. The capture effect runs after every render upstream;
//   here it runs when a value the viewport renders from changes. A re-render that only comes from
//   the viewport's parent (new `children`) doesn't recapture.
// - Solid never calls refs with `null`, so the container refs are cleared when their element is
//   disposed.
// - `usePopupContentKey`'s layout effect and state become a memo over the same comparison.
// - `ReactDOM.flushSync(fn)` becomes `fn(); flush()`.
import { createEffect, createMemo, flush, onCleanup, onSettled, Show, untrack, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { inertValue } from '../../../base-utils/inertValue';
import { useAnimationFrame } from '../../../base-utils/useAnimationFrame';
import { usePreviousValue } from '../../../base-utils/usePreviousValue';
import { ownerDocument } from '../../../base-utils/owner';
import { signal } from '../../../base-utils/signal';
import type { ReactStore } from '../../../base-utils/store';
import type { Dimensions } from '@floating-ui/dom';
import { useAnimationsFinished } from '../../../internals/useAnimationsFinished';
import type { StateAttributesMapping } from '../../../internals/getStateAttributesProps';
import { usePopupAutoResize } from './usePopupAutoResize';
import type { Side } from '../../../internals/useAnchorPositioning';
import { useDirection } from '../../../direction-provider';
import { adaptiveOrigin } from '../positioning/adaptiveOriginMiddleware';
import * as CommonPopupCssVars from './CommonPopupCssVars';
import * as CommonViewportDataAttributes from './CommonViewportDataAttributes';

export const popupViewportStateMapping: StateAttributesMapping<{
  activationDirection: string | undefined;
}> = {
  activationDirection: (value) =>
    value
      ? {
          [CommonViewportDataAttributes.activationDirection]: value,
        }
      : null,
};

export interface PopupViewportState {
  /**
   * Direction from which the popup was activated, used for directional animations.
   */
  activationDirection: string | undefined;
  /**
   * Whether the viewport is currently transitioning between contents.
   */
  transitioning: boolean;
}

type PopupViewportStore = Pick<ReactStore<any, any, any>, 'useState' | 'set'>;

export interface UsePopupViewportParameters {
  /**
   * Popup store instance for accessing shared popup state.
   */
  store: PopupViewportStore;
  /**
   * Side of the positioner relative to the trigger.
   */
  side: Side;
  /**
   * Viewport children to render in the current container.
   */
  children?: JSX.Element;
}

export interface UsePopupViewportResult {
  /**
   * The viewport children wrapped in current/previous containers as needed.
   */
  children: JSX.Element;
  /**
   * Viewport state used for data attributes and render prop styling.
   */
  state: PopupViewportState;
}

/**
 * Builds morphing viewport containers for popups that animate between trigger-based content.
 * Handles previous-content snapshots, auto-resize, and state attributes for transitions.
 */
export function usePopupViewport(parameters: UsePopupViewportParameters): UsePopupViewportResult {
  const { store } = parameters;

  const direction = useDirection();

  const activeTrigger: Accessor<Element | null> = store.useState('activeTriggerElement');
  const activeTriggerId: Accessor<string | null> = store.useState('activeTriggerId');
  const open: Accessor<boolean> = store.useState('open');
  const payload: Accessor<unknown> = store.useState('payload');
  const mounted: Accessor<boolean> = store.useState('mounted');
  const popupElement: Accessor<HTMLElement | null> = store.useState('popupElement');
  const positionerElement: Accessor<HTMLElement | null> = store.useState('positionerElement');

  const previousActiveTrigger = usePreviousValue(() => (open() ? activeTrigger() : null));
  // Remount current content on trigger changes (and once more when payload lags) to avoid DOM reuse flashes.
  // The key bumps immediately on trigger switches, then again if the payload arrives on a later render.
  const currentContentKey = usePopupContentKey(activeTriggerId, payload);

  const capturedNodeRef: { current: HTMLElement | null } = { current: null };
  const [previousContentNode, setPreviousContentNode] = signal<HTMLElement | null>(null);

  const [newTriggerOffset, setNewTriggerOffset] = signal<Offset | null>(null);

  const currentContainerRef: { current: HTMLDivElement | null } = { current: null };
  const previousContainerRef: { current: HTMLDivElement | null } = { current: null };

  const onAnimationsFinished = useAnimationsFinished(currentContainerRef, true);
  const cleanupFrame = useAnimationFrame();
  const cleanupControllerRef: { current: AbortController | null } = { current: null };

  const [previousContentDimensions, setPreviousContentDimensions] = signal<{
    width: number;
    height: number;
  } | null>(null);

  const [showStartingStyleAttribute, setShowStartingStyleAttribute] = signal(false);

  onSettled(() => {
    store.set('adaptiveOrigin', adaptiveOrigin);
    return () => {
      store.set('adaptiveOrigin', undefined);
    };
  });

  const handleMeasureLayout = () => {
    currentContainerRef.current?.style.setProperty('animation', 'none');
    currentContainerRef.current?.style.setProperty('transition', 'none');

    previousContainerRef.current?.style.setProperty('display', 'none');
  };

  const handleMeasureLayoutComplete = (previousDimensions: Dimensions | null) => {
    currentContainerRef.current?.style.removeProperty('animation');
    currentContainerRef.current?.style.removeProperty('transition');

    previousContainerRef.current?.style.removeProperty('display');

    if (previousDimensions) {
      setPreviousContentDimensions(previousDimensions);
    }
  };

  const armViewportCleanup = () => {
    cleanupControllerRef.current?.abort();
    const controller = new AbortController();
    cleanupControllerRef.current = controller;
    onAnimationsFinished(() => {
      setPreviousContentNode(null);
      setPreviousContentDimensions(null);
      capturedNodeRef.current = null;
    }, controller.signal);
  };

  const lastHandledTriggerRef: { current: Element | null } = { current: null };

  createEffect(
    () => ({ open: open(), mounted: mounted() }),
    (deps) => {
      if (!deps.open || !deps.mounted) {
        lastHandledTriggerRef.current = null;
      }
    },
  );

  createEffect(
    () => ({
      open: open(),
      activeTrigger: activeTrigger(),
      previousActiveTrigger: previousActiveTrigger(),
    }),
    (deps) => {
      // When a trigger changes, set the captured children HTML to state,
      // so we can render both new and old content.
      // `previousActiveTrigger` keeps the last open trigger while closed, so a trigger that
      // remounts while the popup is closed must not start a transition.
      if (
        deps.open &&
        deps.activeTrigger &&
        deps.previousActiveTrigger &&
        deps.activeTrigger !== deps.previousActiveTrigger &&
        lastHandledTriggerRef.current !== deps.activeTrigger &&
        capturedNodeRef.current
      ) {
        setPreviousContentNode(capturedNodeRef.current);
        setShowStartingStyleAttribute(true);

        // Calculate the relative position between the previous and new trigger,
        // so we can pass it to the style hook for animation purposes.
        const offset = calculateRelativePosition(deps.previousActiveTrigger, deps.activeTrigger);
        setNewTriggerOffset(offset);

        lastHandledTriggerRef.current = deps.activeTrigger;
      }
    },
  );

  // Arm cleanup after a trigger change, and re-arm it if the current container remounts
  // mid-transition when a lagging payload bumps `currentContentKey`. The remount discards
  // the running entry animation (and with transition-style CSS the replacement mounts at
  // final styles with no animation at all), so re-run the starting-style choreography —
  // otherwise the watcher either strands or fires before the previous container's exit
  // animation finishes.
  createEffect(
    () => ({ contentKey: currentContentKey(), previousContentNode: previousContentNode() }),
    (deps) => {
      if (deps.previousContentNode == null) {
        return;
      }

      // Abort the stale watcher synchronously. The remount cancels the old container's
      // animations, and the resulting promise rejection would otherwise run the cleanup
      // in a microtask before the re-armed watcher below is in place.
      cleanupControllerRef.current?.abort();

      setShowStartingStyleAttribute(true);

      cleanupFrame.request(() => {
        setShowStartingStyleAttribute(false);
        flush();
        armViewportCleanup();
      });
    },
  );

  // Capture a clone of the current content DOM subtree when not transitioning.
  // We can't store previous React nodes as they may be stateful; instead we capture DOM clones for visual continuity.
  createEffect(
    () => [
      open(),
      mounted(),
      activeTrigger(),
      payload(),
      currentContentKey(),
      previousContentNode(),
      newTriggerOffset(),
      previousContentDimensions(),
      showStartingStyleAttribute(),
      parameters.side,
    ],
    () => {
      // When a transition is in progress, we store the next content in capturedNodeRef.
      // This handles the case where the trigger changes multiple times before the transition finishes.
      // We want to always capture the latest content for the previous snapshot.
      // So clicking quickly on T1, T2, T3 will result in the following sequence:
      // 1. T1 -> T2: previousContent = T1, currentContent = T2
      // 2. T2 -> T3: previousContent = T2, currentContent = T3
      const source = currentContainerRef.current;
      if (!source) {
        return;
      }

      // Solid: upstream's trigger-change effect above runs before this one in the same commit,
      // so it reads the capture of the previous render. Solid can run this effect first in a
      // flush, so leave the capture alone until a pending trigger change has been handled.
      const currentTrigger = untrack(activeTrigger);
      const lastTrigger = untrack(previousActiveTrigger);
      if (
        untrack(open) &&
        currentTrigger &&
        lastTrigger &&
        currentTrigger !== lastTrigger &&
        lastHandledTriggerRef.current !== currentTrigger
      ) {
        return;
      }

      const wrapper = ownerDocument(source).createElement('div');
      for (const child of Array.from(source.childNodes)) {
        wrapper.appendChild(child.cloneNode(true));
      }

      capturedNodeRef.current = wrapper;
    },
  );

  const isTransitioning = () => previousContentNode() != null;

  // Solid: sets a container ref, and clears it when the container is disposed (React calls the
  // ref with `null`). Called in the container's owner.
  function createContainerRef(ref: { current: HTMLDivElement | null }) {
    let element: HTMLDivElement | null = null;
    onCleanup(() => {
      if (ref.current === element) {
        ref.current = null;
      }
    });
    return (node: HTMLDivElement) => {
      element = node;
      ref.current = node;
    };
  }

  const childrenToRender: JSX.Element = (
    <>
      <Show when={isTransitioning()}>
        {(_transitioning) => {
          const containerRef = createContainerRef(previousContainerRef);
          return (
            <div
              data-previous
              inert={inertValue(true)}
              ref={containerRef}
              style={{
                ...(previousContentDimensions()
                  ? {
                      [CommonPopupCssVars.popupWidth]: `${previousContentDimensions()!.width}px`,
                      [CommonPopupCssVars.popupHeight]: `${previousContentDimensions()!.height}px`,
                    }
                  : null),
                position: 'absolute',
              }}
              data-ending-style={showStartingStyleAttribute() ? undefined : ''}
            />
          );
        }}
      </Show>
      <Show when={currentContentKey()} keyed>
        {(_contentKey) => {
          const containerRef = createContainerRef(currentContainerRef);
          return (
            <div
              data-current
              ref={containerRef}
              data-starting-style={
                isTransitioning() && showStartingStyleAttribute() ? '' : undefined
              }
            >
              {parameters.children}
            </div>
          );
        }}
      </Show>
    </>
  );

  // When previousContentNode is present, imperatively populate the previous container with the cloned children.
  createEffect(previousContentNode, (node) => {
    const container = previousContainerRef.current;
    if (!container || !node) {
      return;
    }

    container.replaceChildren(...Array.from(node.childNodes));
  });

  usePopupAutoResize({
    get popupElement() {
      return popupElement();
    },
    get positionerElement() {
      return positionerElement();
    },
    get mounted() {
      return mounted();
    },
    get content() {
      return payload();
    },
    onMeasureLayout: handleMeasureLayout,
    onMeasureLayoutComplete: handleMeasureLayoutComplete,
    get side() {
      return parameters.side;
    },
    get direction() {
      return direction();
    },
  });

  const state: PopupViewportState = {
    get activationDirection() {
      return getActivationDirection(newTriggerOffset());
    },
    get transitioning() {
      return isTransitioning();
    },
  };

  return { children: childrenToRender, state };
}

export type Offset = {
  horizontal: number;
  vertical: number;
};

/**
 * Returns a string describing the provided offset.
 * It describes both the horizontal and vertical offset, separated by a space.
 *
 * @param offset
 */
export function getActivationDirection(offset: Offset | null): string | undefined {
  if (!offset) {
    return undefined;
  }

  return `${getValueWithTolerance(offset.horizontal, 'right', 'left')} ${getValueWithTolerance(offset.vertical, 'down', 'up')}`;
}

/**
 * Returns a label describing the value (positive/negative) treating values
 * within a tolerance of 5 as zero.
 *
 * @param value Value to check
 * @param positiveLabel
 * @param negativeLabel
 * @returns If abs(value) <= 5, returns an empty string. Otherwise returns positiveLabel or negativeLabel.
 */
function getValueWithTolerance(value: number, positiveLabel: string, negativeLabel: string) {
  if (value > 5) {
    return positiveLabel;
  }

  if (value < -5) {
    return negativeLabel;
  }

  return '';
}

/**
 * Calculates the relative position between centers of two elements.
 */
export function calculateRelativePosition(from: Element, to: Element): Offset {
  const fromRect = from.getBoundingClientRect();
  const toRect = to.getBoundingClientRect();

  // The distance between the centers of the two elements.
  return {
    horizontal: toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2),
    vertical: toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2),
  };
}

/**
 * Returns a key that forces remounting content when triggers change or a payload is updated.
 *
 * Solid: returns an accessor; the layout effect becomes an effect writing a signal. The new key
 * lands a flush after the trigger change, as upstream's state update lands a render later, so the
 * new container mounts in the same flush as the transition it enters with.
 */
function usePopupContentKey(
  activeTriggerId: Accessor<string | null>,
  payload: Accessor<unknown>,
): Accessor<string> {
  const [contentKey, setContentKey] = signal(0);
  let previousActiveTriggerId = untrack(activeTriggerId);
  let previousPayload = untrack(payload);
  let pendingPayloadUpdate = false;

  createEffect(
    () => ({ activeTriggerId: activeTriggerId(), payload: payload() }),
    (deps) => {
      // Compare against the last committed values to decide whether we need a new DOM subtree.
      const triggerIdChanged = deps.activeTriggerId !== previousActiveTriggerId;
      const payloadChanged = deps.payload !== previousPayload;

      if (triggerIdChanged) {
        // Remount immediately on trigger change; remember if payload hasn't caught up yet.
        setContentKey((value) => value + 1);
        pendingPayloadUpdate = !payloadChanged;
      } else if (pendingPayloadUpdate && payloadChanged) {
        // Payload arrived a render later, so remount once more to avoid reusing the old <img>.
        setContentKey((value) => value + 1);
        pendingPayloadUpdate = false;
      }

      // Persist current values for the next render's comparison.
      previousActiveTriggerId = deps.activeTriggerId;
      previousPayload = deps.payload;
    },
  );

  return () => `${activeTriggerId() ?? 'current'}-${contentKey()}`;
}
