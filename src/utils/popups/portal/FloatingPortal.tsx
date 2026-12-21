// Port of packages/react/src/utils/popups/portal/FloatingPortal.tsx
//
// Solid:
// - `ReactDOM.createPortal` becomes `<Portal mount>` from `@solidjs/web`. Solid's `Portal` inserts
//   its children straight into the container (no wrapper), and moves them when `mount` changes, so
//   the portal element survives a container change instead of remounting.
// - The content is portaled into the portal element (`NodePortal`) in every case. Upstream clones
//   it in as the last child when `render` returns a host element; a Solid `render` result can't be
//   inspected before it renders, and appending gives the same DOM.
// - `useFloatingPortalNode` returns accessors for `node` and `nodeId`; `subtree` is JSX.
// - The context value is static with a `portalNode` getter. `FloatingPortal` hands the provider in
//   as the children of the portal node, so `useFloatingPortalNode` still reads the parent portal.
// - Guard refs are `{ current }` objects that the guards clear when they unmount (Solid never
//   calls refs with `null`).
import { createEffect, createContext, onCleanup, omit, Show, useContext } from 'solid-js';
import type { Accessor } from 'solid-js';
import { insert, Portal } from '@solidjs/web';
// `installHostTagging` is client-only: the server build of `@solidjs/web` doesn't export it, so a
// named import would fail to link on the server. `NodePortal` only runs on the client.
import * as solidWeb from '@solidjs/web';
import type { JSX } from '@solidjs/web';
import { isNode } from '@floating-ui/utils/dom';
import { addEventListener } from '../../../base-utils/addEventListener';
import { mergeCleanups } from '../../../base-utils/mergeCleanups';
import { useId } from '../../../base-utils/useId';
import { signal } from '../../../base-utils/signal';
import { FocusGuard } from '../focus/FocusGuard';
import {
  enableFocusInside,
  disableFocusInside,
  getPreviousTabbable,
  getNextTabbable,
  isOutsideEvent,
} from '../focus/tabbable';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import { createAttribute } from '../createAttribute';
import { useRenderElement } from '../../../internals/useRenderElement';
import type { UseRenderElementComponentProps } from '../../../internals/useRenderElement';
import { ownerVisuallyHidden } from '../../../internals/constants';
import type { BaseUIComponentProps } from '../../../internals/types';
import { createFlushBeforePaint } from '../../../internals/createFlushBeforePaint';
import { contains } from '../../../base-utils/shadowDom';

type FocusManagerState = null | {
  modal: boolean;
  open: boolean;
  onOpenChange(
    open: boolean,
    data?: { reason?: string | undefined; event?: Event | undefined },
  ): void;
  domReference: Element | null;
  closeOnFocusOut: boolean;
};

type RefObject<T> = { current: T };

const PortalContext = createContext<null | {
  /**
   * Solid: a getter that reads the portal node signal.
   */
  readonly portalNode: HTMLElement | null;
  setFocusManagerState: (
    value: FocusManagerState | ((prev: FocusManagerState) => FocusManagerState),
  ) => void;
  beforeInsideRef: RefObject<HTMLSpanElement | null>;
  afterInsideRef: RefObject<HTMLSpanElement | null>;
  beforeOutsideRef: RefObject<HTMLSpanElement | null>;
  afterOutsideRef: RefObject<HTMLSpanElement | null>;
}>(null);

export const usePortalContext = () => useContext(PortalContext);

const attr = createAttribute('portal');
// A separate queue: a shared batch could run an animation completion that removes the container
// before this read commits.
const flushContainerUpdates = createFlushBeforePaint();

// Solid-only: React propagates events from a portal's content through the portal's React
// ancestors, so a press inside a nested popup's portal (a Dialog's backdrop, for example) reaches
// the capture handlers of the popup it is rendered in. Each portal node records the portal nodes
// rendered inside its content, which `useDismiss` uses to stand in for that propagation.
const nestedPortalNodes = new WeakMap<Element, Set<Element>>();

/**
 * Solid-only: the portal node an element is rendered in.
 */
export function getPortalNode(element: Element | null): Element | null {
  return element?.closest(`[${attr}]`) ?? null;
}

