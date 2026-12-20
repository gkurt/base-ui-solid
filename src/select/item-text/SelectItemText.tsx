// Port of packages/react/src/select/item-text/SelectItemText.tsx
// Solid: a plain function component (no `React.memo`); the component's `ref` stays in the element
// props. Upstream's callback ref is re-created when the item's index changes; here an effect on the
// index records the first item's text element. Solid never calls refs with `null`, so the item's
// `textRef` is cleared in `onCleanup`. Without a `render` prop, the element is rendered with its
// attributes bound directly (Solid-only, see `CheckboxRoot`).
import { createEffect, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useSelectItemContext } from '../item/SelectItemContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
} from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';

/**
 * A text label of the select item.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectItemText(componentProps: SelectItemText.Props): JSX.Element {
  const itemContext = useSelectItemContext();
  const { textRef } = itemContext;
  const store = useSelectRootContext();

  let node: HTMLElement | null = null;

  createEffect(
    () => itemContext.index,
    (index) => {
      if (!node) {
        return;
      }

      if (index === 0) {
        store.context.firstItemTextRef.current = node;
      }
    },
  );

  onCleanup(() => {
    if (textRef.current === node) {
      textRef.current = null;
    }
    node = null;
  });

  const setNode = (element: HTMLElement) => {
    node = element;
  };

  const otherKeys = getOtherPropKeys(componentProps, ITEM_TEXT_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isDefaultRender(componentProps)
  ) {
    const ref = useMergedRefs<HTMLElement>(
      untrack(() => componentProps.ref) as any,
      setNode,
      textRef,
    );
    const element = (
      <div
        class={resolveClassName(componentProps.class as any, EMPTY_OBJECT)}
        style={resolveStyle(componentProps.style as any, EMPTY_OBJECT)}
        ref={ref!}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys, ITEM_TEXT_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style');
  return useRenderElement('div', componentProps, {
    ref: [setNode, textRef],
    props: elementProps,
  });
}

const ITEM_TEXT_DIRECT_PROPS = createDirectProps(['render', 'class', 'style', 'ref', 'children'], []);

export interface SelectItemTextState {}

export interface SelectItemTextProps extends BaseUIComponentProps<'div', SelectItemTextState> {}

export namespace SelectItemText {
  export type State = SelectItemTextState;
  export type Props = SelectItemTextProps;
}
