// Port of packages/react/src/dialog/trigger/DialogTrigger.tsx
//
// Solid: a plain function component; the component's `ref` stays in the element props. The store
// can change (a handle attaches or detaches its Root), so it is an accessor and the store reads go
// through `select` inside accessors (tracked per state key).
import { createMemo, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useDialogRootContext } from '../root/DialogRootContext';
import { useButton } from '../../internals/use-button/useButton';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, NativeButtonProps } from '../../internals/types';
import { triggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { CLICK_TRIGGER_IDENTIFIER } from '../../internals/constants';
import type { DialogHandle } from '../store/DialogHandle';
import type { DialogHandleStore } from '../store/DialogStore';
import { usePopupHandleStore } from '../../utils/popups/usePopupHandleStore';
import { useTriggerDataForwarding } from '../../utils/popups/popupStoreUtils';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useClick } from '../../utils/popups/interactions/useClick';
import { useOpenMethodTriggerProps } from '../../utils/popups/interactions/useOpenInteractionType';
import type { PopupInteractionStore } from '../../utils/popups/types';

/**
 * A button that opens the dialog.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Dialog](https://base-ui.com/react/components/dialog)
 */
export const DialogTrigger = function DialogTrigger(componentProps: DialogTrigger.Props<any>) {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'disabled',
    'nativeButton',
    'id',
    'payload',
    'handle',
  );
  const disabled = () => componentProps.disabled || false;

  const dialogRootStore = useDialogRootContext(true);
  const handleStore = usePopupHandleStore(() => componentProps.handle);
  // Solid: typed as the handle store view, which the Root's `DialogStore` satisfies.
  const store = (): DialogHandleStore<unknown> =>
    (handleStore() ?? (dialogRootStore as DialogHandleStore<unknown> | undefined))!;
  if (!untrack(handleStore) && !dialogRootStore) {
    throw new Error(
      '<Dialog.Trigger> must be used within <Dialog.Root> or provided with a handle.',
    );
  }

  const thisTriggerId = useBaseUiId(() => componentProps.id);
  const isOpenedByThisTrigger = () =>
    store().select('isOpenedByTrigger', thisTriggerId()) as boolean;
  const popupId = () => store().select('triggerPopupId', thisTriggerId()) as string | undefined;

  const triggerElementRef: { current: HTMLElement | null } = { current: null };

  const { registerTrigger, isMountedByThisTrigger } = useTriggerDataForwarding(
    thisTriggerId,
    triggerElementRef,
    store,
    {
      get payload() {
        return componentProps.payload;
      },
    },
  );

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
  });

  // WORKAROUND(shared bug): `useClick` takes a fixed store and keeps its `context` from setup, but a
  // detached trigger's store changes when a Root attaches to its handle (upstream re-runs it with
  // the new store). The hook is re-created under a memo whenever the store changes, which disposes
  // the previous one.
  const click = createMemo(() => {
    const currentStore = store();
    return untrack(() => useClick(currentStore as unknown as PopupInteractionStore));
  });
  const clickProps = createLiveProps(() => click().reference ?? {});
  const interactionTypeProps = useOpenMethodTriggerProps(
    () => store().select('open'),
    (interactionType) => {
      store().set('openMethod', interactionType);
    },
  );

  const state: DialogTriggerState = {
    get disabled() {
      return disabled();
    },
    get open() {
      return isOpenedByThisTrigger();
    },
  };

  const rootTriggerProps = createLiveProps(
    () => store().select('triggerProps', isMountedByThisTrigger()) as Record<string, any>,
  );

  return useRenderElement<DialogTriggerState, HTMLElement, 'button'>('button', componentProps, {
    state,
    ref: [buttonRef, registerTrigger, triggerElementRef],
    props: [
      clickProps,
      rootTriggerProps,
      interactionTypeProps,
      {
        [CLICK_TRIGGER_IDENTIFIER as string]: '',
        get id() {
          return thisTriggerId();
        },
        'aria-haspopup': 'dialog' as const,
        // Solid: ARIA booleans are strings.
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
    stateAttributesMapping: triggerOpenStateMapping,
  });
} as DialogTrigger;

export interface DialogTrigger {
  <Payload>(componentProps: DialogTriggerProps<Payload>): JSX.Element;
}

export interface DialogTriggerProps<Payload = unknown>
  extends NativeButtonProps, BaseUIComponentProps<'button', DialogTriggerState> {
  /**
   * A handle to associate the trigger with a dialog.
   * Can be created with the Dialog.createHandle() method.
   */
  handle?: DialogHandle<Payload> | undefined;
  /**
   * A payload to pass to the dialog when it is opened.
   */
  payload?: Payload | undefined;
  /**
   * ID of the trigger. In addition to being forwarded to the rendered element,
   * it is also used to specify the active trigger for the dialog in controlled mode (with the DialogRoot `triggerId` prop).
   */
  id?: string | undefined;
}

export interface DialogTriggerState {
  /**
   * Whether the trigger is currently disabled.
   */
  disabled: boolean;
  /**
   * Whether the dialog is currently open and was opened by this trigger.
   */
  open: boolean;
}

export namespace DialogTrigger {
  export type Props<Payload = unknown> = DialogTriggerProps<Payload>;
  export type State = DialogTriggerState;
}
