// Port of packages/react/src/accordion/trigger/AccordionTrigger.tsx
// Solid: props and contexts are read lazily (getters); the component's `ref` stays in the
// element props. The id registration layout effect is a two-phase `createEffect` on
// `registeredId`.
// Solid-only: without a `render` prop the button is rendered with its attributes bound directly and
// the user's other props spread separately (see `utils/directProps.ts`); its handlers are chained
// as the merged path's `mergeProps` chains them.
import { createEffect, isStatic, omit, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { makeEventPreventable } from '../../merge-props';
import type { BaseUIEvent } from '../../internals/types';
import { triggerOpenStateMapping } from '../../utils/collapsibleOpenStateMapping';
import type { BaseUIComponentProps, NativeButtonProps } from '../../internals/types';
import { useButton } from '../../internals/use-button';
import { useCollapsibleRootContext } from '../../collapsible/root/CollapsibleRootContext';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import type { AccordionItemState } from '../item/AccordionItem';
import { useAccordionItemContext } from '../item/AccordionItemContext';
import { accordionStateAttributesMapping } from '../item/stateAttributesMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import { resolveRenderedId } from '../../internals/resolveRenderedId';

const stateAttributesMapping: StateAttributesMapping<AccordionItemState> = {
  ...accordionStateAttributesMapping,
  ...triggerOpenStateMapping,
};

/**
 * A button that opens and closes the corresponding panel.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Accordion](https://base-ui.com/react/components/accordion)
 */

export function AccordionTrigger(componentProps: AccordionTrigger.Props) {
  const collapsibleContext = useCollapsibleRootContext();
  const { handleTrigger } = collapsibleContext;

  const disabled = () => componentProps.disabled || collapsibleContext.disabled;

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
  });

  const itemContext = useAccordionItemContext();
  const { state, setTriggerId } = itemContext;
  const id = () =>
    resolveRenderedId(
      { id: componentProps.id || undefined, render: componentProps.render },
      itemContext.defaultTriggerId,
    ) || undefined;
  // `null` tells the panel that the rendered element has no id.
  const registeredId = () => {
    const resolved = id();
    return resolved === itemContext.defaultTriggerId ? undefined : (resolved ?? null);
  };

  createEffect(registeredId, (currentRegisteredId) => {
    setTriggerId((currentId) => {
      if (currentRegisteredId !== undefined) {
        return currentRegisteredId;
      }
      return currentId === null ? undefined : currentId;
    });
    return () => {
      setTriggerId((currentId) => (currentId === currentRegisteredId ? null : currentId));
    };
  });

  const props = {
    get 'aria-controls'() {
      return collapsibleContext.open ? collapsibleContext.panelId : undefined;
    },
    get 'aria-expanded'() {
      return collapsibleContext.open;
    },
    get id() {
      return id();
    },
    onClick: handleTrigger,
  };

  // Solid: upstream spreads the item state, then overrides `disabled`.
  const triggerState: AccordionTriggerState = {
    get value() {
      return state.value;
    },
    get disabled() {
      return disabled();
    },
    get orientation() {
      return state.orientation;
    },
    get hidden() {
      return state.hidden;
    },
    get index() {
      return state.index;
    },
    get open() {
      return state.open;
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
        id={id()}
        aria-controls={props['aria-controls']}
        aria-expanded={collapsibleContext.open ? 'true' : 'false'}
        tabindex={focusableWhenDisabledProps.tabindex}
        disabled={focusableWhenDisabledProps.disabled}
        aria-disabled={ariaDisabled() === undefined ? undefined : ariaDisabled() ? 'true' : 'false'}
        data-disabled={disabled() ? '' : undefined}
        data-orientation={state.orientation}
        data-hidden={state.hidden ? '' : undefined}
        data-index={String(state.index)}
        data-panel-open={state.open ? '' : undefined}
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

  const elementProps = omit(
    componentProps,
    'disabled',
    'class',
    'id',
    'render',
    'nativeButton',
    'style',
  );
  const element = useRenderElement<AccordionTriggerState, HTMLElement, 'button'>('button', componentProps, {
    state: triggerState,
    ref: [buttonRef],
    props: [props, elementProps, getButtonProps],
    stateAttributesMapping,
  });

  return element;
}

const DIRECT_PROPS = createDirectProps(
  // The props the component reads itself, and the handlers chained with the button's.
  [
    'disabled',
    'class',
    'id',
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
    'data-disabled',
    'data-orientation',
    'data-hidden',
    'data-index',
    'data-panel-open',
  ],
);

export interface AccordionTriggerState extends AccordionItemState {}

export interface AccordionTriggerProps
  extends NativeButtonProps, BaseUIComponentProps<'button', AccordionTriggerState> {}

export namespace AccordionTrigger {
  export type State = AccordionTriggerState;
  export type Props = AccordionTriggerProps;
}
