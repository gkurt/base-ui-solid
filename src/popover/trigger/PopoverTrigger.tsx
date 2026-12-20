// Port of packages/react/src/popover/trigger/PopoverTrigger.tsx
//
// Solid: runs once.
// - Props are read lazily; the store is an accessor, since a detached trigger moves from its
//   handle's fallback store to the Root's store when the Root attaches (upstream re-renders).
// - The trigger registers from `useTriggerDataForwarding`'s effect, after the element mounts,
//   instead of from its ref (Solid runs refs while the element's own spread is being created, and
//   registering writes store keys that spread reads).
// - The component's `ref` stays in its element props.
// - Solid-only: with no `render` prop the `<button>` is rendered with its attributes bound directly
//   (see `renderDirect`).
import { isStatic, omit, onCleanup, Show, untrack, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { makeEventPreventable, mergePropsN } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { usePopoverRootContext } from '../root/PopoverRootContext';
import { useButton } from '../../internals/use-button/useButton';
import type {
  BaseUIComponentProps,
  BaseUIEvent,
  HTMLProps,
  NativeButtonProps,
} from '../../internals/types';
import {
  triggerOpenStateMapping,
  pressableTriggerOpenStateMapping,
} from '../../utils/popups/popupStateMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import { CLICK_TRIGGER_IDENTIFIER } from '../../internals/constants';
import { safePolygon } from '../../utils/popups/interactions/safePolygon';
import { useClick } from '../../utils/popups/interactions/useClick';
import { useHoverTriggerInteraction } from '../../utils/popups/interactions/useHoverTriggerInteraction';
import { OPEN_DELAY } from '../utils/constants';
import type { PopoverHandle } from '../store/PopoverHandle';
import type { PopoverHandleStore } from '../store/PopoverStore';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { FocusGuard } from '../../utils/popups/focus/FocusGuard';
import { useTriggerDataForwarding } from '../../utils/popups/popupStoreUtils';
import { usePopupHandleStore } from '../../utils/popups/usePopupHandleStore';
import { useTriggerFocusGuards } from '../../utils/popups/useTriggerFocusGuards';
import { useOpenMethodTriggerProps } from '../../utils/popups/interactions/useOpenInteractionType';
import type { PopupInteractionStore } from '../../utils/popups/types';
import { useSelection } from '../../base-utils/store/useStore';

type TriggerStore = PopoverHandleStore<unknown>;

/**
 * A button that opens the popover.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Popover](https://base-ui.com/react/components/popover)
 */
export function PopoverTrigger<Payload>(componentProps: PopoverTrigger.Props<Payload>) {
  const disabled = () => Boolean(componentProps.disabled);
  const nativeButton = () => componentProps.nativeButton ?? true;
  const openOnHover = () => componentProps.openOnHover ?? false;
  const delay = () => componentProps.delay ?? OPEN_DELAY;
  const closeDelay = () => componentProps.closeDelay ?? 0;

  const rootStore = usePopoverRootContext(true);
  const handleStore = usePopupHandleStore(() => componentProps.handle);
  const store = () => (handleStore() ?? rootStore) as TriggerStore;
  if (!untrack(store)) {
    throw new Error(
      '<Popover.Trigger> must be either used within a <Popover.Root> component or provided with a handle.',
    );
  }

  const thisTriggerId = useBaseUiId(() => componentProps.id);
  const isTriggerActive = useSelection(() => store().select('isTriggerActive', thisTriggerId()));
  const isOpenedByThisTrigger = useSelection(
    () => store().select('isOpenedByTrigger', thisTriggerId()),
  );
  const popupId = useSelection(() => store().select('triggerPopupId', thisTriggerId()));

  const triggerElementRef: { current: HTMLElement | null } = { current: null };
  let lastTriggerElement: HTMLElement | null = null;

  const { registerTrigger, isMountedByThisTrigger } = useTriggerDataForwarding(
    thisTriggerId,
    triggerElementRef,
    store as never,
    {
      get payload() {
        return componentProps.payload;
      },
      get disabled() {
        return disabled();
      },
      get openOnHover() {
        return openOnHover();
      },
      get closeDelay() {
        return closeDelay();
      },
    } as never,
  );

  const isPressOpenedByThisTrigger = useSelection(
    () => store().select('isPressOpenedByTrigger', thisTriggerId()),
  );
  const isTouchPressOpen = useSelection(() => store().select('isTouchPressOpen', openOnHover()));
  const hasFocusGuards = useSelection(
    () => store().select('hasTriggerFocusGuards', thisTriggerId()),
  );

  const hoverProps = useHoverTriggerInteraction(store as Accessor<never>, {
    get enabled() {
      return !disabled() && openOnHover() && !isTouchPressOpen();
    },
    mouseOnly: true,
    move: false,
    handleClose: safePolygon(),
    get restMs() {
      return delay();
    },
    get delay() {
      return {
        close: closeDelay(),
      };
    },
    triggerElementRef,
    get isActiveTrigger() {
      return isTriggerActive();
    },
  });

  const getStickIfOpen = () => untrack(store).context.stickIfOpen;
  // Solid: the store is passed as an accessor: a detached trigger's store changes when a Root
  // attaches to its handle.
  const click = useClick(store as unknown as Accessor<PopupInteractionStore>, {
    stickIfOpen: getStickIfOpen,
  });
  const clickProps = createLiveProps(() => click.reference ?? {});
  const interactionTypeProps = useOpenMethodTriggerProps(
    () => untrack(store).select('open'),
    (interactionType) => {
      untrack(store).set('openMethod', interactionType);
    },
  );

  const rootTriggerProps = createLiveProps(
    () => store().select('triggerProps', isMountedByThisTrigger()) as Record<string, any>,
  );

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return nativeButton();
    },
  });

  const focusGuards = useTriggerFocusGuards(store as never, triggerElementRef);

  const state: PopoverTriggerState = {
    get disabled() {
      return disabled();
    },
    get open() {
      return isOpenedByThisTrigger();
    },
  };

  const setTriggerElement = (node: HTMLElement) => {
    const element = node as HTMLElement | null;
    triggerElementRef.current = element;
    // Solid: upstream registers from this ref, so a ref re-fired with a new host node (a
    // `render` component that swaps its element but retains the ref) re-registers. The
    // registration effect here only re-runs on a store or id change, so re-register a swapped
    // node once it's mounted (deferred: registering writes store keys this spread reads).
    // `useMergedRefs` detaches with `null` before re-firing, so track the last node apart.
    if (element === null) {
      return;
    }
    const previous = lastTriggerElement;
    lastTriggerElement = element;
    if (previous !== null && previous !== element) {
      queueMicrotask(() => {
        if (triggerElementRef.current === element) {
          registerTrigger(element);
        }
      });
    }
  };

  // Solid-only: the common case binds the `<button>`'s attributes directly in JSX (see
  // `utils/directProps.ts`). Every value comes from the same hooks as the merged path. The
  // interaction hooks' props and the store's trigger props hold only event handlers, so one
  // listener per event they can produce reads the merged handlers when it fires (`mergeProps`
  // chains them in the same order, the user's first), wrapped by the button's handlers as
  // `getButtonProps` does. The merged path is kept for a `render` prop, `nativeButton={false}`,
  // props passed through a spread and a prop that sets an attribute this component binds.
  const otherKeys = getOtherPropKeys(componentProps, TRIGGER_DIRECT_PROPS);
  const element =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined &&
    untrack(nativeButton)
      ? renderDirect(otherKeys)
      : renderMerged();

  function renderDirect(keys: string[]) {
    const handlers = mergePropsN<Record<string, any>>([
      clickProps,
      hoverProps,
      rootTriggerProps,
      interactionTypeProps,
      componentProps,
    ]);
    const on = (key: string) => (event: Event) => handlers[key]?.(event);
    const buttonHandlers = getButtonEventHandlers({
      onClick: on('onClick'),
      onMouseDown: on('onMouseDown'),
      onKeyDown: on('onKeyDown'),
      onKeyUp: on('onKeyUp'),
      onPointerDown: on('onPointerDown'),
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers, so its
    // `onKeyDown` runs first.
    const onKeyDown = (nativeEvent: KeyboardEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<KeyboardEvent>);
      focusableWhenDisabledProps.onKeyDown(event);
      if (!event.baseUIHandlerPrevented) {
        buttonHandlers.onKeyDown(event);
      }
    };
    const ref = useMergedRefs<HTMLElement>(
      untrack(() => (componentProps as HTMLProps).ref),
      buttonRef,
      setTriggerElement,
    );
    const button = (
      <button
        type="button"
        id={thisTriggerId()}
        aria-haspopup="dialog"
        aria-expanded={isOpenedByThisTrigger() ? 'true' : 'false'}
        aria-controls={popupId()}
        aria-disabled={ariaValue(focusableWhenDisabledProps['aria-disabled'])}
        disabled={focusableWhenDisabledProps.disabled}
        tabindex={focusableWhenDisabledProps.tabindex}
        data-base-ui-click-trigger=""
        data-disabled={disabled() ? '' : undefined}
        data-popup-open={isOpenedByThisTrigger() ? '' : undefined}
        data-pressed={isOpenedByThisTrigger() && isPressOpenedByThisTrigger() ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={ref!}
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
        onPointerEnter={on('onPointerEnter')}
        onMouseMove={on('onMouseMove')}
      >
        {componentProps.children}
      </button>
    ) as HTMLButtonElement;
    spreadOtherProps(button, componentProps, keys, TRIGGER_DIRECT_PROPS);
    return button as JSX.Element;
  }

  function renderMerged() {
    const elementProps = omit(
      componentProps,
      'render',
      'class',
      'style',
      'disabled',
      'nativeButton',
      'handle',
      'payload',
      'openOnHover',
      'delay',
      'closeDelay',
      'id',
    );
    return useRenderElement('button', componentProps, {
      state,
      ref: [buttonRef, setTriggerElement],
      props: [
        clickProps,
        hoverProps,
        rootTriggerProps,
        interactionTypeProps,
        {
          [CLICK_TRIGGER_IDENTIFIER as string]: '',
          get id() {
            return thisTriggerId();
          },
          'aria-haspopup': 'dialog' as const,
          get 'aria-expanded'() {
            return isOpenedByThisTrigger() ? 'true' : 'false';
          },
          get 'aria-controls'() {
            return popupId();
          },
        },
        elementProps,
        getButtonProps,
      ],
      get stateAttributesMapping() {
        return isPressOpenedByThisTrigger()
          ? pressableTriggerOpenStateMapping
          : triggerOpenStateMapping;
      },
    });
  }

  const guardAnchor = document.createTextNode('');

  // `element` keeps its position, so its DOM node is kept when the focus guards mount.
  // Solid-only: `guardAnchor` is an empty text node that always follows `element`. When both guards
  // mount, Solid's `reconcileArrays` sees `[element, guardAnchor]` as a run it keeps, and inserts
  // the before-guard ahead of it. Without it, `element` alone is replaced by the guard and
  // re-inserted (where `moveBefore` is missing: jsdom, Firefox, Safari), which drops its focus
  // without a `focusout` (e.g. a click-opened popover with `initialFocus={false}`).
  return (
    <>
      <Show when={hasFocusGuards()}>
        <TriggerFocusGuard
          guardRef={() => untrack(store).context.beforeTriggerFocusGuardRef}
          onFocus={(event) => focusGuards.handlePreFocusGuardFocus(event)}
        />
      </Show>
      {element}
      {guardAnchor}
      <Show when={hasFocusGuards()}>
        <TriggerFocusGuard
          guardRef={() => untrack(store).context.triggerFocusTargetRef}
          onFocus={(event) => focusGuards.handleFocusTargetFocus(event)}
        />
      </Show>
    </>
  );
}

/**
 * Solid-only: a `FocusGuard` whose element is kept in a store's `{ current }` ref and cleared when
 * it unmounts (Solid never calls refs with `null`).
 */
function TriggerFocusGuard(props: {
  guardRef: () => { current: HTMLElement | null };
  onFocus: (event: FocusEvent) => void;
}) {
  let element: HTMLElement | null = null;
  onCleanup(() => {
    const ref = props.guardRef();
    if (ref.current === element) {
      ref.current = null;
    }
  });
  return (
    <FocusGuard
      ref={(node: HTMLElement) => {
        element = node;
        props.guardRef().current = node;
      }}
      onFocus={(event: FocusEvent) => props.onFocus(event)}
    />
  );
}

// The event handlers the direct path binds: those the interaction hooks, the store's trigger
// props (dismiss) and the button can produce. The user's are chained in.
const TRIGGER_EVENT_KEYS = [
  'onClick',
  'onMouseDown',
  'onKeyDown',
  'onKeyUp',
  'onPointerDown',
  'onPointerEnter',
  'onMouseMove',
];

const TRIGGER_DIRECT_PROPS = createDirectProps(
  [
    'render',
    'class',
    'style',
    'disabled',
    'nativeButton',
    'handle',
    'payload',
    'openOnHover',
    'delay',
    'closeDelay',
    'id',
    'ref',
    'children',
    ...TRIGGER_EVENT_KEYS,
  ],
  [
    'aria-haspopup',
    'aria-expanded',
    'aria-controls',
    'aria-disabled',
    'tabindex',
    'tabIndex',
    CLICK_TRIGGER_IDENTIFIER,
    'data-disabled',
    'data-popup-open',
    'data-pressed',
  ],
);

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

export interface PopoverTriggerState {
  /**
   * Whether the trigger is currently disabled.
   */
  disabled: boolean;
  /**
   * Whether the popover is currently open and was opened by this trigger.
   */
  open: boolean;
}

export type PopoverTriggerProps<Payload = unknown> = NativeButtonProps &
  BaseUIComponentProps<'button', PopoverTriggerState> & {
    /**
     * Whether the component renders a native `<button>` element when replacing it
     * via the `render` prop.
     * Set to `false` if the rendered element is not a button (e.g. `<div>`).
     * @default true
     */
    nativeButton?: boolean | undefined;
    /**
     * A handle to associate the trigger with a popover.
     */
    handle?: PopoverHandle<Payload> | undefined;
    /**
     * A payload to pass to the popover when it is opened.
     */
    payload?: Payload | undefined;
    /**
     * ID of the trigger. In addition to being forwarded to the rendered element,
     * it is also used to specify the active trigger for the popover in controlled mode (with the PopoverRoot `triggerId` prop).
     */
    id?: string | undefined;
    /**
     * Whether the popover should also open when the trigger is hovered.
     * @default false
     */
    openOnHover?: boolean | undefined;
    /**
     * How long to wait before the popover may be opened on hover. Specified in milliseconds.
     *
     * Requires the `openOnHover` prop.
     * @default 300
     */
    delay?: number | undefined;
    /**
     * How long to wait before closing the popover that was opened on hover.
     * Specified in milliseconds.
     *
     * Requires the `openOnHover` prop.
     * @default 0
     */
    closeDelay?: number | undefined;
  };

export namespace PopoverTrigger {
  export type State = PopoverTriggerState;
  export type Props<Payload = unknown> = PopoverTriggerProps<Payload>;
}
