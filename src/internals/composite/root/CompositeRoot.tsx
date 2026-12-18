// Port of packages/react/src/internals/composite/root/CompositeRoot.tsx
// Solid:
// - Props are read lazily (getters into `useCompositeRoot`); `className` is `class`; the element
//   props are the rest of the component props (`omit`).
// - The element is rendered inside `CompositeList`'s provider: Solid resolves context from the
//   owner that renders the children, so `useRenderElement` runs as the list's child instead of in
//   the component body.
// - The context value is an object with getters, so it never needs re-creating.
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_ARRAY } from '../../../base-utils/empty';
import { CompositeList } from '../list/CompositeList';
import type { CompositeMetadata } from '../list/CompositeList';
import { useCompositeRoot } from './useCompositeRoot';
import { CompositeRootContext } from './CompositeRootContext';
import { useRenderElement } from '../../useRenderElement';
import type { BaseUIComponentProps, BaseUIEvent, ElementType } from '../../types';
import type { ModifierKey } from '../composite';
import type { CompositeGridNavigator } from './gridNavigation';
import { useDirection } from '../../direction-context/DirectionContext';
import type { StateAttributesMapping } from '../../getStateAttributesProps';

type Ref<T> = ((instance: T) => void) | { current: T | null };

export function CompositeRoot<Metadata extends {}, State extends Record<string, any>>(
  componentProps: CompositeRoot.Props<Metadata, State>,
) {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'refs',
    'props',
    'state',
    'stateAttributesMapping',
    'highlightedIndex',
    'onHighlightedIndexChange',
    'orientation',
    'grid',
    'loopFocus',
    'onLoop',
    'enableHomeAndEndKeys',
    'onMapChange',
    'stopEventPropagation',
    'rootRef',
    'disabledIndices',
    'modifierKeys',
    'highlightItemOnHover',
    'tag',
  );

  const direction = useDirection();

  const {
    props: defaultProps,
    highlightedIndex,
    onHighlightedIndexChange,
    elementsRef,
    onMapChange: onMapChangeUnwrapped,
    relayKeyboardEvent,
    syncTabStop,
  } = useCompositeRoot({
    get grid() {
      return componentProps.grid;
    },
    get loopFocus() {
      return componentProps.loopFocus;
    },
    get onLoop() {
      return componentProps.onLoop;
    },
    get orientation() {
      return componentProps.orientation;
    },
    get highlightedIndex() {
      return componentProps.highlightedIndex;
    },
    get onHighlightedIndexChange() {
      return componentProps.onHighlightedIndexChange;
    },
    get rootRef() {
      return componentProps.rootRef;
    },
    get stopEventPropagation() {
      return componentProps.stopEventPropagation ?? true;
    },
    get enableHomeAndEndKeys() {
      return componentProps.enableHomeAndEndKeys;
    },
    get direction() {
      return direction();
    },
    get disabledIndices() {
      return componentProps.disabledIndices;
    },
    get modifierKeys() {
      return componentProps.modifierKeys;
    },
  });

  // Solid: called from the list's children, see the header.
  const renderElement = () =>
    untrack(() =>
      useRenderElement(componentProps.tag ?? 'div', componentProps, {
        state: componentProps.state,
        ref: componentProps.refs ?? EMPTY_ARRAY,
        props: [defaultProps, ...(componentProps.props ?? EMPTY_ARRAY), elementProps],
        stateAttributesMapping: componentProps.stateAttributesMapping,
      }),
    );

  const contextValue: CompositeRootContext = {
    get highlightedIndex() {
      return highlightedIndex();
    },
    onHighlightedIndexChange,
    get highlightItemOnHover() {
      return componentProps.highlightItemOnHover ?? false;
    },
    relayKeyboardEvent,
    syncTabStop,
  };

  return (
    <CompositeRootContext value={contextValue}>
      <CompositeList<Metadata>
        elementsRef={elementsRef}
        onMapChange={(newMap) => {
          componentProps.onMapChange?.(newMap as Map<Node, CompositeMetadata<Metadata>>);
          onMapChangeUnwrapped(newMap);
        }}
      >
        {renderElement()}
      </CompositeList>
    </CompositeRootContext>
  );
}

export interface CompositeRootState {}

export interface CompositeRootProps<Metadata, State extends Record<string, any>> extends Pick<
  BaseUIComponentProps<'div', State>,
  'render' | 'class' | 'children' | 'style'
> {
  props?: Array<Record<string, any> | (() => Record<string, any>)> | undefined;
  state?: State | undefined;
  stateAttributesMapping?: StateAttributesMapping<State> | undefined;
  refs?: Ref<HTMLElement | null>[] | undefined;
  tag?: ElementType | undefined;
  orientation?: 'horizontal' | 'vertical' | 'both' | undefined;
  grid?: CompositeGridNavigator | undefined;
  loopFocus?: boolean | undefined;
  onLoop?:
    | ((
        event: KeyboardEvent,
        prevIndex: number,
        nextIndex: number,
        elementsRef: { current: Array<HTMLElement | null> },
      ) => number)
    | undefined;
  highlightedIndex?: number | undefined;
  onHighlightedIndexChange?: ((index: number) => void) | undefined;
  enableHomeAndEndKeys?: boolean | undefined;
  onMapChange?: ((newMap: Map<Node, CompositeMetadata<Metadata>>) => void) | undefined;
  onKeyDown?: ((event: BaseUIEvent<KeyboardEvent>) => void) | undefined;
  stopEventPropagation?: boolean | undefined;
  rootRef?: { current: HTMLElement | null } | undefined;
  disabledIndices?: number[] | undefined;
  modifierKeys?: ModifierKey[] | undefined;
  highlightItemOnHover?: boolean | undefined;
  children?: JSX.Element;
}

export namespace CompositeRoot {
  export type State = CompositeRootState;
  export type Props<Metadata, TState extends Record<string, any>> = CompositeRootProps<
    Metadata,
    TState
  >;
}
