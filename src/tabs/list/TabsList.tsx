// Port of packages/react/src/tabs/list/TabsList.tsx
// Solid: the list element is published with `createElementRef` (after mount, so the ref never
// writes state its own subtree reads while attaching); the context value is an object with
// getters.
import { createEffect, omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_ARRAY } from '../../base-utils/empty';
import { createElementRef, signal } from '../../base-utils/signal';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import type { TabsRootState } from '../root/TabsRoot';
import { CompositeRoot } from '../../internals/composite/root/CompositeRoot';
import { tabsStateAttributesMapping } from '../root/stateAttributesMapping';
import { useTabsRootContext } from '../root/TabsRootContext';
import { TabsListContext } from './TabsListContext';

/**
 * Groups the individual tab buttons.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Tabs](https://base-ui.com/react/components/tabs)
 */
export function TabsList(componentProps: TabsList.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'activateOnFocus',
    'class',
    'loopFocus',
    'render',
    'style',
  );

  const rootContext = useTabsRootContext();

  const [highlightedTabIndex, setHighlightedTabIndex] = signal(0);
  const tabsListElementRef = createElementRef<HTMLElement>();
  const tabsListElement = () => tabsListElementRef.el() ?? null;

  const indicatorUpdateListenersRef = { current: new Set<() => void>() };
  const tabResizeObserverElementsRef = { current: new Set<HTMLElement>() };
  const resizeObserverRef = { current: null as ResizeObserver | null };

  createEffect(tabsListElement, (element) => {
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const resizeObserver = new ResizeObserver(() => {
      indicatorUpdateListenersRef.current.forEach((listener) => {
        listener();
      });
    });

    resizeObserverRef.current = resizeObserver;

    if (element) {
      resizeObserver.observe(element);
    }

    tabResizeObserverElementsRef.current.forEach((tabElement) => {
      resizeObserver.observe(tabElement);
    });

    return () => {
      resizeObserver.disconnect();
      resizeObserverRef.current = null;
    };
  });

  const registerIndicatorUpdateListener = (listener: () => void) => {
    indicatorUpdateListenersRef.current.add(listener);
    return () => {
      indicatorUpdateListenersRef.current.delete(listener);
    };
  };

  const registerTabResizeObserverElement = (element: HTMLElement) => {
    tabResizeObserverElementsRef.current.add(element);
    resizeObserverRef.current?.observe(element);
    return () => {
      tabResizeObserverElementsRef.current.delete(element);
      resizeObserverRef.current?.unobserve(element);
    };
  };

  const state: TabsListState = {
    get orientation() {
      return rootContext.orientation;
    },
    get tabActivationDirection() {
      return rootContext.tabActivationDirection;
    },
  };

  const defaultProps: HTMLProps = {
    get 'aria-orientation'() {
      return rootContext.orientation === 'vertical' ? 'vertical' : undefined;
    },
    role: 'tablist',
  } as HTMLProps;

  const tabsListContextValue: TabsListContext = {
    get activateOnFocus() {
      return componentProps.activateOnFocus ?? false;
    },
    registerIndicatorUpdateListener,
    registerTabResizeObserverElement,
    get tabsListElement() {
      return tabsListElement();
    },
  };

  return (
    <TabsListContext value={tabsListContextValue}>
      <CompositeRoot
        render={componentProps.render}
        class={componentProps.class}
        style={componentProps.style}
        state={state}
        refs={[tabsListElementRef.ref as (element: HTMLElement | null) => void]}
        props={[defaultProps, elementProps]}
        stateAttributesMapping={tabsStateAttributesMapping}
        highlightedIndex={highlightedTabIndex()}
        enableHomeAndEndKeys
        loopFocus={componentProps.loopFocus ?? true}
        orientation={rootContext.orientation}
        onHighlightedIndexChange={setHighlightedTabIndex}
        onMapChange={rootContext.setTabMap}
        disabledIndices={EMPTY_ARRAY as number[]}
      />
    </TabsListContext>
  );
}

export interface TabsListState extends TabsRootState {}

export interface TabsListProps extends BaseUIComponentProps<'div', TabsListState> {
  /**
   * Whether to automatically change the active tab on arrow key focus.
   * Otherwise, tabs will be activated using <kbd>Enter</kbd> or <kbd>Space</kbd> key press.
   * @default false
   */
  activateOnFocus?: boolean | undefined;
  /**
   * Whether to loop keyboard focus back to the first item
   * when the end of the list is reached while using the arrow keys.
   * @default true
   */
  loopFocus?: boolean | undefined;
}

export namespace TabsList {
  export type State = TabsListState;
  export type Props = TabsListProps;
}
