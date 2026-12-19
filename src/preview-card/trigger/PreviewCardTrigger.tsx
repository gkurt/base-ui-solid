// Port of packages/react/src/preview-card/trigger/PreviewCardTrigger.tsx
//
// Solid: runs once.
// - Props are read lazily; the store is an accessor, since a detached trigger moves from its
//   handle's fallback store to the Root's store when the Root attaches (upstream re-renders).
// - The trigger registers from `useTriggerDataForwarding`'s effect, after the element mounts,
//   instead of from its ref (registering writes store keys the element's own spread reads).
// - `getInlineRectTriggerProps` is called when its handlers run, so they read whether this trigger
//   opened the card at that time.
// - The `render` function receives Solid props (upstream types them as React `<a>` props).
// - The component's `ref` stays in its element props.
import { createMemo, omit, untrack, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { usePreviewCardRootContext } from '../root/PreviewCardContext';
import type { BaseUIComponentProps } from '../../internals/types';
import { triggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import { useBaseUiId } from '../../internals/useBaseUiId';
import type { PreviewCardHandle } from '../store/PreviewCardHandle';
import type { PreviewCardHandleStore } from '../store/PreviewCardStore';
import { getInlineRectTriggerProps } from '../../utils/popups/inlineRect';
import { usePopupHandleStore } from '../../utils/popups/usePopupHandleStore';
import { useTriggerDataForwarding } from '../../utils/popups/popupStoreUtils';
import { CLOSE_DELAY, OPEN_DELAY } from '../utils/constants';
import { safePolygon } from '../../utils/popups/interactions/safePolygon';
import { useFocus } from '../../utils/popups/interactions/useFocus';
import { useHoverTriggerInteraction } from '../../utils/popups/interactions/useHoverTriggerInteraction';
import type { PopupInteractionStore } from '../../utils/popups/types';

type TriggerStore = PreviewCardHandleStore<unknown>;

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
 * A link that opens the preview card.
 * Renders an `<a>` element.
 *
 * Documentation: [Base UI Preview Card](https://base-ui.com/react/components/preview-card)
 */
export function PreviewCardTrigger<Payload>(
  componentProps: PreviewCardTrigger.Props<Payload>,
): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'delay',
    'closeDelay',
    'id',
    'payload',
    'handle',
    'style',
  );

  const rootStore = usePreviewCardRootContext(true);
  const handleStore = usePopupHandleStore(() => componentProps.handle);
  const store = () => (handleStore() ?? rootStore) as TriggerStore;
  if (!untrack(store)) {
    throw new Error(
      '<PreviewCard.Trigger> must be either used within a <PreviewCard.Root> component or provided with a handle.',
    );
  }

  const thisTriggerId = useBaseUiId(() => componentProps.id as string | undefined);
  const isTriggerActive = () => store().select('isTriggerActive', thisTriggerId());
  const isOpenedByThisTrigger = () => store().select('isOpenedByTrigger', thisTriggerId());

  const triggerElementRef: { current: Element | null } = { current: null };

  const delayWithDefault = () => componentProps.delay ?? OPEN_DELAY;
  const closeDelayWithDefault = () => componentProps.closeDelay ?? CLOSE_DELAY;

  const { isMountedByThisTrigger } = useTriggerDataForwarding(
    thisTriggerId,
    triggerElementRef,
    store as never,
    {
      get payload() {
        return componentProps.payload;
      },
      get closeDelay() {
        return closeDelayWithDefault();
      },
    } as never,
  );

  const hoverProps = useHoverTriggerInteraction(store as unknown as Accessor<PopupInteractionStore>, {
    mouseOnly: true,
    move: false,
    handleClose: safePolygon(),
    delay: () => untrack(() => ({ open: delayWithDefault(), close: closeDelayWithDefault() })),
    triggerElementRef,
    get isActiveTrigger() {
      return isTriggerActive();
    },
  });

  const focus = useWithStore(store, (currentStore) =>
    useFocus(currentStore as unknown as PopupInteractionStore, {
      get delay() {
        return delayWithDefault();
      },
    }),
  );
  const focusProps = createLiveProps(() => focus().reference ?? {});

  const state: PreviewCardTriggerState = {
    get open() {
      return isOpenedByThisTrigger();
    },
  };

  const rootTriggerProps = createLiveProps(
    () => store().select('triggerProps', isMountedByThisTrigger()) as Record<string, any>,
  );
  // Solid: see the file header.
  const inlineRectTriggerProps = (() => {
    const getProps = () =>
      getInlineRectTriggerProps(
        untrack(store).context.inlineRectCoordsRef,
        untrack(isOpenedByThisTrigger),
      );
    return {
      onFocus(event: FocusEvent) {
        getProps().onFocus?.(event);
      },
      onMouseEnter(event: MouseEvent & { currentTarget: Element }) {
        getProps().onMouseEnter?.(event);
      },
      onMouseMove(event: MouseEvent & { currentTarget: Element }) {
        getProps().onMouseMove?.(event);
      },
    };
  })();

  const element = useRenderElement('a', componentProps, {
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
      inlineRectTriggerProps,
      {
        get id() {
          return thisTriggerId();
        },
      },
      elementProps,
    ],
    stateAttributesMapping: triggerOpenStateMapping,
  });

  return element;
}

export interface PreviewCardTriggerState {
  /**
   * Whether the preview card is currently open and was opened by this trigger.
   */
  open: boolean;
}

export interface PreviewCardTriggerProps<Payload = unknown> extends BaseUIComponentProps<
  'a',
  PreviewCardTriggerState
> {
  /**
   * A handle to associate the trigger with a preview card.
   */
  handle?: PreviewCardHandle<Payload> | undefined;
  /**
   * A payload to pass to the preview card when it is opened.
   */
  payload?: Payload | undefined;
  /**
   * How long to wait before the preview card opens. Specified in milliseconds.
   * @default 600
   */
  delay?: number | undefined;
  /**
   * How long to wait before closing the preview card. Specified in milliseconds.
   * @default 300
   */
  closeDelay?: number | undefined;
}

export namespace PreviewCardTrigger {
  export type State = PreviewCardTriggerState;
  export type Props<Payload = unknown> = PreviewCardTriggerProps<Payload>;
}
