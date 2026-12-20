// Port of packages/react/src/tabs/tab/TabsTab.tsx
// Solid:
// - Props are read lazily; the metadata is a memo so the item re-registers only when it changes.
// - `onKeyDownCapture` has no Solid counterpart: a native capture listener is attached to the
//   element from its ref (React-tree portal propagation is lost).
// - The resize-observer registration follows the element through the ref, and is released when
//   the tab is disposed (Solid never calls refs with `null`).
// - Solid-only: without a `render` prop the button is rendered with its attributes bound directly
//   and the user's other props spread separately (see `utils/directProps.ts`); its handlers are
//   chained as the merged path's `mergeProps` chains them.
import { createEffect, createMemo, isStatic, omit, onCleanup, untrack } from 'solid-js';
import { useMergedRefsN } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { makeEventPreventable } from '../../merge-props';
import type { BaseUIEvent } from '../../internals/types';
import type { JSX } from '@solidjs/web';
import { ownerDocument } from '../../base-utils/owner';
import { activeElement, contains } from '../../base-utils/shadowDom';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { resolveRenderedId } from '../../internals/resolveRenderedId';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps, NativeButtonProps } from '../../internals/types';
import { useButton } from '../../internals/use-button';
import { ACTIVE_COMPOSITE_ITEM } from '../../internals/composite/constants';
import { useCompositeItem } from '../../internals/composite/item/useCompositeItem';
import { useCompositeRootContext } from '../../internals/composite/root/CompositeRootContext';
import type { TabsRoot } from '../root/TabsRoot';
import { useTabsRootContext } from '../root/TabsRootContext';
import { tabsStateAttributesMapping } from '../root/stateAttributesMapping';
import { useTabsListContext } from '../list/TabsListContext';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';

/**
 * An individual interactive tab button that toggles the corresponding panel.
 * Renders a `<button>` element.
 *
 * Documentation: [Base UI Tabs](https://base-ui.com/react/components/tabs)
 */
