// Port of packages/react/src/collapsible/trigger/CollapsibleTrigger.tsx
// Solid: props and context are read lazily (getters); the component's `ref` stays in the element
// props.
// Solid-only: without a `render` prop the button is rendered with its attributes bound directly and
// the user's other props spread separately (see `utils/directProps.ts`); its handlers are chained
// as the merged path's `mergeProps` chains them.
import { isStatic, omit, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { makeEventPreventable } from '../../merge-props';
import type { BaseUIEvent } from '../../internals/types';
import { triggerOpenStateMapping } from '../../utils/collapsibleOpenStateMapping';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, NativeButtonProps } from '../../internals/types';
import { useButton } from '../../internals/use-button';
import { useCollapsibleRootContext } from '../root/CollapsibleRootContext';
import type { CollapsibleRootState } from '../root/CollapsibleRoot';

const stateAttributesMapping: StateAttributesMapping<CollapsibleRootState> = {
  ...triggerOpenStateMapping,
  ...transitionStatusMapping,
};

/**
 * A button that opens and closes the collapsible panel.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Collapsible](https://base-ui.com/react/components/collapsible)
 */
export function CollapsibleTrigger(componentProps: CollapsibleTrigger.Props) {
  const context = useCollapsibleRootContext();
  const { handleTrigger, state } = context;

  const disabled = () => componentProps.disabled || context.disabled;

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
  });

  const triggerState: CollapsibleTriggerState = {
    get open() {
      return state.open;
    },
    get disabled() {
      return disabled();
    },
    get transitionStatus() {
      return state.transitionStatus;
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const userProps = componentProps as Record<string, any>;
    // `getButtonProps` reads `native` once, when it is called.
    const native = untrack(() => componentProps.nativeButton ?? true);
    const buttonHandlers = getButtonEventHandlers({
      // The user's handler runs first and can skip the toggle with `preventBaseUIHandler()`.
      onClick(event: BaseUIEvent<MouseEvent>) {
        makeEventPreventable(event);
        userProps.onClick?.(event);
        if (!event.baseUIHandlerPrevented) {
          handleTrigger(event);
        }
      },
      onMouseDown: (event) => userProps.onMouseDown?.(event),
      onKeyDown: (event) => userProps.onKeyDown?.(event),
      onKeyUp: (event) => userProps.onKeyUp?.(event),
      onPointerDown: (event) => userProps.onPointerDown?.(event),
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
    const ariaDisabled = () => focusableWhenDisabledProps['aria-disabled'];
    const element = (
      <button
        type="button"
        role={native ? undefined : 'button'}
        aria-controls={context.open ? context.panelId : undefined}
        aria-expanded={context.open ? 'true' : 'false'}
        tabindex={focusableWhenDisabledProps.tabindex}
        disabled={focusableWhenDisabledProps.disabled}
        aria-disabled={ariaDisabled() === undefined ? undefined : ariaDisabled() ? 'true' : 'false'}
        data-panel-open={state.open ? '' : undefined}
        data-disabled={disabled() ? '' : undefined}
        data-starting-style={state.transitionStatus === 'starting' ? '' : undefined}
        data-ending-style={state.transitionStatus === 'ending' ? '' : undefined}
        class={resolveClassName(componentProps.class as any, triggerState)}
        style={resolveStyle(componentProps.style as any, triggerState)}
        ref={useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, buttonRef)!}
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={onKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
      >
        {componentProps.children}
      </button>
    ) as HTMLElement;
    spreadOtherProps(element, componentProps, otherKeys, DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'class', 'disabled', 'render', 'nativeButton', 'style');
  return useRenderElement<CollapsibleTriggerState, HTMLElement, 'button'>('button', componentProps, {
    state: triggerState,
    ref: [buttonRef],
    props: [
      {
        get 'aria-controls'() {
          return context.open ? context.panelId : undefined;
        },
        get 'aria-expanded'() {
          return context.open;
        },
        onClick: handleTrigger,
      },
      elementProps,
      getButtonProps,
    ],
    stateAttributesMapping,
  });
}

const DIRECT_PROPS = createDirectProps(
  // The props the component reads itself, and the handlers chained with the button's.
  [
    'class',
    'disabled',
    'render',
    'nativeButton',
    'style',
    'ref',
    'children',
    'onClick',
    'onMouseDown',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
  ],
  // The attributes the component binds itself.
  [
    'type',
    'role',
    'aria-controls',
    'aria-expanded',
    'tabindex',
    'tabIndex',
    'aria-disabled',
    'data-panel-open',
    'data-disabled',
    'data-starting-style',
    'data-ending-style',
  ],
);

export interface CollapsibleTriggerState extends CollapsibleRootState {}

export interface CollapsibleTriggerProps
  extends NativeButtonProps, BaseUIComponentProps<'button', CollapsibleTriggerState> {}

export namespace CollapsibleTrigger {
  export type State = CollapsibleTriggerState;
  export type Props = CollapsibleTriggerProps;
}
