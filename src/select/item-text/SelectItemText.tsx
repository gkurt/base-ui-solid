// Port of packages/react/src/select/item-text/SelectItemText.tsx
// Solid: a plain function component (no `React.memo`); the component's `ref` stays in the element
// props. Upstream's callback ref is re-created when the item's index changes; here an effect on the
// index records the first item's text element. Solid never calls refs with `null`, so the item's
// `textRef` is cleared in `onCleanup`.
import { createEffect, omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useSelectItemContext } from '../item/SelectItemContext';
import { useRenderElement } from '../../internals/useRenderElement';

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

  const elementProps = omit(componentProps, 'render', 'class', 'style');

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

  return useRenderElement('div', componentProps, {
    ref: [
      (element: HTMLElement) => {
        node = element;
      },
      textRef,
    ],
    props: elementProps,
  });
}

export interface SelectItemTextState {}

export interface SelectItemTextProps extends BaseUIComponentProps<'div', SelectItemTextState> {}

export namespace SelectItemText {
  export type State = SelectItemTextState;
  export type Props = SelectItemTextProps;
}
