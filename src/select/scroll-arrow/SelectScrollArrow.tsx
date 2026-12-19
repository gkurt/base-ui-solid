// Port of packages/react/src/select/scroll-arrow/SelectScrollArrow.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The mount
// count effect (`[store]` deps) runs in `onSettled`, and the early `return null` becomes a
// `<Show>` around the element. Styles use kebab-case names.
import { omit, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useTimeout } from '../../base-utils/useTimeout';
import type { BaseUIComponentProps } from '../../internals/types';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useSelectPositionerContext } from '../positioner/SelectPositionerContext';
import type { Side } from '../../internals/useAnchorPositioning';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useRenderElement } from '../../internals/useRenderElement';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import { normalizeScrollOffset, SCROLL_EDGE_TOLERANCE_PX } from '../../utils/scrollEdges';
import { getMaxScrollTop } from '../popup/utils';

/**
 * @internal
 */
export function SelectScrollArrow(componentProps: SelectScrollArrow.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'direction',
    'keepMounted',
  );

  const isUp = () => componentProps.direction === 'up';

  const store = useSelectRootContext();
  const positionerContext = useSelectPositionerContext();

  const scrollUpArrowVisible = store.useState('scrollUpArrowVisible');
  const scrollDownArrowVisible = store.useState('scrollDownArrowVisible');
  const stateVisible = () => (isUp() ? scrollUpArrowVisible() : scrollDownArrowVisible());
  const openMethod = store.useState('openMethod');

  // Scroll arrows are disabled for touch modality as they are a hover-only element.
  const visible = () => stateVisible() && openMethod() !== 'touch';

  const timeout = useTimeout();

  const scrollArrowRef: { current: HTMLDivElement | null } = { current: null };

  const { mounted, transitionStatus, setMounted } = useTransitionStatus(visible);

  onSettled(() => {
    store.context.scrollArrowsMountedCountRef.current += 1;
    store.set('hasScrollArrows', true);

    return () => {
      store.context.scrollArrowsMountedCountRef.current -= 1;
      if (store.context.scrollArrowsMountedCountRef.current === 0) {
        store.set('hasScrollArrows', false);
      }
    };
  });

  useOpenChangeComplete({
    get open() {
      return visible();
    },
    ref: scrollArrowRef,
    onComplete() {
      if (!untrack(visible)) {
        setMounted(false);
      }
    },
  });

  const state: SelectScrollArrowState = {
    get direction() {
      return componentProps.direction;
    },
    get visible() {
      return visible();
    },
    get side() {
      return positionerContext.side;
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  const defaultProps = {
    'aria-hidden': 'true',
    get children() {
      return isUp() ? '▲' : '▼';
    },
    style: {
      position: 'absolute',
    },
    onMouseMove(event: MouseEvent) {
      if ((event.movementX === 0 && event.movementY === 0) || timeout.isStarted()) {
        return;
      }

      store.set('activeIndex', null);

      function scrollNextItem() {
        const scroller = store.state.listElement ?? store.context.popupRef.current;
        if (!scroller) {
          return;
        }

        store.set('activeIndex', null);
        store.context.handleScrollArrowVisibility(scroller);

        const maxScrollTop = getMaxScrollTop(scroller);
        const scrollTop = normalizeScrollOffset(scroller.scrollTop, maxScrollTop);
        const up = isUp();
        const isScrolledToEdge = scrollTop === (up ? 0 : maxScrollTop);
        const items = store.context.listRef.current;

        if (scrollTop !== scroller.scrollTop) {
          scroller.scrollTop = scrollTop;
        }

        if (isScrolledToEdge) {
          return;
        }

        if (items.length > 0) {
          const scrollArrowHeight = scrollArrowRef.current?.offsetHeight || 0;
          scroller.scrollTop = getTargetScrollTop(
            items,
            up,
            scrollTop,
            scroller.clientHeight,
            scrollArrowHeight,
            maxScrollTop,
          );
        }

        timeout.start(40, scrollNextItem);
      }

      timeout.start(40, scrollNextItem);
    },
    onMouseLeave() {
      timeout.clear();
    },
  } satisfies JSX.HTMLAttributes<HTMLDivElement> & Record<string, unknown>;

  const shouldRender = () => mounted() || componentProps.keepMounted;

  return (
    <Show when={shouldRender()}>
      {(_) =>
        useRenderElement('div', componentProps, {
          ref: (element: HTMLDivElement) => {
            scrollArrowRef.current = element;
          },
          state,
          props: [defaultProps, elementProps],
          stateAttributesMapping: transitionStatusMapping,
        })
      }
    </Show>
  );
}

export interface SelectScrollArrowState {
  /**
   * The direction of the element.
   */
  direction: 'up' | 'down';
  /**
   * Whether the element is visible.
   */
  visible: boolean;
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side | 'none';
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface SelectScrollArrowProps extends BaseUIComponentProps<
  'div',
  SelectScrollArrowState
> {
  direction: 'up' | 'down';
  /**
   * Whether to keep the HTML element in the DOM while the select popup is not scrollable.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace SelectScrollArrow {
  export type State = SelectScrollArrowState;
  export type Props = SelectScrollArrowProps;
}

function getTargetScrollTop(
  items: Array<HTMLElement | null>,
  isUp: boolean,
  scrollTop: number,
  clientHeight: number,
  scrollArrowHeight: number,
  maxScrollTop: number,
) {
  if (isUp) {
    let firstVisibleIndex = 0;
    const visibleTop = scrollTop + scrollArrowHeight - SCROLL_EDGE_TOLERANCE_PX;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item && item.offsetTop >= visibleTop) {
        firstVisibleIndex = i;
        break;
      }
    }

    const targetIndex = Math.max(0, firstVisibleIndex - 1);
    const targetItem = items[targetIndex];
    return targetIndex < firstVisibleIndex && targetItem
      ? normalizeScrollOffset(targetItem.offsetTop - scrollArrowHeight, maxScrollTop)
      : 0;
  }

  let lastVisibleIndex = items.length - 1;
  const visibleBottom = scrollTop + clientHeight - scrollArrowHeight + SCROLL_EDGE_TOLERANCE_PX;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item && item.offsetTop + item.offsetHeight > visibleBottom) {
      lastVisibleIndex = Math.max(0, i - 1);
      break;
    }
  }

  const targetIndex = Math.min(items.length - 1, lastVisibleIndex + 1);
  const targetItem = items[targetIndex];
  return targetIndex > lastVisibleIndex && targetItem
    ? normalizeScrollOffset(
        targetItem.offsetTop + targetItem.offsetHeight - clientHeight + scrollArrowHeight,
        maxScrollTop,
      )
    : maxScrollTop;
}
