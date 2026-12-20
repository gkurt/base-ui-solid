// Port of packages/react/src/accordion/header/AccordionHeader.tsx
// Solid: the component's `ref` stays in the element props.
// Solid-only: without a `render` prop the element is rendered with its state attributes bound
// directly and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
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
  const { state } = useAccordionItemContext();

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const element = (
      <h3
        data-disabled={state.disabled ? '' : undefined}
        data-orientation={state.orientation}
        data-hidden={state.hidden ? '' : undefined}
        data-index={String(state.index)}
        data-open={state.open ? '' : undefined}
        data-closed={state.open ? undefined : ''}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, undefined) ?? undefined}
      >
        {componentProps.children}
      </h3>
    ) as HTMLElement;
    spreadOtherProps(element, componentProps, otherKeys, DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const element = useRenderElement('h3', componentProps, {
    state,
    props: elementProps,
    stateAttributesMapping: accordionStateAttributesMapping,
  });

  return element;
}

const DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  ['data-disabled', 'data-orientation', 'data-hidden', 'data-index', 'data-open', 'data-closed'],
);

export interface AccordionHeaderState extends AccordionItemState {}

export interface AccordionHeaderProps extends BaseUIComponentProps<'h3', AccordionHeaderState> {}

export namespace AccordionHeader {
  export type State = AccordionHeaderState;
  export type Props = AccordionHeaderProps;
}