/**
 * Solid-only: whether `target` is inside a portal rendered, at any depth, in the content of
 * `portalNode` (in React, its events propagate to that content's ancestors).
 */
export function isTargetInNestedPortal(portalNode: Element | null, target: Element | null): boolean {
  const nested = portalNode ? nestedPortalNodes.get(portalNode) : undefined;
  if (!nested || !target) {
    return false;
  }
  for (const node of nested) {
    if (contains(node, target) || isTargetInNestedPortal(node, target)) {
      return true;
    }
  }
  return false;
}

function PortalContent(props: { node: HTMLElement | null; children: JSX.Element }) {
  // Solid: upstream skips a `node` present at mount, because a remounted React portal element
  // still holds the old, removed element. Solid's portal element is not remounted on a container
  // change (see the file header), so the content renders whenever the node is set. Keyed, so a
  // new portal element (a new `render`) remounts the content in it, as upstream's portal does.
  return (
    <Show when={props.node} keyed>
      {(node) => <NodePortal node={node}>{props.children}</NodePortal>}
    </Show>
  );
}

/**
 * Solid-only: `ReactDOM.createPortal(children, node)` for the portal element. Solid's `<Portal>`
 * makes the content's logical parent (for delegated events) the place the `<Portal>` is rendered,
 * so a `render` that drops `children` would cut the content off from the portal element, or drop
 * it. This appends the content to `node` and makes `node` its logical parent, so events from the
 * content reach the portal element and then its ancestors once, as React's portal does.
 */
function NodePortal(props: { node: HTMLElement; children: JSX.Element }) {
  const { node } = props;
  const ownerDocument = node.ownerDocument;
  const start = ownerDocument.createTextNode('');
  const end = ownerDocument.createTextNode('');
  node.appendChild(start);
  node.appendChild(end);
  solidWeb.installHostTagging();
  insert(node, () => props.children, end, undefined, { host: () => node });
  onCleanup(() => {
    let current: Node | null = start;
    while (current) {
      const next: Node | null = current.nextSibling;
      if (current.parentNode === node) {
        node.removeChild(current);
      }
      if (current === end) {
        break;
      }
      current = next;
    }
  });
  return null;
}

export interface UseFloatingPortalNodeProps {
  ref?: ((instance: HTMLDivElement) => void) | RefObject<HTMLDivElement | null> | undefined;
  container?:
    | HTMLElement
    | ShadowRoot
    | null
    | RefObject<HTMLElement | ShadowRoot | null>
    | undefined;
  componentProps: UseRenderElementComponentProps<any>;
  // Solid: `Record<string, any>`, as the component's `BaseUIEvent` handlers aren't assignable to
  // `JSX.HTMLAttributes` (upstream: `React.HTMLAttributes<HTMLDivElement>`).
  elementProps?: Record<string, any> | undefined;
  children?: JSX.Element;
}

export interface UseFloatingPortalNodeResult {
  node: Accessor<HTMLElement | null>;
  /**
   * The `id` attribute of the portal node.
   */
  nodeId: Accessor<string | undefined>;
  subtree: JSX.Element;
}

