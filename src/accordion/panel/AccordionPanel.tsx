// Port of packages/react/src/accordion/panel/AccordionPanel.tsx
// Solid:
// - Props and contexts are read lazily (getters); the component's `ref` stays in the element
//   props.
// - `shouldRender ? element : null` becomes a `<Show>`; the element is created inside it, and its
//   owner releases the panel ref when it unmounts (Solid never calls refs with `null`).
import { createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import { warn } from '../../base-utils/warn';
import type { BaseUIComponentProps } from '../../internals/types';
import { resolveStyle } from '../../utils/resolveStyle';
import { useCollapsiblePanel } from '../../collapsible/panel/useCollapsiblePanel';
import { useAccordionRootContext } from '../root/AccordionRootContext';
import type { AccordionRoot } from '../root/AccordionRoot';
import type { AccordionItemState } from '../item/AccordionItem';
import { useAccordionItemContext } from '../item/AccordionItemContext';
import { accordionStateAttributesMapping } from '../item/stateAttributesMapping';
import * as AccordionPanelCssVars from './AccordionPanelCssVars';
import { useRenderElement } from '../../internals/useRenderElement';
import type { TransitionStatus } from '../../internals/useTransitionStatus';

/**
 * A collapsible panel with the accordion item contents.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Accordion](https://base-ui.com/react/components/accordion)
 */
export function AccordionPanel(componentProps: AccordionPanel.Props) {
  const elementProps = omit(
    componentProps,
    'class',
    'hiddenUntilFound',
    'keepMounted',
    'id',
    'render',
    'style',
  );

  const rootContext = useAccordionRootContext();

  const hiddenUntilFound = () => componentProps.hiddenUntilFound ?? rootContext.hiddenUntilFound;

  /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => [hiddenUntilFound(), componentProps.keepMounted] as const,
      ([isHiddenUntilFound, keepMountedProp]) => {
        if (keepMountedProp === false && isHiddenUntilFound) {
          warn(
            'The `keepMounted={false}` prop on an `Accordion.Panel` is ignored when `hiddenUntilFound` is enabled on the panel or root, since the panel must remain mounted while closed.',
          );
        }
      },
    );
  }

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
      return hiddenUntilFound();
    },
    get id() {
      return componentProps.id || undefined;
    },
    get keepMounted() {
      return componentProps.keepMounted ?? rootContext.keepMounted;
    },
  });

  const itemContext = useAccordionItemContext();
  const { state } = itemContext;

  const panelState: AccordionPanelState = {
    get value() {
      return state.value;
    },
    get disabled() {
      return state.disabled;
    },
    get orientation() {
      return state.orientation;
    },
    get hidden() {
      return state.hidden;
    },
    get index() {
      return state.index;
    },
    get open() {
      return state.open;
    },
    get transitionStatus() {
      return panelTransitionStatus();
    },
  };

  const renderElement = () =>
    useRenderElement<AccordionPanelState, HTMLDivElement, 'div'>(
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
            get 'aria-labelledby'() {
              return itemContext.triggerId;
            },
            role: 'region',
            get style() {
              const h = height();
              const w = width();
              return {
                [AccordionPanelCssVars.accordionPanelHeight as string]:
                  h === undefined ? 'auto' : `${h}px`,
                [AccordionPanelCssVars.accordionPanelWidth as string]:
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
        stateAttributesMapping: accordionStateAttributesMapping,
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

export interface AccordionPanelState extends AccordionItemState {
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface AccordionPanelProps
  extends
    BaseUIComponentProps<'div', AccordionPanelState>,
    Pick<AccordionRoot.Props, 'hiddenUntilFound' | 'keepMounted'> {}

export namespace AccordionPanel {
  export type State = AccordionPanelState;
  export type Props = AccordionPanelProps;
}
