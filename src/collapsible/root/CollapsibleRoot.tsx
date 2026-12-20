// Port of packages/react/src/collapsible/root/CollapsibleRoot.tsx
// Solid: props are read lazily (getters into `useCollapsibleRoot`); the component's `ref` stays in
// the element props. The element is rendered as the provider's child so its children resolve the
// context (PORTING.md).
// Solid-only: without a `render` prop the element is rendered with its state attributes bound
// directly and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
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

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  const directPath =
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  // Solid: called from the provider's children, see the header.
  const renderElement = () =>
    untrack(() => {
      const state = collapsible.state;
      if (directPath) {
        const element = (
          <div
            data-open={state.open ? '' : undefined}
            data-closed={state.open ? undefined : ''}
            data-disabled={state.disabled ? '' : undefined}
            data-starting-style={state.transitionStatus === 'starting' ? '' : undefined}
            data-ending-style={state.transitionStatus === 'ending' ? '' : undefined}
            class={resolveClassName(componentProps.class as any, state)}
            style={resolveStyle(componentProps.style as any, state)}
            ref={useMergedRefs<HTMLElement>(componentProps.ref as any, undefined) ?? undefined}
          >
            {componentProps.children}
          </div>
        ) as HTMLElement;
        spreadOtherProps(element, componentProps, otherKeys!, DIRECT_PROPS);
        return element;
      }
      return useRenderElement('div', componentProps, {
        state,
        props: omit(
          componentProps,
          'render',
          'class',
          'defaultOpen',
          'disabled',
          'onOpenChange',
          'open',
          'style',
        ),
        stateAttributesMapping: collapsibleStateAttributesMapping,
      });
    });

  return <CollapsibleRootContext value={collapsible}>{renderElement()}</CollapsibleRootContext>;
}

const DIRECT_PROPS = createDirectProps(
  [
    'render',
    'class',
    'defaultOpen',
    'disabled',
    'onOpenChange',
    'open',
    'style',
    'ref',
    'children',
  ],
  ['data-open', 'data-closed', 'data-disabled', 'data-starting-style', 'data-ending-style'],
);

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