export function useFloatingPortalNode(
  props: UseFloatingPortalNodeProps,
): UseFloatingPortalNodeResult {
  const uniqueId = useId();
  const portalContext = usePortalContext();
  const parentPortalNode = () => portalContext?.portalNode;

  const [containerElement, setContainerElement] = signal<HTMLElement | ShadowRoot | null>(null);
  const [portalNode, setPortalNode] = signal<HTMLElement | null>(null);
  const setPortalNodeRef = (node: HTMLElement | null) => {
    if (node !== null) {
      // the effect below watching containerProp / parentPortalNode
      // sets setPortalNode(null) when the container becomes null.
      // So even though the ref callback now ignores null, the portal node still gets cleared.
      setPortalNode(node);
    }
  };

  const containerRef: RefObject<HTMLElement | ShadowRoot | null> = { current: null };

  createEffect(
    () => [props.container, parentPortalNode()] as const,
    ([containerProp, parentNode]) => {
      // Wait for the container to be resolved if explicitly `null`.
      if (containerProp === null) {
        if (containerRef.current) {
          containerRef.current = null;
          setPortalNode(null);
          setContainerElement(null);
        }
        return undefined;
      }

      let cancelled = false;
      function resolveContainer() {
        if (cancelled) {
          return;
        }

        const resolvedContainer =
          (containerProp && (isNode(containerProp) ? containerProp : containerProp.current)) ??
          parentNode ??
          document.body;

        if (containerRef.current !== resolvedContainer) {
          containerRef.current = resolvedContainer;
          // Solid: the portal node is kept, as `<Portal>` moves it into the new container rather
          // than remounting it (upstream clears it until the new element's ref runs).
          setContainerElement(resolvedContainer);
        }
      }

      if (containerProp && !isNode(containerProp) && !containerProp.current) {
        // Solid: refs attach while the tree is created, before effects run. A ref that is still
        // empty may belong to an element rendered later in this flush, so retry before paint
        // (upstream re-renders through a `containerCheck` state and resolves after that commit).
        flushContainerUpdates(resolveContainer);
      } else {
        resolveContainer();
      }

      return () => {
        cancelled = true;
      };
    },
  );

  // Solid-only: registers this portal node with the portal it is rendered in (see
  // `isTargetInNestedPortal`).
  createEffect(
    () => [portalNode(), parentPortalNode()] as const,
    ([node, parentNode]) => {
      if (!node || !parentNode) {
        return undefined;
      }
      let nested = nestedPortalNodes.get(parentNode);
      if (!nested) {
        nested = new Set();
        nestedPortalNodes.set(parentNode, nested);
      }
      const registered = nested;
      registered.add(node);
      return () => {
        registered.delete(node);
      };
    },
  );

  const elementProps = () => props.elementProps;

  const renderPortalElement = () =>
    useRenderElement('div', props.componentProps, {
      ref: [props.ref, setPortalNodeRef],
      props: [
        {
          get id() {
            return uniqueId();
          },
          [attr]: '',
        },
        elementProps() ?? {},
      ],
    });

  const portalSubtree = (
    <>
      <Show when={containerElement()}>
        {(container) => (
          <Portal mount={container() as HTMLElement}>{renderPortalElement()}</Portal>
        )}
      </Show>
      <PortalContent node={portalNode()}>{props.children}</PortalContent>
    </>
  );

  return {
    node: portalNode,
    // `id` and `render` props can override or remove the generated ID. Solid: the props decide the
    // ID (a `render` function that drops it can't be detected), as the element can't be inspected
    // before it renders.
    nodeId: () => elementProps()?.id ?? uniqueId(),
    subtree: portalSubtree,
  };
}

/**
 * Portals the floating element into a given container element — by default,
 * outside of the app root and into the body.
 * This is necessary to ensure the floating element can appear outside any
 * potential parent containers that cause clipping (such as `overflow: hidden`),
 * while retaining its location in the React tree.
 * @see https://floating-ui.com/docs/FloatingPortal
 * @internal
 */
