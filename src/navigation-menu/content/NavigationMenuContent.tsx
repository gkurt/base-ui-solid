// Port of packages/react/src/navigation-menu/content/NavigationMenuContent.tsx
//
// Solid: runs once.
// - The render-phase resets become reactive code: `setMounted(false)` once the popup unmounts is an
//   effect on the popup's `mounted`, and the `hasMountedInPortal` latch is a writable derived
//   signal.
// - `ReactDOM.createPortal` becomes `<Portal mount>`; the early returns become `<Switch>`.
// - Container `onFocus` / `onBlur` (React's bubbling events) become `onFocusIn` / `onFocusOut`.
// - The content ref is cleared when the portaled content unmounts (Solid never calls refs with
//   `null`). The component's `ref` stays in its element props.
import {
  createEffect,
  createMemo,
  createSignal,
  Match,
  omit,
  onCleanup,
  Switch,
  untrack,
} from 'solid-js';
import { Portal, type JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { inertValue } from '../../base-utils/inertValue';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { contains, getTarget } from '../../base-utils/shadowDom';
import { PopupTreeNode } from '../../utils/popups/tree/PopupTree';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import {
  useNavigationMenuRootContext,
  useNavigationMenuTreeContext,
} from '../root/NavigationMenuRootContext';
import { useNavigationMenuItemContext } from '../item/NavigationMenuItemContext';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { CompositeRoot } from '../../internals/composite/root/CompositeRoot';
import { popupTransitionStateMapping } from '../../utils/popups/popupStateMapping';
import * as NavigationMenuContentDataAttributes from './NavigationMenuContentDataAttributes';

const stateAttributesMapping: StateAttributesMapping<NavigationMenuContentState> = {
  ...popupTransitionStateMapping,
  activationDirection(value) {
    if (!value) {
      return null;
    }
    return {
      [NavigationMenuContentDataAttributes.activationDirection]: value,
    };
  },
};

/**
 * A container for the content of the navigation menu item that is moved into the popup
 * when the item is active.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Navigation Menu](https://base-ui.com/react/components/navigation-menu)
 */
export function NavigationMenuContent(componentProps: NavigationMenuContent.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'keepMounted');
  const keepMounted = () => componentProps.keepMounted ?? false;

  const rootContext = useNavigationMenuRootContext();
  const itemContext = useNavigationMenuItemContext();
  const nodeId = useNavigationMenuTreeContext();

  const open = () => rootContext.mounted && rootContext.value === itemContext.value;

  const ref: { current: HTMLDivElement | null } = { current: null };

  const [focusInside, setFocusInside] = signal(false);

  const {
    mounted: transitionMounted,
    setMounted,
    transitionStatus,
  } = useTransitionStatus(open);
  // Solid: upstream resets `mounted` during render once the popup unmounts, so nothing reads the
  // stale value. Readers use this memo, which applies the reset at once; the effect below still
  // resets the internal state so the next open re-enters via `transitionStatus="starting"`.
  const mounted = createMemo(() => transitionMounted() && rootContext.mounted);

  // If the popup unmounts before the content's exit animation completes, reset the internal
  // mounted state so the next open can re-enter via `transitionStatus="starting"`.
  createEffect(
    () => rootContext.mounted,
    (popupMounted) => {
      if (!popupMounted && untrack(transitionMounted)) {
        setMounted(false);
      }
    },
  );

  useOpenChangeComplete({
    ref,
    get open() {
      return open();
    },
    onComplete() {
      if (!untrack(open)) {
        setMounted(false);
      }
    },
  });

  // When a content re-enters while still mounted (e.g. switching top-level triggers
  // back before the exit animation completes), the DOM element hasn't changed so the
  // callback ref won't fire again. Ensure the shared ref is updated so the
  // popup size MutationObserver (useNavigationMenuPopupSize) watches the correct content element.
  createEffect(open, (isOpen) => {
    if (isOpen && ref.current) {
      rootContext.currentContentRef.current = ref.current;
    }
  });

  const state: NavigationMenuContentState = {
    get open() {
      return open();
    },
    get transitionStatus() {
      return transitionStatus();
    },
    get activationDirection() {
      return rootContext.activationDirection;
    },
  };

  const handleCurrentContentRef = (node: HTMLDivElement | null) => {
    // Inactive `keepMounted` content also mounts in the viewport; only the
    // active content can own the shared sizing observer target.
    if (node && untrack(open)) {
      rootContext.currentContentRef.current = node;
    }
  };

  const commonProps: HTMLProps<HTMLDivElement> = {
    onFocusIn(event: FocusEvent) {
      const target = getTarget(event) as Element | null;
      if (target?.hasAttribute('data-base-ui-focus-guard')) {
        return;
      }
      setFocusInside(true);
    },
    onFocusOut(event: FocusEvent & { currentTarget: HTMLElement }) {
      if (!contains(event.currentTarget, event.relatedTarget as Element | null)) {
        setFocusInside(false);
      }
    },
  };

  const defaultProps = createLiveProps(
    (): HTMLProps =>
      !open() && mounted()
        ? {
            style: { position: 'absolute', top: '0', left: '0' },
            inert: inertValue(!focusInside()),
            ...commonProps,
          }
        : commonProps,
  );

  const portalContainer = () => rootContext.viewportTargetElement || rootContext.viewportElement;
  const hidden = () => keepMounted() && !mounted();
  // Solid: upstream latches this during render.
  const [hasMountedInPortal] = createSignal<boolean>(
    (prev) => (prev ?? false) || (keepMounted() && portalContainer() != null),
    { ownedWrite: true },
  );
  const shouldRenderInline = () => keepMounted() && !portalContainer() && !hasMountedInPortal();

  const hiddenProps = createLiveProps(() => (hidden() ? { hidden: true } : EMPTY_OBJECT));

  return (
    <Switch>
      <Match when={shouldRenderInline()}>
        <CompositeRoot
          render={componentProps.render}
          class={componentProps.class}
          style={componentProps.style}
          state={state}
          props={[defaultProps, { hidden: true }, elementProps]}
          stateAttributesMapping={stateAttributesMapping}
        />
      </Match>
      <Match when={(mounted() || keepMounted()) && portalContainer()}>
        {(container) => {
          // Solid: see the file header.
          let element: HTMLDivElement | null = null;
          onCleanup(() => {
            if (ref.current === element) {
              ref.current = null;
            }
          });
          return (
            <Portal mount={container()}>
              <PopupTreeNode id={nodeId}>
                <CompositeRoot
                  render={componentProps.render}
                  class={componentProps.class}
                  style={componentProps.style}
                  state={state}
                  refs={[
                    (node: HTMLElement | null) => {
                      element = node as HTMLDivElement;
                      ref.current = element;
                      handleCurrentContentRef(element);
                    },
                  ]}
                  props={[defaultProps, hiddenProps, elementProps]}
                  stateAttributesMapping={stateAttributesMapping}
                />
              </PopupTreeNode>
            </Portal>
          );
        }}
      </Match>
    </Switch>
  );
}

export interface NavigationMenuContentState {
  /**
   * If `true`, the component is open.
   */
  open: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
  /**
   * The direction of the activation.
   */
  activationDirection: 'left' | 'right' | 'up' | 'down' | null;
}

export interface NavigationMenuContentProps extends BaseUIComponentProps<
  'div',
  NavigationMenuContentState
> {
  /**
   * Whether to keep the content mounted in the DOM while the popup is closed.
   * Ensures the content is present during server-side rendering for web crawlers.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace NavigationMenuContent {
  export type State = NavigationMenuContentState;
  export type Props = NavigationMenuContentProps;
}
