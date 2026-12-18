import { omit, untrack } from 'solid-js';
import { dynamic, type JSX } from '@solidjs/web';
import { mergeProps, type PropsSource } from './mergeProps';
import { getStateAttributes, type StateAttributesMapping } from './stateAttributes';
import type { RenderProp } from './types';

export interface RenderElementOptions<State extends Record<string, any>> {
  /** Default tag when no `render` prop is given. */
  tag: keyof JSX.IntrinsicElements;
  /** The component's public props (render/class/style are read from here; the rest are forwarded). */
  props: Record<string, any>;
  /** Reactive state object (getters); turned into data attributes and passed to class/style/render functions. */
  state?: State;
  stateAttributesMapping?: StateAttributesMapping<State>;
  /** Internal props; user props override them, user handlers run before them. */
  internal?: PropsSource | PropsSource[];
  /** Internal ref callback(s). */
  ref?: (el: any) => void;
  /** Keys of `props` that are component options and must not reach the DOM. */
  omit?: readonly string[];
}

const EMPTY = {} as any;

/**
 * Solid counterpart of Base UI's `useRenderElement`. Call it once in a component body; it
 * returns the rendered element. Everything is wired through getters so it stays reactive.
 */
export function renderElement<State extends Record<string, any>>(options: RenderElementOptions<State>): JSX.Element {
  const state = (options.state ?? EMPTY) as State;
  const props = options.props;
  const forwarded = omit(props, 'render', 'class', 'style', ...((options.omit ?? []) as string[]));
  const internals = Array.isArray(options.internal) ? options.internal : [options.internal];
  // The render prop picks the element/component once, like Base UI's render prop.
  const render = untrack(() => props.render) as RenderProp<State> | undefined;

  const final = mergeProps(
    () => getStateAttributes(state, options.stateAttributesMapping),
    options.tag === 'button' && render === undefined ? { type: 'button' } : undefined,
    ...internals,
    forwarded,
    {
      get class() {
        const c = props.class;
        return typeof c === 'function' ? c(state) : c;
      },
      get style() {
        const s = props.style;
        return typeof s === 'function' ? s(state) : s;
      },
    },
    options.ref ? { ref: options.ref } : undefined,
  );

  if (typeof render === 'function') return render(final, state);
  const Element = dynamic(() => (render as string | undefined) ?? options.tag);
  return <Element {...final} />;
}

/** Public hook mirroring Base UI's `useRender` for building your own components. */
export function useRender<State extends Record<string, any>>(options: {
  render?: RenderProp<State>;
  defaultTagName?: keyof JSX.IntrinsicElements;
  props?: Record<string, any>;
  state?: State;
  ref?: (el: any) => void;
}): JSX.Element {
  return renderElement({
    tag: options.defaultTagName ?? 'div',
    props: { ...options.props, render: options.render },
    state: options.state,
    ref: options.ref,
  });
}