export function TabsTab(componentProps: TabsTab.Props): JSX.Element {
  const disabled = () => componentProps.disabled ?? false;
  const nativeButton = () => componentProps.nativeButton ?? true;

  const rootContext = useTabsRootContext();
  const { getTabPanelIdByValue, onValueChange } = rootContext;

  const listContext = useTabsListContext();
  const { registerTabResizeObserverElement } = listContext;

  const compositeRootContext = useCompositeRootContext();

  const defaultId = useBaseUiId(() => componentProps.id as string | undefined);
  const id = () => resolveRenderedId(componentProps as { id?: string }, defaultId()) || undefined;

  const tabMetadata = createMemo(() => ({
    disabled: disabled(),
    id: id(),
    value: componentProps.value,
  }));

  const {
    compositeProps,
    compositeRef,
    index,
    // hook is used instead of the CompositeItem component
    // because the index is needed for Tab internals
  } = useCompositeItem<TabsTab.Metadata>({
    get metadata() {
      return tabMetadata();
    },
  });

  const active = () => componentProps.value === rootContext.value;

  const isNavigatingRef = { current: false };
  const unobserveTabElementRef = { current: null as (() => void) | null };

  // Registered from the ref callback rather than an effect so the observer
  // follows the rendered element when the `render` prop swaps the host element.
  const observeTabElement = (element: HTMLElement | null) => {
    unobserveTabElementRef.current?.();
    unobserveTabElementRef.current = element ? registerTabResizeObserverElement(element) : null;
  };
  onCleanup(() => observeTabElement(null));

  // Solid: `onKeyDownCapture` -> a native capture listener (see the header).
  let capturedElement: HTMLElement | null = null;
  const onKeyDownCapture = () => {
    isNavigatingRef.current = true;
  };
  const keyDownCaptureRef = (element: HTMLElement | null) => {
    capturedElement?.removeEventListener('keydown', onKeyDownCapture, true);
    capturedElement = element;
    element?.addEventListener('keydown', onKeyDownCapture, true);
  };
  onCleanup(() => keyDownCaptureRef(null));

  // Keep the highlighted item in sync with the currently active tab
  // when the value prop changes externally (controlled mode)
  createEffect(
    () =>
      [
        active(),
        index(),
        compositeRootContext.highlightedIndex,
        disabled(),
        listContext.tabsListElement,
      ] as const,
    ([isActive, tabIndex, highlightedIndex, isDisabled, tabsListElement]) => {
      if (isNavigatingRef.current) {
        isNavigatingRef.current = false;
        return;
      }

      if (!(isActive && tabIndex > -1 && highlightedIndex !== tabIndex)) {
        return;
      }

      // If focus is currently within the tabs list, don't override the roving
      // focus highlight. This keeps keyboard navigation relative to the focused
      // item after an external/asynchronous selection change.
      if (
        tabsListElement != null &&
        contains(tabsListElement, activeElement(ownerDocument(tabsListElement)))
      ) {
        return;
      }

      // Don't highlight disabled tabs to prevent them from interfering with keyboard navigation.
      // Keyboard focus (tabIndex) should remain on an enabled tab even when a disabled tab is selected.
      if (!isDisabled) {
        compositeRootContext.onHighlightedIndexChange(tabIndex);
      }
    },
  );

  const { getButtonProps, getButtonEventHandlers, focusableWhenDisabledProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return nativeButton();
    },
    focusableWhenDisabled: true,
  });

  // Secondary presses (context menu, middle click) may focus the tab, but
  // must not activate it with `activateOnFocus`.
  const isSecondaryPressRef = { current: false };

  // Both callers guard on `!active`, so the current value is never re-committed.
  function activate(event: Event) {
    onValueChange(
      untrack(() => componentProps.value),
      createChangeEventDetails(REASONS.none, event as any, undefined, {
        activationDirection: 'none',
      }),
    );
  }

  function onClick(event: MouseEvent) {
    if (untrack(active) || untrack(disabled)) {
      return;
    }

    activate(event);
  }

  function onFocus(event: FocusEvent) {
    if (untrack(active) || untrack(disabled)) {
      return;
    }

    if (untrack(() => listContext.activateOnFocus) && !isSecondaryPressRef.current) {
      activate(event);
    }
  }

  function onPointerDown(event: PointerEvent) {
    if (untrack(active) || untrack(disabled)) {
      return;
    }

    isSecondaryPressRef.current = event.button !== 0;

    // Registered for every button so a secondary press doesn't leave the tab
    // stuck in the pressing state, which would suppress later focus activation.
    const doc = ownerDocument(event.currentTarget as Element);

    function handlePointerEnd() {
      isSecondaryPressRef.current = false;
      doc.removeEventListener('pointerup', handlePointerEnd);
      doc.removeEventListener('pointercancel', handlePointerEnd);
    }

    doc.addEventListener('pointerup', handlePointerEnd);
    doc.addEventListener('pointercancel', handlePointerEnd);
  }

  const state: TabsTabState = {
    get disabled() {
      return disabled();
    },
    get active() {
      return active();
    },
    get orientation() {
      return rootContext.orientation;
    },
    get tabActivationDirection() {
      return rootContext.tabActivationDirection;
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const userProps = componentProps as Record<string, any>;
    // The merged path's layers are `[compositeProps, own props, user props]`, wrapped by
    // `getButtonProps`. `mergeProps` runs the rightmost handler first; the next ones run unless
    // it called `preventBaseUIHandler()`.
    const buttonHandlers = getButtonEventHandlers({
      onClick(event: BaseUIEvent<MouseEvent>) {
        makeEventPreventable(event);
        userProps.onClick?.(event);
        if (!event.baseUIHandlerPrevented) {
          onClick(event);
        }
      },
      onMouseDown: (event) => userProps.onMouseDown?.(event),
      onKeyDown: (event) => userProps.onKeyDown?.(event),
      onKeyUp: (event) => userProps.onKeyUp?.(event),
      onPointerDown(event: BaseUIEvent<PointerEvent>) {
        makeEventPreventable(event);
        userProps.onPointerDown?.(event);
        if (!event.baseUIHandlerPrevented) {
          onPointerDown(event);
        }
      },
    });
    // `getButtonProps` merges `focusableWhenDisabledProps` after the button's handlers, so its
    // `onKeyDown` runs first.
    const handleKeyDown = (nativeEvent: KeyboardEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<KeyboardEvent>);
      focusableWhenDisabledProps.onKeyDown(event);
      if (!event.baseUIHandlerPrevented) {
        buttonHandlers.onKeyDown(event);
      }
    };
    const handleFocus = (nativeEvent: FocusEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<FocusEvent>);
      userProps.onFocus?.(event);
      if (!event.baseUIHandlerPrevented) {
        onFocus(event);
        if (!event.baseUIHandlerPrevented) {
          (compositeProps.onFocus as (event: FocusEvent) => void)(event);
        }
      }
    };
    const handleMouseMove = (nativeEvent: MouseEvent) => {
      const event = makeEventPreventable(nativeEvent as BaseUIEvent<MouseEvent>);
      userProps.onMouseMove?.(event);
      if (!event.baseUIHandlerPrevented) {
        (compositeProps.onMouseMove as (event: MouseEvent) => void)(event);
      }
    };
    const ariaDisabled = () => focusableWhenDisabledProps['aria-disabled'];
    const element = (
      <button
        type="button"
        role="tab"
        id={id()}
        aria-controls={getTabPanelIdByValue(componentProps.value)}
        aria-selected={active() ? 'true' : 'false'}
        tabindex={compositeProps.tabindex as number}
        disabled={focusableWhenDisabledProps.disabled}
        aria-disabled={ariaDisabled() === undefined ? undefined : ariaDisabled() ? 'true' : 'false'}
        data-composite-item-active={active() ? '' : undefined}
        data-disabled={disabled() ? '' : undefined}
        data-active={active() ? '' : undefined}
        data-orientation={rootContext.orientation}
        data-activation-direction={rootContext.tabActivationDirection}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={
          useMergedRefsN<HTMLElement>([
            untrack(() => componentProps.ref) as any,
            buttonRef,
            compositeRef,
            observeTabElement,
            keyDownCaptureRef,
          ])!
        }
        onClick={buttonHandlers.onClick}
        onMouseDown={buttonHandlers.onMouseDown}
        onKeyDown={handleKeyDown}
        onKeyUp={buttonHandlers.onKeyUp}
        onPointerDown={buttonHandlers.onPointerDown}
        onFocus={handleFocus}
        onMouseMove={handleMouseMove}
      >
        {componentProps.children}
      </button>
    ) as HTMLElement;
    spreadOtherProps(element, componentProps, otherKeys, DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(
    componentProps,
    'class',
    'disabled',
    'render',
    'value',
    'id',
    'nativeButton',
    'style',
  );
  const element = useRenderElement<TabsTabState, HTMLElement, 'button'>('button', componentProps, {
    state,
    ref: [buttonRef, compositeRef, observeTabElement, keyDownCaptureRef],
    props: [
      compositeProps,
      {
        role: 'tab',
        get 'aria-controls'() {
          return getTabPanelIdByValue(componentProps.value);
        },
        get 'aria-selected'() {
          return active() ? 'true' : 'false';
        },
        get id() {
          return id();
        },
        onClick,
        onFocus,
        onPointerDown,
        get [ACTIVE_COMPOSITE_ITEM as string]() {
          return active() ? '' : undefined;
        },
      } as HTMLProps,
      elementProps,
      getButtonProps,
    ],
    stateAttributesMapping: tabsStateAttributesMapping,
  });

  return element;
}

