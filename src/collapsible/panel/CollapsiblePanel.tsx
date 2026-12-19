// Port of packages/react/src/collapsible/panel/CollapsiblePanel.tsx
// Solid:
// - Props and context are read lazily (getters); the component's `ref` stays in the element props.
// - `shouldRender ? element : null` becomes a `<Show>`; the element is created inside it, and its
//   owner releases the panel ref when it unmounts (Solid never calls refs with `null`).
// - The dev warning effect follows the two props.
import { createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import { warn } from '../../base-utils/warn';
import type { BaseUIComponentProps } from '../../internals/types';
import { resolveStyle } from '../../utils/resolveStyle';
import { useRenderElement } from '../../internals/useRenderElement';
import { useCollapsibleRootContext } from '../root/CollapsibleRootContext';
import type { CollapsibleRootState } from '../root/CollapsibleRoot';
import { collapsibleStateAttributesMapping } from '../root/stateAttributesMapping';
import { useCollapsiblePanel } from './useCollapsiblePanel';
import * as CollapsiblePanelCssVars from './CollapsiblePanelCssVars';
import type { TransitionStatus } from '../../internals/useTransitionStatus';

/**
 * A panel with the collapsible contents.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Collapsible](https://base-ui.com/react/components/collapsible)
 */
export function CollapsiblePanel(componentProps: CollapsiblePanel.Props) {
  const elementProps = omit(
    componentProps,
    'class',
    'hiddenUntilFound',
    'keepMounted',
    'render',
    'id',
    'style',
  );

  /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => [componentProps.hiddenUntilFound, componentProps.keepMounted] as const,
      ([hiddenUntilFoundProp, keepMountedProp]) => {
        if (hiddenUntilFoundProp && keepMountedProp === false) {
          warn(
            'The `keepMounted={false}` prop on `Collapsible.Panel` is ignored when `hiddenUntilFound` is enabled, since the panel must remain mounted while closed.',
          );
        }
      },
    );
  }

  const { state } = useCollapsibleRootContext();

  const {
    height,
    props,
    ref,
    shouldPreventOpenAnimation,
    shouldRender,
    transitionStatus: panelTransitionStatus,
    width,
  } = useCollapsiblePanel({
    get hiddenUntilFound() {
      return componentProps.hiddenUntilFound ?? false;
    },
    get id() {
      return componentProps.id || undefined;
    },
    get keepMounted() {
      return componentProps.keepMounted ?? false;
    },
  });

  const panelState: CollapsiblePanelState = {
    get open() {
      return state.open;
    },
    get disabled() {
      return state.disabled;
    },
    get transitionStatus() {
      return panelTransitionStatus();
    },
  };

  const renderElement = () =>
    useRenderElement<CollapsiblePanelState, HTMLDivElement, 'div'>(
      'div',
      {
        get render() {
          return componentProps.render;
        },
        get class() {
          return componentProps.class;
        },
        style: undefined,
      },
      {
        state: panelState,
        ref,
        props: [
          props,
          {
            get style() {
              const h = height();
              const w = width();
              return {
                [CollapsiblePanelCssVars.collapsiblePanelHeight as string]:
                  h === undefined ? 'auto' : `${h}px`,
                [CollapsiblePanelCssVars.collapsiblePanelWidth as string]:
                  w === undefined ? 'auto' : `${w}px`,
              };
            },
          },
          elementProps,
          {
            // Solid: a `style` of `undefined` leaves the merged style unchanged.
            get style() {
              return resolveStyle(componentProps.style, panelState);
            },
          },
          // Resolve the public `style` prop so temporary `animationName: 'none'`
          // can still win after user's inline styles have been merged.
          {
            get style() {
              return shouldPreventOpenAnimation() ? { 'animation-name': 'none' } : undefined;
            },
          },
        ],
        stateAttributesMapping: collapsibleStateAttributesMapping,
      },
    );

  return (
    <Show when={shouldRender()}>
      {(_shown) => {
        onCleanup(() => ref(null));
        return untrack(renderElement);
      }}
    </Show>
  );
}

export interface CollapsiblePanelState extends CollapsibleRootState {
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface CollapsiblePanelProps extends BaseUIComponentProps<'div', CollapsiblePanelState> {
  /**
   * Allows the browser's built-in page search to find and expand the panel contents.
   *
   * Overrides the `keepMounted` prop and uses `hidden="until-found"`
   * to hide the element without removing it from the DOM.
   *
   * @default false
   */
  hiddenUntilFound?: boolean | undefined;
  /**
   * Whether to keep the element in the DOM while the panel is hidden.
   * This prop is ignored when `hiddenUntilFound` is used.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace CollapsiblePanel {
  export type State = CollapsiblePanelState;
  export type Props = CollapsiblePanelProps;
}
