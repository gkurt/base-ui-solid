// Port of packages/react/src/combobox/popup/ComboboxPopup.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props. Store and
//   context reads are accessors and the state is a getter object. Events are native.
// - `popupRef` and `popupElement` are cleared when the popup unmounts (Solid never calls refs with
//   `null`).
import { createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { InteractionType } from '../../base-utils/useEnhancedClickHandler';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { FloatingFocusManager } from '../../utils/popups/focus/FloatingFocusManager';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import { useComboboxPositionerContext } from '../positioner/ComboboxPositionerContext';
import type { Side, Align } from '../../internals/useAnchorPositioning';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { getDisabledMountTransitionStyles } from '../../internals/getDisabledMountTransitionStyles';
import { ComboboxInternalDismissButton } from '../utils/ComboboxInternalDismissButton';
import { getComboboxPopupId } from '../root/utils';
import { useListEmpty } from '../utils/parts';

/**
 * A container for the list.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxPopup(componentProps: ComboboxPopup.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'initialFocus',
    'finalFocus',
  );

  const store = useComboboxRootContext();
  const positioning = useComboboxPositionerContext();

  const mounted = store.useState('mounted');
  const open = store.useState('open');
  const openMethod = store.useState('openMethod');
  const instantType = store.useState('instantType');
  const popupProps = store.useState('popupProps');
  const transitionStatus = store.useState('transitionStatus');
  const inputInsidePopup = store.useState('inputInsidePopup');
  const inputElement = store.useState('inputElement');
  const modal = store.useState('modal');
  const rootId = store.useState('id');

  const empty = useListEmpty();
  const popupId = () =>
    (componentProps.id as string | undefined) ??
    (inputInsidePopup() ? getComboboxPopupId(rootId()) : undefined);

  createEffect(popupId, (id) => {
    // Prefer the rendered DOM id, which a `render` prop element or function may override.
    store.set('popupElementId', store.context.popupRef.current?.id || id);
    return () => {
      store.set('popupElementId', undefined);
    };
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

  const state: ComboboxPopupState = {
    get open() {
      return open();
    },
    get side() {
      return positioning.side;
    },
    get align() {
      return positioning.align;
    },
    get anchorHidden() {
      return positioning.anchorHidden;
    },
    get transitionStatus() {
      return transitionStatus();
    },
    get empty() {
      return empty();
    },
    get instant() {
      return instantType();
    },
  };

  const setPopupElement = store.useStateSetter('popupElement');

  // Solid: clears what the ref set (upstream: the ref is called with `null`).
  let popupElement: HTMLDivElement | null = null;
  onCleanup(() => {
    if (store.context.popupRef.current === popupElement) {
      store.context.popupRef.current = null;
    }
    if (store.state.popupElement === popupElement) {
      setPopupElement(null);
    }
  });

  const element = useRenderElement('div', componentProps, {
    state,
    ref: [
      (node: HTMLDivElement) => {
        popupElement = node;
        store.context.popupRef.current = node;
      },
      setPopupElement,
    ],
    props: [
      createLiveProps(() => popupProps() as HTMLProps),
      {
        get id() {
          return popupId();
        },
        get role() {
          return inputInsidePopup() ? 'dialog' : 'presentation';
        },
        // Solid: `onFocusIn`, since upstream relies on React's bubbling `onFocus`.
        onFocusIn(event: FocusEvent & { currentTarget: HTMLElement }) {
          const target = getTarget(event) as Element | null;
          if (
            untrack(openMethod) !== 'touch' &&
            (contains(store.state.listElement, target) || target === event.currentTarget)
          ) {
            store.context.inputRef.current?.focus();
          }
        },
      },
      createLiveProps(() => getDisabledMountTransitionStyles(transitionStatus())),
      elementProps,
    ],
    stateAttributesMapping: popupTransitionStateMapping,
  });

  // Default initial focus logic:
  // If opened by touch, focus the popup element to prevent the virtual keyboard from opening
  // (this is required for Android specifically as iOS handles this automatically).
  const computedDefaultInitialFocus = () =>
    inputInsidePopup()
      ? (interactionType: InteractionType) =>
          interactionType === 'touch' ? store.context.popupRef.current : inputElement()
      : false;

  const resolvedInitialFocus = () =>
    componentProps.initialFocus === undefined
      ? computedDefaultInitialFocus()
      : componentProps.initialFocus;

  const resolvedFinalFocus = () =>
    componentProps.finalFocus ?? (inputInsidePopup() ? undefined : false);

  const focusManagerModal = () => !inputInsidePopup() || modal();

  return (
    <FloatingFocusManager
      store={store.interactions}
      disabled={!mounted()}
      modal={focusManagerModal()}
      openInteractionType={openMethod()}
      initialFocus={resolvedInitialFocus()}
      returnFocus={resolvedFinalFocus()}
      getInsideElements={() => [
        store.context.startDismissRef.current,
        store.context.endDismissRef.current,
      ]}
    >
      {element}
      <Show when={focusManagerModal()}>
        <ComboboxInternalDismissButton ref={store.context.endDismissRef} />
      </Show>
    </FloatingFocusManager>
  );
}

export interface ComboboxPopupState {
  /**
   * Whether the component is open.
   */
  open: boolean;
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side;
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * Whether the anchor element is hidden.
   */
  anchorHidden: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * Whether there are no items to display.
   */
  empty: boolean;
  /**
   * Whether transitions should be skipped.
   */
  instant: 'click' | 'dismiss' | undefined;
}

export interface ComboboxPopupProps extends BaseUIComponentProps<'div', ComboboxPopupState> {
  /**
   * Determines the element to focus when the popup is opened.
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
    | ((openType: InteractionType) => void | boolean | HTMLElement | null)
    | undefined;
  /**
   * Determines the element to focus when the popup is closed.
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
    | ((closeType: InteractionType) => void | boolean | HTMLElement | null)
    | undefined;
}

export namespace ComboboxPopup {
  export type State = ComboboxPopupState;
  export type Props = ComboboxPopupProps;
}
