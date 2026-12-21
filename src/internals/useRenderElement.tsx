// Port of packages/react/src/internals/useRenderElement.tsx
//
// Solid: called once at component setup; everything stays live through getters.
// - `componentProps` is the component's props object (`render`, `class`, `style` are read from it).
// - `state` is an object with getters. The state attributes are recomputed when it changes.
// - `render` is a tag name or `(props, state) => JSX`. React elements (cloned upstream) have no Solid
//   counterpart. Upstream re-renders with the current `render`; here a change of `render` rebuilds
//   the element under a new owner (React remounts it too when the element type changes).
// - `enabled` and `ref` are read once, unless `params` defines them as getters: then a change of
//   `enabled` mounts or unmounts the element and a change of `ref` re-attaches the element to the
//   new refs (calling the replaced ones with `null`), as upstream does across rerenders. Most
//   conditional parts are wrapped in `<Show>` by their caller instead.
import {
  createEffect,
  createMemo,
  createRenderEffect,
  isStatic,
  onCleanup,
  runWithOwner,
  untrack,
} from 'solid-js';
import { createLiveProps, shallowEqualRecords } from '../base-utils/createLiveProps';
import { dynamic, spread, type JSX } from '@solidjs/web';
import { detachObjectRefs, useMergedRefs, useMergedRefsN } from '../base-utils/useMergedRefs';
import { warn } from '../base-utils/warn';
import { canRenderDirectly } from '../utils/ssr';
import { EMPTY_OBJECT } from '../base-utils/empty';
import type { ClassValue, ComponentRenderFn, ElementType, HTMLProps, StyleValue } from './types';
import type { StateAttributesMapping } from './getStateAttributesProps';
import { getStateAttributesProps } from './getStateAttributesProps';
import { resolveClassName } from '../utils/resolveClassName';
import { resolveStyle } from '../utils/resolveStyle';
import { mergePropsN } from '../merge-props';

type IntrinsicTagName = ElementType;
type Ref<T> = ((instance: T) => void) | { current: T | null } | null | undefined;

/**
 * Renders a Base UI element.
 *
 * @param element The default HTML element to render. Can be overridden by the `render` prop.
 * @param componentProps An object containing the `render`, `class` and `style` props to be used for element customization. Other props are ignored.
 * @param params Additional parameters for rendering the element.
 */
export function useRenderElement<
  State extends Record<string, any>,
  RenderedElementType extends Element,
  TagName extends IntrinsicTagName | undefined,
  Enabled extends boolean | undefined = undefined,
