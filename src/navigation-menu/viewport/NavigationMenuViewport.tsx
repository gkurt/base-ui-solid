// Port of packages/react/src/navigation-menu/viewport/NavigationMenuViewport.tsx
//
// Solid: runs once.
// - `Guards` resolves its children once and inserts the focus guards around them from `<Show>`,
//   so the children aren't re-created when the guards appear (React keeps them when the
//   returned tree changes shape only by remounting them). An empty text node after the children
//   keeps them in place while the guard before them mounts (see `PopoverTrigger`).
// - The guards' `{ current }` refs, the viewport element and the viewport target are cleared when
//   they unmount (Solid never calls refs with `null`).
// - The container `onBlur` (React's bubbling event) becomes `onFocusOut`.
// - The component's `ref` stays in its element props.
import { children as resolveChildren, createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useId } from '../../base-utils/useId';
import { inertValue } from '../../base-utils/inertValue';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { contains } from '../../base-utils/shadowDom';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { createAnchorNode } from '../../utils/ssr';
import { useNavigationMenuRootContext } from '../root/NavigationMenuRootContext';
import { FocusGuard } from '../../utils/popups/focus/FocusGuard';
import {
  getNextTabbable,
  getPreviousTabbable,
  isOutsideEvent,
} from '../../utils/popups/focus/tabbable';
import { getEmptyRootStore } from '../../utils/popups/floating-root/getEmptyRootStore';
import { useNavigationMenuPositionerContext } from '../positioner/NavigationMenuPositionerContext';

const EMPTY_ROOT_STORE = getEmptyRootStore();

function Guards(props: { children: JSX.Element }) {
  const rootContext = useNavigationMenuRootContext();
  const hasPositioner = Boolean(useNavigationMenuPositionerContext(true));

  const referenceElement = () =>
    untrack(() => rootContext.positionerElement || rootContext.viewportElement);

  const enabled = () => Boolean(rootContext.floatingRootStore) || hasPositioner;

  // Solid: see the file header.
  const resolved = resolveChildren(() => props.children);
  const childrenAnchor = createAnchorNode();

  return (
    <>
      <Show when={enabled()}>
        <GuardWithRef
          guardRef={rootContext.beforeInsideRef}
          onFocus={(event) => {
            const reference = referenceElement();
            if (reference && isOutsideEvent(event, reference)) {
              getNextTabbable(reference)?.focus();
            } else {
              rootContext.beforeOutsideRef.current?.focus();
            }
          }}
        />
      </Show>
      {resolved()}
      {childrenAnchor}
      <Show when={enabled()}>
        <GuardWithRef
          guardRef={rootContext.afterInsideRef}
          onFocus={(event) => {
            const reference = referenceElement();
            if (reference && isOutsideEvent(event, reference)) {
              getPreviousTabbable(reference)?.focus();
            } else {
              rootContext.afterOutsideRef.current?.focus();
            }
          }}
        />
      </Show>
    </>
  );
}

/**
 * Solid-only: a `FocusGuard` whose element is kept in a `{ current }` ref and cleared when it
 * unmounts (Solid never calls refs with `null`). Its handler listens to `focusin`, as React's
 * `onFocus` does: the Positioner's capture `focusin` listener must re-enable the tabbables inside
 * the popup before the guard moves focus among them (native `focus` fires before `focusin`).
 */
function GuardWithRef(props: {
  guardRef: { current: HTMLSpanElement | null };
  onFocus: (event: FocusEvent) => void;
}) {
  let element: HTMLSpanElement | null = null;
  onCleanup(() => {
    if (props.guardRef.current === element) {
      props.guardRef.current = null;
    }
  });
  return (
    <FocusGuard
      ref={(node: HTMLSpanElement) => {
        element = node;
        props.guardRef.current = node;
      }}
      onFocusIn={(event: FocusEvent) => props.onFocus(event)}
    />
  );
}

/**
 * The clipping viewport of the navigation menu's current content.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuViewport(componentProps: NavigationMenuViewport.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'children', 'id');

  const id = useId(() => componentProps.id as string | undefined);

  const rootContext = useNavigationMenuRootContext();

  const hasPositioner = Boolean(useNavigationMenuPositionerContext(true));
  const domReference = () =>
    (rootContext.floatingRootStore || EMPTY_ROOT_STORE).select('anchorElement');

  createEffect(domReference, (reference) => {
    if (reference) {
      rootContext.prevTriggerElementRef.current = reference;
    }
  });

  // Solid: see the file header.
  onCleanup(() => {
    rootContext.setViewportElement(null);
  });

  const guardedChildren = hasPositioner ? null : (
    <Guards>
      <ViewportTarget>{componentProps.children}</ViewportTarget>
    </Guards>
  );

  const element = useRenderElement('div', componentProps, {
    ref: (node: HTMLElement) => {
      rootContext.setViewportElement(node);
    },
    props: [
      {
        get id() {
          return id();
        },
        onFocusOut(event: FocusEvent & { currentTarget: HTMLElement }) {
          const relatedTarget = event.relatedTarget as Element | null;

          // If focus is leaving the viewport and not going to the trigger, make it inert
          // to prevent a focus loop.
          if (
            relatedTarget &&
            !contains(event.currentTarget, relatedTarget) &&
            relatedTarget !== untrack(domReference)
          ) {
            rootContext.setViewportInert(true);
          }
        },
        get children() {
          return hasPositioner ? componentProps.children : guardedChildren;
        },
      },
      createLiveProps(() =>
        !hasPositioner && rootContext.viewportInert
          ? { inert: inertValue(true) }
          : (EMPTY_OBJECT as Record<string, any>),
      ),
      elementProps,
    ],
  });

  return hasPositioner ? <Guards>{element}</Guards> : element;
}

/**
 * Solid-only: the inner element the contents are portaled into when there is no positioner,
 * cleared from the root context when it unmounts (Solid never calls refs with `null`).
 */
function ViewportTarget(props: { children?: JSX.Element }) {
  const rootContext = useNavigationMenuRootContext();
  onCleanup(() => {
    rootContext.setViewportTargetElement(null);
  });
  return (
    <div
      ref={(node: HTMLDivElement) => {
        rootContext.setViewportTargetElement(node);
      }}
    >
      {props.children}
    </div>
  );
}

export interface NavigationMenuViewportState {}

export interface NavigationMenuViewportProps extends BaseUIComponentProps<
  'div',
  NavigationMenuViewportState
> {}

export namespace NavigationMenuViewport {
  export type State = NavigationMenuViewportState;
  export type Props = NavigationMenuViewportProps;
}
