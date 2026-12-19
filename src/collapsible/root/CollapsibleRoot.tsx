// Port of packages/react/src/collapsible/root/CollapsibleRoot.tsx
// Solid: props are read lazily (getters into `useCollapsibleRoot`); the component's `ref` stays in
// the element props. The element is rendered as the provider's child so its children resolve the
// context (PORTING.md).
import { omit, untrack } from 'solid-js';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useCollapsibleRoot } from './useCollapsibleRoot';
import type { UseCollapsibleRootReturnValue } from './useCollapsibleRoot';
import { CollapsibleRootContext } from './CollapsibleRootContext';
import { collapsibleStateAttributesMapping } from './stateAttributesMapping';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { REASONS } from '../../internals/reasons';

/**
 * Groups all parts of the collapsible.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Collapsible](https://base-ui.com/react/components/collapsible)
 */
export function CollapsibleRoot(componentProps: CollapsibleRoot.Props) {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'defaultOpen',
    'disabled',
    'onOpenChange',
    'open',
    'style',
  );

  const collapsible = useCollapsibleRoot({
    get open() {
      return componentProps.open;
    },
    get defaultOpen() {
      return componentProps.defaultOpen ?? false;
    },
    onOpenChange: (open, eventDetails) => componentProps.onOpenChange?.(open, eventDetails),
    get disabled() {
      return componentProps.disabled ?? false;
    },
  });

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() =>
      useRenderElement('div', componentProps, {
        state: collapsible.state,
        props: elementProps,
        stateAttributesMapping: collapsibleStateAttributesMapping,
      }),
    );

  return <CollapsibleRootContext value={collapsible}>{renderElement()}</CollapsibleRootContext>;
}

export interface CollapsibleRootState extends Pick<
  UseCollapsibleRootReturnValue,
  'open' | 'disabled' | 'transitionStatus'
> {}

export interface CollapsibleRootProps extends BaseUIComponentProps<'div', CollapsibleRootState> {
  /**
   * Whether the collapsible panel is currently open.
   *
   * To render an uncontrolled collapsible, use the `defaultOpen` prop instead.
   */
  open?: boolean | undefined;
  /**
   * Whether the collapsible panel is initially open.
   *
   * To render a controlled collapsible, use the `open` prop instead.
   * @default false
   */
  defaultOpen?: boolean | undefined;
  /**
   * Event handler called when the panel is opened or closed.
   */
  onOpenChange?:
    ((open: boolean, eventDetails: CollapsibleRootChangeEventDetails) => void) | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
}

export type CollapsibleRootChangeEventReason = typeof REASONS.triggerPress | typeof REASONS.none;
export type CollapsibleRootChangeEventDetails =
  BaseUIChangeEventDetails<CollapsibleRootChangeEventReason>;

export namespace CollapsibleRoot {
  export type State = CollapsibleRootState;
  export type Props = CollapsibleRootProps;
  export type ChangeEventReason = CollapsibleRootChangeEventReason;
  export type ChangeEventDetails = CollapsibleRootChangeEventDetails;
}