>(
  element: TagName,
  componentProps: UseRenderElementComponentProps<State>,
  params: UseRenderElementParameters<State, RenderedElementType, TagName, Enabled> = {},
): Enabled extends false ? null : JSX.Element {
  const { props } = params;
  const state = params.state ?? (EMPTY_OBJECT as State);
  const liveEnabled = hasGetter(params, 'enabled');
  const liveRef = hasGetter(params, 'ref');

  if (!liveEnabled && params.enabled === false) {
    return null as Enabled extends false ? null : JSX.Element;
  }

  // Solid-only: with no `render` prop (and a fixed `enabled` and `ref`), the default element is
  // created directly: its state attributes are written by one effect and only the remaining
  // props go through `spread`. Merging the state attributes in as a props layer made `spread`
  // walk them, with every other layer, key by key through the merged proxies.
  // Not on the server or while hydrating (`utils/ssr.ts`).
  if (
    !liveEnabled &&
    !liveRef &&
    element !== undefined &&
    canRenderDirectly() &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    return renderDefaultElement(element, componentProps, params, state) as Enabled extends false
      ? null
      : JSX.Element;
  }

  // Solid: memos, so that an equal value read through a getter doesn't rebuild the element.
  const renderProp = createMemo(() => componentProps.render);
  const enabled = liveEnabled ? createMemo(() => params.enabled !== false) : () => true;
  const ref = liveRef
    ? createMemo(() => params.ref)
    : ((value) => () => value)(params.ref);

  // Solid: the state attributes' key set changes with the state, so they are a live props object.
  // An equal set of attributes (e.g. a list item whose `highlighted` didn't change) keeps the
  // element's props as they are.
  const stateProps = createLiveProps(
    () => getStateAttributesProps(state, params.stateAttributesMapping),
    { equals: shallowEqualRecords },
  );
  const mergedProps = props
    ? mergePropsN<Record<string, any>>([stateProps, ...resolveRenderFunctionProps(props)])
    : stateProps;

  let attachedElement: RenderedElementType | null = null;
  let attachedRef: ((instance: RenderedElementType | null) => void) | null = null;
  // Solid: React calls the ref with `null` when the element unmounts; Solid never calls it again,
  // so the object refs attached through `trackedRef` are cleared when this owner is disposed
  // (see `useMergedRefs`).
  onCleanup(() => {
    if (attachedElement !== null) {
      const currentRef = untrack(ref);
      detachObjectRefs<RenderedElementType>(
        [mergedPropsRef(), ...(Array.isArray(currentRef) ? currentRef : [currentRef])],
        attachedElement,
      );
    }
  });

  const result = createMemo(() => {
    const currentRender = renderProp();
    if (!enabled()) {
      detach();
      return null;
    }
    const outProps = untrack(() => {
      detach();
      return build();
    });
    // Solid: a `render` function is called tracked, so what it reads rebuilds the element, as
    // upstream calls it again on each render. Tag names and the default element are untracked.
    return typeof currentRender === 'function'
      ? evaluateRenderProp(element, currentRender, outProps, state)
      : untrack(() => evaluateRenderProp(element, currentRender, outProps, state));
  });

  if (liveRef) {
    // Solid: the element stays mounted when only the refs change, so the merged ref is swapped.
    let currentRefs = untrack(ref);
    createEffect(ref, (nextRefs) => {
      if (nextRefs === currentRefs) {
        return;
      }
      currentRefs = nextRefs;
      const element = attachedElement;
      if (element === null) {
        return;
      }
      attachedRef?.(null);
      attachedRef = getOutRef(nextRefs) as typeof attachedRef;
      attachedElement = element;
      attachedRef?.(element);
    });
  }

  return result as unknown as Enabled extends false ? null : JSX.Element;

  function detach() {
    if (attachedElement !== null) {
      attachedRef?.(null);
    }
    attachedElement = null;
    attachedRef = null;
  }

  function getOutRef(currentRef: typeof params.ref) {
    return untrack(() => {
      const ownRef = mergedPropsRef();
      return Array.isArray(currentRef)
        ? useMergedRefsN<RenderedElementType>([ownRef, ...currentRef])
        : useMergedRefs<RenderedElementType>(ownRef, currentRef as Ref<RenderedElementType>);
    });
  }

  function mergedPropsRef() {
    return mergedProps.ref as Ref<RenderedElementType>;
  }

  function build() {
    const outRef = getOutRef(ref());
    const trackedRef =
      liveEnabled || liveRef
        ? (instance: RenderedElementType) => {
            attachedElement = instance;
            // Solid: `onCleanup` is forbidden in a ref callback, so the merged ref is made
            // without an owner; the cleanup registered above clears its object refs.
            attachedRef = runWithOwner(null, () => getOutRef(ref())) as typeof attachedRef;
            attachedRef?.(instance);
          }
        : outRef;

    const outProps = mergePropsN<Record<string, any>>([
      mergedProps,
      {
        get ref() {
          return trackedRef ?? undefined;
        },
        get class() {
          return resolveClassName<State, ClassValue>(componentProps.class, state);
        },
        get style() {
          return resolveStyle(componentProps.style as any, state);
        },
      },
    ]);

    return outProps;
  }
}

function renderDefaultElement<State extends Record<string, any>, RenderedElementType extends Element>(
  tag: IntrinsicTagName,
  componentProps: UseRenderElementComponentProps<State>,
  params: UseRenderElementParameters<State, RenderedElementType, any, any>,
  state: State,
): JSX.Element {
  const element = document.createElement(tag) as unknown as RenderedElementType;
  // Upstream defaults `type="button"` and `alt=""` for its own default elements; props override.
  if (tag === 'button') {
    element.setAttribute('type', 'button');
  } else if (tag === 'img') {
    element.setAttribute('alt', '');
  }

  if (state !== EMPTY_OBJECT) {
    let applied: Record<string, string> = EMPTY_OBJECT;
    createRenderEffect(
      () => getStateAttributesProps(state, params.stateAttributesMapping),
      (next) => {
        for (const key in applied) {
          if (!(key in next)) {
            element.removeAttribute(key);
          }
        }
        for (const key in next) {
          if (applied[key] !== next[key]) {
            element.setAttribute(key, next[key]);
          }
        }
        applied = next;
      },
    );
  }

  const props: Record<string, any> = params.props
    ? mergePropsN<Record<string, any>>(resolveRenderFunctionProps(params.props))
    : EMPTY_OBJECT;
  const ref = params.ref;
  const outRef = untrack(() =>
    Array.isArray(ref)
      ? useMergedRefsN<RenderedElementType>([props.ref, ...ref])
      : useMergedRefs<RenderedElementType>(props.ref, ref as Ref<RenderedElementType>),
  );
  onCleanup(() => {
    detachObjectRefs<RenderedElementType>(
      [props.ref, ...(Array.isArray(ref) ? ref : [ref])],
      element,
    );
  });
  const ownProps = {
    ref: outRef ?? undefined,
    get class() {
      return resolveClassName<State, ClassValue>(componentProps.class, state);
    },
    get style() {
      return resolveStyle(componentProps.style as any, state);
    },
  };
  // A `class` or `style` among the props is merged (concatenated) with the component's own, as
  // `mergeProps` does; otherwise `spread` takes both sources as they are.
  const sources = untrack(() => 'class' in props || 'style' in props)
    ? [mergePropsN<Record<string, any>>([props, ownProps])]
    : [props, ownProps];
  spread(element, sources, false);
  return element as unknown as JSX.Element;
}

