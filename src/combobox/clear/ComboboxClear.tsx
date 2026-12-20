// Port of packages/react/src/combobox/clear/ComboboxClear.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. Store and
// context reads are accessors, the state is a getter object and the handlers read the latest
// values when they fire. The early `return null` becomes a `<Show>` around the element, and
// `clearRef` is cleared when the element unmounts (Solid never calls refs with `null`). Without a
// `render` prop, the element is rendered with its attributes bound directly (Solid-only, see
// `CheckboxRoot`).
import { omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useComboboxInputValueContext, useComboboxRootContext } from '../root/ComboboxRootContext';
import type { BaseUIComponentProps, BaseUIEvent, NativeButtonProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
} from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { makeEventPreventable } from '../../merge-props';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useButton } from '../../internals/use-button';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { getHighlightReason } from '../../utils/getHighlightReason';
import { triggerOpenStateMapping } from '../../utils/popups/popupStateMapping';

const stateAttributesMapping: StateAttributesMapping<ComboboxClearState> = {
  ...transitionStatusMapping,
  ...triggerOpenStateMapping,
};

/**
 * Clears the value when clicked.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxClear(componentProps: ComboboxClear.Props): JSX.Element {
  const fieldRootContext = useFieldRootContext();
  const store = useComboboxRootContext();

  const selectionMode = store.useState('selectionMode');
  const comboboxDisabled = store.useState('disabled');
  const readOnly = store.useState('readOnly');
  const open = store.useState('open');
  const selectedValue = store.useState('selectedValue');
  const hasSelectionChips = store.useState('hasSelectionChips');

  const inputValue = useComboboxInputValueContext();

  const visible = () => {
    const mode = selectionMode();
    if (mode === 'none') {
      return inputValue() !== '';
    }
    if (mode === 'single') {
      return selectedValue() != null;
    }
    return hasSelectionChips();
  };

  const disabled = () =>
    fieldRootContext.disabled || comboboxDisabled() || (componentProps.disabled ?? false);

  const { buttonRef, getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps } = useButton({
    get native() {
      return componentProps.nativeButton ?? true;
    },
    get disabled() {
      return disabled();
    },
  });

  const { mounted, transitionStatus, setMounted } = useTransitionStatus(visible);

  const state: ComboboxClearState = {
    get disabled() {
      return disabled();
    },
    get visible() {
      return visible();
    },
    get open() {
      return open();
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  useOpenChangeComplete({
    get open() {
      return visible();
    },
    ref: store.context.clearRef,
    onComplete() {
      if (!untrack(visible)) {
        setMounted(false);
      }
    },
  });

  const shouldRender = () => (componentProps.keepMounted ?? false) || mounted();

  const ownProps = {
    tabindex: -1,
    children: 'x',
    // Avoid stealing focus from the input.
    onMouseDown(event: MouseEvent) {
      event.preventDefault();
    },
    onClick(event: MouseEvent) {
      if (untrack(disabled) || store.state.readOnly) {
        return;
      }

      const type = getHighlightReason(event);
      const mode = store.state.selectionMode;

      store.context.setInputValue('', createChangeEventDetails(REASONS.clearPress, event));

      if (mode !== 'none') {
        store.context.setSelectedValue(
          Array.isArray(store.state.selectedValue) ? [] : null,
          createChangeEventDetails(REASONS.clearPress, event),
        );
        // A distinct object shape: `Store.update` iterates own keys, so passing an explicit
        // `selectedIndex: undefined` would overwrite the state instead of leaving it alone.
        store.context.setIndices({
          activeIndex: null,
          selectedIndex: null,
          type,
          event,
        });
      } else {
        store.context.setIndices({ activeIndex: null, type, event });
      }

      store.context.inputRef.current?.focus();
    },
  };

  // Solid-only: the common case binds the element's attributes directly in JSX instead of merging
  // the props layers (see `CheckboxRoot`); the handlers are chained in the order `mergeProps`
  // chains them. The merged path is kept for a `render` prop, `nativeButton={false}`, props passed
  // through a spread and a prop that sets a bound attribute.
  const otherKeys = getOtherPropKeys(componentProps, CLEAR_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isDefaultRender(componentProps) &&
    untrack(() => componentProps.nativeButton) !== false;
  const elementProps = fastPath
    ? undefined
    : omit(componentProps, 'render', 'class', 'disabled', 'nativeButton', 'keepMounted', 'style');

  return (
    <Show when={shouldRender()}>
      {(_shouldRender) => {
        let element: HTMLButtonElement | null = null;
        onCleanup(() => {
          if (store.context.clearRef.current === element) {
            store.context.clearRef.current = null;
          }
        });

        const setClearRef = (node: HTMLButtonElement) => {
          element = node;
          store.context.clearRef.current = node;
        };

        if (fastPath) {
          const userProps = componentProps as Record<string, any>;
          const buttonHandlers = getButtonEventHandlers({
            onClick: (event) => runHandlers(event, userProps.onClick, ownProps.onClick),
            onMouseDown: (event) =>
              runHandlers(event, userProps.onMouseDown, ownProps.onMouseDown),
            onKeyDown: (event) => userProps.onKeyDown?.(event),
            onKeyUp: (event) => userProps.onKeyUp?.(event),
            onPointerDown: (event) => userProps.onPointerDown?.(event),
          });
          const ref = useMergedRefs<HTMLButtonElement>(
            untrack(() => userProps.ref),
            buttonRef,
            setClearRef,
          );
          // A `children` prop that is present replaces the default label, as in the merged props.
          const hasChildren = 'children' in componentProps;
          const button = (
            <button
              type="button"
              tabindex={-1}
              disabled={focusableWhenDisabledProps.disabled}
              data-disabled={disabled() ? '' : undefined}
              data-visible={visible() ? '' : undefined}
              data-popup-open={open() ? '' : undefined}
              data-starting-style={transitionStatus() === 'starting' ? '' : undefined}
              data-ending-style={transitionStatus() === 'ending' ? '' : undefined}
              class={resolveClassName(userProps.class, state)}
              style={resolveStyle(userProps.style, state)}
              ref={ref!}
              onClick={buttonHandlers.onClick}
              onMouseDown={buttonHandlers.onMouseDown}
              onKeyDown={(event: KeyboardEvent) =>
                runHandlers(event, focusableWhenDisabledProps.onKeyDown, buttonHandlers.onKeyDown)
              }
              onKeyUp={buttonHandlers.onKeyUp}
              onPointerDown={buttonHandlers.onPointerDown}
            >
              {hasChildren ? componentProps.children : ownProps.children}
            </button>
          ) as HTMLButtonElement;
          spreadOtherProps(button, componentProps, otherKeys!, CLEAR_DIRECT_PROPS);
          return button;
        }

        return useRenderElement('button', componentProps, {
          state,
          ref: [buttonRef, setClearRef],
          props: [ownProps, elementProps, getButtonProps],
          stateAttributesMapping,
        });
      }}
    </Show>
  );
}

const CLEAR_DIRECT_PROPS = createDirectProps(
  // The props the button reads itself.
  [
    'render',
    'class',
    'style',
    'disabled',
    'nativeButton',
    'keepMounted',
    'ref',
    'children',
    // Chained with the button's handlers.
    'onClick',
    'onMouseDown',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
  ],
  // The attributes the button binds itself.
  [
    'type',
    'tabindex',
    'tabIndex',
    'data-disabled',
    'data-visible',
    'data-popup-open',
    'data-starting-style',
    'data-ending-style',
  ],
);

/**
 * Solid-only: calls the handlers in order (the order `mergeProps` chains them, rightmost first)
 * until one calls `event.preventBaseUIHandler()`.
 */
function runHandlers(event: Event, ...handlers: Array<((event: any) => void) | undefined>) {
  const baseUIEvent = makeEventPreventable(event as BaseUIEvent<Event>);
  for (let i = 0; i < handlers.length; i += 1) {
    const handler = handlers[i];
    if (handler) {
      handler(event);
      if (baseUIEvent.baseUIHandlerPrevented) {
        return;
      }
    }
  }
}

export interface ComboboxClearState {
  /**
   * Whether the popup is open.
   */
  open: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the clear button should be visible.
   */
  visible: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface ComboboxClearProps
  extends NativeButtonProps, BaseUIComponentProps<'button', ComboboxClearState> {
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Whether the component should remain mounted in the DOM when not visible.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace ComboboxClear {
  export type State = ComboboxClearState;
  export type Props = ComboboxClearProps;
}
