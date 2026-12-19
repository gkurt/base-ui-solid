// Port of packages/react/src/use-render/useRender.ts
import { createMemo, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { ComponentRenderFn, ElementType, HTMLProps } from '../internals/types';
import { useRenderElement } from '../internals/useRenderElement';
import type { StateAttributesMapping } from '../internals/getStateAttributesProps';

/**
 * Renders a Base UI element.
 *
 * @public
 */
export function useRender<
  State extends Record<string, unknown>,
  RenderedElementType extends Element,
  Enabled extends boolean | undefined = undefined,
>(
  params: useRender.Parameters<State, RenderedElementType, Enabled>,
): useRender.ReturnValue<Enabled> {
  // Solid: upstream re-renders with the current `defaultTagName`; here a change (through a getter)
  // rebuilds the element under a new owner, as React remounts an element whose type changes.
  const defaultTagName = createMemo(() => params.defaultTagName ?? 'div');
  return createMemo(() => {
    const tagName = defaultTagName();
    return untrack(() => useRenderElement(tagName, params, params));
  }) as unknown as useRender.ReturnValue<Enabled>;
}

export type UseRenderRenderProp<State = Record<string, unknown>> =
  | ElementType
  | ComponentRenderFn<JSX.HTMLAttributes<any>, State>;

export type UseRenderElementProps<Tag extends ElementType> = JSX.IntrinsicElements[Tag];

export type UseRenderComponentProps<
  Tag extends ElementType,
  State = {},
  RenderFunctionProps = HTMLProps,
> = JSX.IntrinsicElements[Tag] & {
  /**
   * Allows you to replace the component's HTML element
   * with a different tag, or compose it with another component.
   *
   * Solid: accepts a tag name or a function that returns the element to render.
   */
  render?: ElementType | ComponentRenderFn<RenderFunctionProps, State> | undefined;
};

export interface UseRenderParameters<
  State,
  RenderedElementType extends Element,
  Enabled extends boolean | undefined,
> {
  /**
   * A tag name or a function that returns an element to override the default element.
   */
  render?: UseRenderRenderProp<State> | undefined;
  /**
   * The ref to apply to the rendered element.
   */
  ref?:
    | ((el: RenderedElementType) => void)
    | { current: RenderedElementType | null }
    | Array<((el: RenderedElementType) => void) | { current: RenderedElementType | null }>
    | undefined;
  /**
   * The state of the component, passed as the second argument to the `render` callback.
   * State properties are automatically converted to data-* attributes.
   */
  state?: State | undefined;
  /**
   * Custom mapping for converting state properties to data-* attributes.
   * @example
   * { isActive: (value) => (value ? { 'data-is-active': '' } : null) }
   */
  stateAttributesMapping?: StateAttributesMapping<State> | undefined;
  /**
   * Props to be spread on the rendered element.
   * They are merged with the internal props of the component, so that event handlers
   * are merged, `class` values and `style` properties are joined, while other external props overwrite the
   * internal ones.
   */
  props?: Record<string, unknown> | undefined;
  /**
   * If `false`, the hook will skip most of its internal logic and return `null`.
   * This is useful for rendering a component conditionally.
   * @default true
   */
  enabled?: Enabled | undefined;
  /**
   * The default tag name to use for the rendered element when `render` is not provided.
   * @default 'div'
   */
  defaultTagName?: ElementType | undefined;
}

export type UseRenderReturnValue<Enabled extends boolean | undefined> = Enabled extends false
  ? null
  : JSX.Element;

export interface UseRenderState {}

export namespace useRender {
  export type State = UseRenderState;
  export type RenderProp<TState = Record<string, unknown>> = UseRenderRenderProp<TState>;

  export type ElementProps<Tag extends ElementType> = UseRenderElementProps<Tag>;

  export type ComponentProps<
    Tag extends ElementType,
    TState = {},
    RenderFunctionProps = HTMLProps,
  > = UseRenderComponentProps<Tag, TState, RenderFunctionProps>;

  export type Parameters<
    TState,
    RenderedElementType extends Element,
    Enabled extends boolean | undefined,
  > = UseRenderParameters<TState, RenderedElementType, Enabled>;

  export type ReturnValue<Enabled extends boolean | undefined> = UseRenderReturnValue<Enabled>;
}
