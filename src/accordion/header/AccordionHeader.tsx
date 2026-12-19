// Port of packages/react/src/accordion/header/AccordionHeader.tsx
// Solid: the component's `ref` stays in the element props.
import { omit } from 'solid-js';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import type { AccordionItemState } from '../item/AccordionItem';
import { useAccordionItemContext } from '../item/AccordionItemContext';
import { accordionStateAttributesMapping } from '../item/stateAttributesMapping';

/**
 * A heading that labels the corresponding panel.
 * Renders an `<h3>` element.
 *
 * Documentation: [Base UI Accordion](https://base-ui.com/react/components/accordion)
 */
export function AccordionHeader(componentProps: AccordionHeader.Props) {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const { state } = useAccordionItemContext();

  const element = useRenderElement('h3', componentProps, {
    state,
    props: elementProps,
    stateAttributesMapping: accordionStateAttributesMapping,
  });

  return element;
}

export interface AccordionHeaderState extends AccordionItemState {}

export interface AccordionHeaderProps extends BaseUIComponentProps<'h3', AccordionHeaderState> {}

export namespace AccordionHeader {
  export type State = AccordionHeaderState;
  export type Props = AccordionHeaderProps;
}
