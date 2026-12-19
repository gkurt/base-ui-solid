// Port of packages/react/src/accordion/trigger/AccordionTrigger.tsx
// Solid: props and contexts are read lazily (getters); the component's `ref` stays in the
// element props. The id registration layout effect is a two-phase `createEffect` on
// `registeredId`.
import { createEffect, omit } from 'solid-js';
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
  const elementProps = omit(
    componentProps,
    'disabled',
    'class',
    'id',
    'render',
    'nativeButton',
    'style',
  );

  const collapsibleContext = useCollapsibleRootContext();
  const { handleTrigger } = collapsibleContext;

  const disabled = () => componentProps.disabled || collapsibleContext.disabled;

  const { getButtonProps, buttonRef } = useButton({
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

  const element = useRenderElement<AccordionTriggerState, HTMLElement, 'button'>('button', componentProps, {
    // Solid: upstream spreads the item state, then overrides `disabled`.
    state: {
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
    },
    ref: [buttonRef],
    props: [props, elementProps, getButtonProps],
    stateAttributesMapping,
  });

  return element;
}

export interface AccordionTriggerState extends AccordionItemState {}

export interface AccordionTriggerProps
  extends NativeButtonProps, BaseUIComponentProps<'button', AccordionTriggerState> {}

export namespace AccordionTrigger {
  export type State = AccordionTriggerState;
  export type Props = AccordionTriggerProps;
}