const DIRECT_PROPS = createDirectProps(
  // The props the component reads itself, and the handlers chained with its own.
  [
    'class',
    'disabled',
    'render',
    'value',
    'id',
    'nativeButton',
    'style',
    'ref',
    'children',
    'onClick',
    'onMouseDown',
    'onKeyDown',
    'onKeyUp',
    'onPointerDown',
    'onFocus',
    'onMouseMove',
  ],
  // The attributes the component binds itself.
  [
    'type',
    'role',
    'aria-controls',
    'aria-selected',
    'tabindex',
    'tabIndex',
    'aria-disabled',
    ACTIVE_COMPOSITE_ITEM,
    'data-disabled',
    'data-active',
    'data-orientation',
    'data-activation-direction',
  ],
);

export type TabsTabValue = any | null;

export type TabsTabActivationDirection = 'left' | 'right' | 'up' | 'down' | 'none';

export interface TabsTabPosition {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface TabsTabSize {
  width: number;
  height: number;
}

export interface TabsTabMetadata {
  disabled: boolean;
  id: string | undefined;
  value: TabsTab.Value | undefined;
}

export interface TabsTabState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the component is active.
   */
  active: boolean;
  /**
   * The component orientation.
   */
  orientation: TabsRoot.Orientation;
  /**
   * The direction used for tab activation.
   */
  tabActivationDirection: TabsTab.ActivationDirection;
}

export interface TabsTabProps
  extends NativeButtonProps, BaseUIComponentProps<'button', TabsTabState> {
  /**
   * The value of the Tab.
   */
  value: TabsTab.Value;
  /**
   * Whether the Tab is disabled.
   *
   * If a first Tab on a `<Tabs.List>` is disabled, it won't initially be selected.
   * Instead, the next enabled Tab will be selected.
   * However, it does not work like this during server-side rendering, as it is not known
   * during pre-rendering which Tabs are disabled.
   * To work around it, ensure that `defaultValue` or `value` on `<Tabs.Root>` is set to an enabled Tab's value.
   */
  disabled?: boolean | undefined;
}

export namespace TabsTab {
  export type Value = TabsTabValue;
  export type ActivationDirection = TabsTabActivationDirection;
  export type Position = TabsTabPosition;
  export type Size = TabsTabSize;
  export type Metadata = TabsTabMetadata;
  export type State = TabsTabState;
  export type Props = TabsTabProps;
}