function hasGetter(object: object, key: string) {
  return Object.getOwnPropertyDescriptor(object, key)?.get !== undefined;
}

function resolveRenderFunctionProps(
  props: NonNullable<UseRenderElementParameters<any, any, any, any>['props']>,
): Array<Record<string, any> | ((props: any) => any) | undefined> {
  return Array.isArray(props) ? props : [props];
}

const COMPONENT_IDENTIFIER_PATTERN = /^[A-Z][A-Za-z0-9$]*$/;
const LOWERCASE_CHARACTER_PATTERN = /[a-z]/;

function evaluateRenderProp<S>(
  element: IntrinsicTagName | undefined,
  render: UseRenderElementComponentProps<S>['render'],
  props: Record<string, any>,
  state: S,
): JSX.Element {
  if (render) {
    if (typeof render === 'function') {
      if (process.env.NODE_ENV !== 'production') {
        warnIfRenderPropLooksLikeComponent(render);
      }
      return render(props as HTMLProps, state);
    }

    // Solid: a tag name replaces the default element (React elements are cloned upstream).
    return renderTag(render, props, false);
  }
  // `element` is always provided when there is no `render` prop.
  return renderTag(element as IntrinsicTagName, props, true);
}

function warnIfRenderPropLooksLikeComponent(renderFn: { name: string }) {
  const functionName = renderFn.name;
  if (functionName.length === 0) {
    return;
  }

  if (!COMPONENT_IDENTIFIER_PATTERN.test(functionName)) {
    return;
  }

  if (!LOWERCASE_CHARACTER_PATTERN.test(functionName)) {
    return;
  }

  warn(
    `The \`render\` prop received a function named \`${functionName}\` that starts with an uppercase letter.`,
    'This usually means a component was passed directly as `render={Component}`.',
    'Base UI calls `render` as a plain function with the props and state.',
    'If this is an intentional render callback, rename it to start with a lowercase letter.',
    'Use `render={(props) => <Component {...props} />}` instead.',
    'https://base-ui.com/r/invalid-render-prop',
  );
}

function renderTag(Tag: IntrinsicTagName, props: Record<string, any>, isDefault: boolean) {
  const Element = dynamic(() => Tag);
  // Upstream defaults `type="button"` and `alt=""` for its own default elements.
  if (isDefault && Tag === 'button') {
    return <Element type="button" {...props} />;
  }
  if (isDefault && Tag === 'img') {
    return <Element alt="" {...props} />;
  }
  return <Element {...props} />;
}

type RenderFunctionProps<TagName> = TagName extends IntrinsicTagName
  ? JSX.IntrinsicElements[TagName]
  : JSX.HTMLAttributes<any>;

export type UseRenderElementParameters<
  State,
  RenderedElementType extends Element,
  TagName,
  Enabled extends boolean | undefined,
> = {
  /**
   * If `false`, the hook will skip most of its internal logic and return `null`.
   * This is useful for rendering a component conditionally.
   * @default true
   */
  enabled?: Enabled | undefined;
  /**
   * The ref to apply to the rendered element.
   */
  ref?: Ref<RenderedElementType> | Ref<RenderedElementType>[] | undefined;
  /**
   * The state of the component.
   */
  state?: State | undefined;
  /**
   * Intrinsic props to be spread on the rendered element.
   */
  props?:
    | RenderFunctionProps<TagName>
    | Record<string, any>
    | Array<Record<string, any> | undefined | ((props: any) => any)>
    | undefined;
  /**
   * A mapping of state to `data-*` attributes.
   */
  stateAttributesMapping?: StateAttributesMapping<State> | undefined;
};

export interface UseRenderElementComponentProps<State> {
  /**
   * The class to apply to the rendered element.
   * Can be a value or a function that accepts the state and returns one.
   */
  class?: ClassValue | ((state: State) => ClassValue | undefined) | undefined;
  /**
   * The render prop: a tag name, or a function that returns the element to render.
   */
  render?: undefined | IntrinsicTagName | ComponentRenderFn<HTMLProps, State>;
  /**
   * The style to apply to the rendered element.
   * Can be a style object or a function that accepts the state and returns a style object.
   */
  style?: StyleValue | ((state: State) => StyleValue | undefined) | undefined;
}

export interface UseRenderElementState {}
