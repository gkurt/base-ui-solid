// Port of packages/react/src/collapsible/panel/CollapsiblePanel.tsx
// Solid:
// - Props and context are read lazily (getters); the component's `ref` stays in the element props.
// - `shouldRender ? element : null` becomes a `<Show>`; the element is created inside it, and its
//   owner releases the panel ref when it unmounts (Solid never calls refs with `null`).
// - The dev warning effect follows the two props.
// - Solid-only: without a `render` prop the element is rendered with its attributes bound directly
//   and the user's other props spread separately (see `utils/directProps.ts`). The style layers
//   are still merged with `mergeProps`.
import { createEffect, isStatic, omit, onCleanup, Show, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { mergeProps } from '../../merge-props';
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
  const getElementProps = () =>
    omit(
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
          getElementProps(),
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

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  const directPath =
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  const renderDirectElement = () => {
    // The merged path's style layers: the size variables, the user's style, then the temporary
    // `animation-name: none`.
    const styleProps = mergeProps<{ style?: any }>(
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
      {
        get style() {
          return resolveStyle(componentProps.style, panelState);
        },
      },
      {
        get style() {
          return shouldPreventOpenAnimation() ? { 'animation-name': 'none' } : undefined;
        },
      },
    );
    const element = (
      <div
        id={props.id}
        hidden={props.hidden}
        data-disabled={panelState.disabled ? '' : undefined}
        data-open={panelState.open ? '' : undefined}
        data-closed={panelState.open ? undefined : ''}
        data-starting-style={
          panelState.transitionStatus === 'starting' ||
          props['data-starting-style' as keyof typeof props] !== undefined
            ? ''
            : undefined
        }
        data-ending-style={panelState.transitionStatus === 'ending' ? '' : undefined}
        class={resolveClassName(componentProps.class as any, panelState)}
        style={styleProps.style}
        ref={useMergedRefs<HTMLDivElement>(untrack(() => componentProps.ref) as any, ref)!}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys!, DIRECT_PROPS);
    return element;
  };

  return (
    <Show when={shouldRender()}>
      {(_shown) => {
        onCleanup(() => ref(null));
        return untrack(directPath ? renderDirectElement : renderElement);
      }}
    </Show>
  );
}

const DIRECT_PROPS = createDirectProps(
  ['class', 'hiddenUntilFound', 'keepMounted', 'id', 'render', 'style', 'ref', 'children'],
  [
    'hidden',
    'data-disabled',
    'data-open',
    'data-closed',
    'data-starting-style',
    'data-ending-style',
  ],
);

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