export function FloatingPortal(componentProps: FloatingPortal.Props<any>) {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'children',
    'container',
    'portalOwnerRole',
  );

  const beforeOutsideRef: RefObject<HTMLSpanElement | null> = { current: null };
  const afterOutsideRef: RefObject<HTMLSpanElement | null> = { current: null };
  const beforeInsideRef: RefObject<HTMLSpanElement | null> = { current: null };
  const afterInsideRef: RefObject<HTMLSpanElement | null> = { current: null };

  const [focusManagerState, setFocusManagerState] = signal<FocusManagerState>(null);
  const focusInsideDisabledRef = { current: false };

  // Solid: assigned below; the context getter reads it lazily.
  let portalNodeAccessor: Accessor<HTMLElement | null> = () => null;

  const portalContextValue = {
    beforeOutsideRef,
    afterOutsideRef,
    beforeInsideRef,
    afterInsideRef,
    get portalNode() {
      return portalNodeAccessor();
    },
    setFocusManagerState,
  };

  const {
    node: portalNode,
    nodeId: portalNodeId,
    subtree: portalSubtree,
  } = useFloatingPortalNode({
    get container() {
      return componentProps.container;
    },
    componentProps,
    elementProps,
    // Solid: the provider wraps the content inside the portal node (see the file header).
    get children() {
      return <PortalContext value={portalContextValue}>{componentProps.children}</PortalContext>;
    },
  });
  portalNodeAccessor = portalNode;

  const modal = () => focusManagerState()?.modal;
  const open = () => focusManagerState()?.open;

  const shouldRenderGuards = () => {
    const state = focusManagerState();
    return !!state && !state.modal && state.open && !!portalNode();
  };

  // https://codesandbox.io/s/tabbable-portal-f4tng?file=/src/TabbablePortal.tsx
  createEffect(
    () => [portalNode(), modal()] as const,
    ([node, isModal]) => {
      if (!node || isModal) {
        return undefined;
      }

      // Make sure elements inside the portal element are tabbable only when the
      // portal has already been focused, either by tabbing into a focus trap
      // element outside or using the mouse.
      function onFocus(event: FocusEvent) {
        if (!node || !isOutsideEvent(event)) {
          return;
        }

        if (event.type === 'focusin') {
          // Focus can also arrive without a related target, such as when a popup in a sibling
          // portal returns focus after its focused element was removed.
          if (focusInsideDisabledRef.current) {
            enableFocusInside(node);
            focusInsideDisabledRef.current = false;
          }
        } else if (event.relatedTarget) {
          disableFocusInside(node);
          focusInsideDisabledRef.current = true;
        }
      }

      // Listen to the event on the capture phase so they run before the focus
      // trap elements onFocus prop is called.
      return mergeCleanups(
        addEventListener(node, 'focusin', onFocus, true),
        addEventListener(node, 'focusout', onFocus, true),
      );
    },
  );

  createEffect(
    () => [open(), portalNode()] as const,
    ([isOpen, node]) => {
      if (!node || isOpen !== true || !focusInsideDisabledRef.current) {
        return;
      }

      // Restore tabbability before the focus manager's queued focus-on-open step runs.
      enableFocusInside(node);
      focusInsideDisabledRef.current = false;
    },
  );

  return (
    <>
      {portalSubtree}
      <Show when={shouldRenderGuards()}>
        {(() => {
          // Solid-only: clear the guard refs when the guards unmount.
          onCleanup(() => {
            beforeOutsideRef.current = null;
            afterOutsideRef.current = null;
          });
          return (
            <>
              <FocusGuard
                data-type="outside"
                ref={(el: HTMLSpanElement) => {
                  beforeOutsideRef.current = el;
                }}
                onFocus={(event) => {
                  if (isOutsideEvent(event, portalNode() ?? undefined)) {
                    beforeInsideRef.current?.focus();
                  } else {
                    const domReference = focusManagerState()?.domReference ?? null;
                    const prevTabbable = getPreviousTabbable(domReference);
                    prevTabbable?.focus();
                  }
                }}
              />
              <span
                role={componentProps.portalOwnerRole}
                aria-owns={portalNodeId()}
                style={ownerVisuallyHidden}
              />
              <FocusGuard
                data-type="outside"
                ref={(el: HTMLSpanElement) => {
                  afterOutsideRef.current = el;
                }}
                onFocus={(event) => {
                  if (isOutsideEvent(event, portalNode() ?? undefined)) {
                    afterInsideRef.current?.focus();
                  } else {
                    const state = focusManagerState();
                    const domReference = state?.domReference ?? null;
                    const nextTabbable = getNextTabbable(domReference);
                    nextTabbable?.focus();

                    if (state?.closeOnFocusOut) {
                      state.onOpenChange(false, createChangeEventDetails(REASONS.focusOut, event));
                    }
                  }
                }}
              />
            </>
          );
        })()}
      </Show>
    </>
  );
}

export interface FloatingPortalState {}

export namespace FloatingPortal {
  export type State = FloatingPortalState;
  export interface Props<TState> extends BaseUIComponentProps<'div', TState> {
    /**
     * A parent element to render the portal element into.
     */
    container?: UseFloatingPortalNodeProps['container'] | undefined;
    /**
     * @ignore
     * The role for the hidden `aria-owns` owner element.
     */
    portalOwnerRole?: JSX.AriaAttributes['role'] | undefined;
  }
}
