// Port of packages/react/src/internals/composite/item/CompositeItem.tsx
// Solid: props are read lazily; `className` is `class`; the element props are the rest of the
// component props (`omit`). `tag`, `refs`, `props`, `state` and `stateAttributesMapping` are read
// once, at setup, as `useRenderElement` reads them.
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_ARRAY } from '../../../base-utils/empty';
import { useRenderElement } from '../../useRenderElement';
import { useCompositeItem } from './useCompositeItem';
import type { BaseUIComponentProps, ElementType } from '../../types';
import type { StateAttributesMapping } from '../../getStateAttributesProps';

type Ref<T> = ((instance: T) => void) | { current: T | null };

export function CompositeItem<Metadata, State extends Record<string, any>>(
  componentProps: CompositeItem.Props<Metadata, State>,
) {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'state',
    'props',
    'refs',
    'metadata',
    'stateAttributesMapping',
    'tag',
  );

  const { compositeProps, compositeRef } = useCompositeItem({
    get metadata() {
      return componentProps.metadata;
    },
  });

  return untrack(() =>
    useRenderElement(componentProps.tag ?? 'div', componentProps, {
      state: componentProps.state,
      // The composite ref attaches first so an outer item wins when nested items share a DOM node.
      ref: [compositeRef, ...(componentProps.refs ?? EMPTY_ARRAY)],
      props: [compositeProps, ...(componentProps.props ?? EMPTY_ARRAY), elementProps],
      stateAttributesMapping: componentProps.stateAttributesMapping,
    }),
  );
}

export interface CompositeItemState {}

export interface CompositeItemProps<Metadata, State extends Record<string, any>> extends Pick<
  BaseUIComponentProps<any, State>,
  'render' | 'class' | 'style'
> {
  children?: JSX.Element;
  metadata?: Metadata | undefined;
  refs?: Ref<HTMLElement | null>[] | undefined;
  props?: Array<Record<string, any> | (() => Record<string, any>)> | undefined;
  state?: State | undefined;
  stateAttributesMapping?: StateAttributesMapping<State> | undefined;
  tag?: ElementType | undefined;
}

export namespace CompositeItem {
  export type State = CompositeItemState;
  export type Props<Metadata, TState extends Record<string, any>> = CompositeItemProps<
    Metadata,
    TState
  >;
}
