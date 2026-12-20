// Port of packages/react/src/accordion/item/AccordionItem.tsx
// Solid: props and contexts are read lazily (getters); the component's `ref` stays in the element
// props. The state and context values are static objects with getters. The element is rendered
// as the providers' child so its children resolve the contexts (PORTING.md).
// Solid-only: without a `render` prop the element is rendered with its state attributes bound
// directly and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useCollapsibleRoot } from '../../collapsible/root/useCollapsibleRoot';
import type { UseCollapsibleRootParameters } from '../../collapsible/root/useCollapsibleRoot';
import type { CollapsibleRoot } from '../../collapsible/root/CollapsibleRoot';
import { CollapsibleRootContext } from '../../collapsible/root/CollapsibleRootContext';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import type { AccordionRootState } from '../root/AccordionRoot';
import { useAccordionRootContext } from '../root/AccordionRootContext';
import { AccordionItemContext } from './AccordionItemContext';
import { accordionStateAttributesMapping } from './stateAttributesMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { REASONS } from '../../internals/reasons';

/**
 * Groups an accordion header with the corresponding panel.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Accordion](https://base-ui.com/react/components/accordion)
 */
export function AccordionItem(componentProps: AccordionItem.Props) {
  const { ref: listItemRef, index } = useCompositeListItem();

  const rootContext = useAccordionRootContext();
  const { handleValueChange, state: rootState } = rootContext;

  const fallbackValue = useBaseUiId();

  const value = () => componentProps.value ?? fallbackValue();

  const disabled = () => (componentProps.disabled ?? false) || rootContext.disabled;

  const isOpen = () => rootContext.value.includes(value());

  const onOpenChange = (nextOpen: boolean, eventDetails: CollapsibleRoot.ChangeEventDetails) => {
    componentProps.onOpenChange?.(nextOpen, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    handleValueChange(untrack(value), nextOpen, eventDetails);
  };

  const collapsible = useCollapsibleRoot({
    get open() {
      return isOpen();
    },
    onOpenChange,
    get disabled() {
      return disabled();
    },
  });

  const state: AccordionItemState = {
    // Solid: upstream spreads the root state, then overrides `disabled`.
    get value() {
      return rootState.value;
    },
    get disabled() {
      return disabled();
    },
    get orientation() {
      return rootState.orientation;
    },
    get hidden() {
      return !isOpen() && !collapsible.mounted;
    },
    get index() {
      return index();
    },
    get open() {
      return isOpen();
    },
  };

  const defaultTriggerId = useBaseUiId();
  // `undefined` uses the initial generated fallback; `null` means the trigger unmounted.
  const [registeredTriggerId, setTriggerId] = signal<string | null | undefined>(undefined);
  const triggerId = () => {
    const registered = registeredTriggerId();
    return registered === null ? undefined : (registered ?? defaultTriggerId());
  };

  const accordionItemContext: AccordionItemContext = {
    get defaultTriggerId() {
      return defaultTriggerId();
    },
    get open() {
      return isOpen();
    },
    state,
    setTriggerId,
    get triggerId() {
      return triggerId();
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  const directPath =
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  // Solid: called from the providers' children, see the header.
  const renderElement = () =>
    untrack(() => {
      if (directPath) {
        const element = (
          <div
            data-disabled={disabled() ? '' : undefined}
            data-orientation={state.orientation}
            data-hidden={state.hidden ? '' : undefined}
            data-index={String(index())}
            data-open={isOpen() ? '' : undefined}
            data-closed={isOpen() ? undefined : ''}
            class={resolveClassName(componentProps.class as any, state)}
            style={resolveStyle(componentProps.style as any, state)}
            ref={useMergedRefs<HTMLElement>(componentProps.ref as any, listItemRef)!}
          >
            {componentProps.children}
          </div>
        ) as HTMLElement;
        spreadOtherProps(element, componentProps, otherKeys!, DIRECT_PROPS);
        return element;
      }
      return useRenderElement<AccordionItemState, HTMLElement, 'div'>('div', componentProps, {
        state,
        ref: [listItemRef],
        props: omit(componentProps, 'class', 'disabled', 'onOpenChange', 'render', 'value', 'style'),
        stateAttributesMapping: accordionStateAttributesMapping,
      });
    });

  return (
    <CollapsibleRootContext value={collapsible}>
      <AccordionItemContext value={accordionItemContext}>{renderElement()}</AccordionItemContext>
    </CollapsibleRootContext>
  );
}

const DIRECT_PROPS = createDirectProps(
  ['class', 'disabled', 'onOpenChange', 'render', 'value', 'style', 'ref', 'children'],
  ['data-disabled', 'data-orientation', 'data-hidden', 'data-index', 'data-open', 'data-closed'],
);

export interface AccordionItemState extends AccordionRootState {
  /**
   * Whether the accordion item's panel is currently hidden.
   */
  hidden: boolean;
  /**
   * The item index.
   */
  index: number;
  /**
   * Whether the component is open.
   */
  open: boolean;
}

export interface AccordionItemProps
  extends
    BaseUIComponentProps<'div', AccordionItemState>,
    Partial<Pick<UseCollapsibleRootParameters, 'disabled'>> {
  /**
   * A unique value that identifies this accordion item.
   * If no value is provided, a unique ID will be generated automatically.
   * Use when controlling the accordion programmatically, or to set an initial
   * open state.
   * @example
   * ```tsx
   * <Accordion.Root value={['a']}>
   *   <Accordion.Item value="a" /> // initially open
   *   <Accordion.Item value="b" /> // initially closed
   * </Accordion.Root>
   * ```
   */
  value?: any;
  /**
   * Event handler called when the panel is opened or closed.
   */
  onOpenChange?:
    ((open: boolean, eventDetails: AccordionItem.ChangeEventDetails) => void) | undefined;
}

export type AccordionItemChangeEventReason = typeof REASONS.triggerPress | typeof REASONS.none;

export type AccordionItemChangeEventDetails =
  BaseUIChangeEventDetails<AccordionItem.ChangeEventReason>;

export namespace AccordionItem {
  export type State = AccordionItemState;
  export type Props = AccordionItemProps;
  export type ChangeEventReason = AccordionItemChangeEventReason;
  export type ChangeEventDetails = AccordionItemChangeEventDetails;
}
