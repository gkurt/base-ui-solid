// Port of packages/react/src/collapsible/trigger/CollapsibleTrigger.tsx
// Solid: props and context are read lazily (getters); the component's `ref` stays in the element
// props.
import { omit } from 'solid-js';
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

  const elementProps = omit(componentProps, 'class', 'disabled', 'render', 'nativeButton', 'style');

  const disabled = () => componentProps.disabled || context.disabled;

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return componentProps.nativeButton ?? true;
    },
  });

  return useRenderElement<CollapsibleTriggerState, HTMLElement, 'button'>('button', componentProps, {
    state: {
      get open() {
        return state.open;
      },
      get disabled() {
        return disabled();
      },
      get transitionStatus() {
        return state.transitionStatus;
      },
    },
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

export interface CollapsibleTriggerState extends CollapsibleRootState {}

export interface CollapsibleTriggerProps
  extends NativeButtonProps, BaseUIComponentProps<'button', CollapsibleTriggerState> {}

export namespace CollapsibleTrigger {
  export type State = CollapsibleTriggerState;
  export type Props = CollapsibleTriggerProps;
}
