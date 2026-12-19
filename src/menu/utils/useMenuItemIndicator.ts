// Port of packages/react/src/menu/utils/useMenuItemIndicator.ts
//
// Solid: `componentProps` and `item` are read lazily (`item` is a context object with getters).
// The indicator mounts and unmounts, so the element renders in `<Show>` (see PORTING.md);
// `indicatorRef` is cleared when it unmounts. `ref` stays in the element props.
import { createComponent, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import { itemMapping } from './stateAttributesMapping';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';

/**
 * Renders the indicator of a checkbox or radio item, keeping it mounted until its exit
 * transition finishes.
 */
export function useMenuItemIndicator(
  componentProps: MenuItemIndicatorProps,
  item: Omit<MenuItemIndicatorState, 'transitionStatus'>,
): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'keepMounted');
  const keepMounted = () => componentProps.keepMounted ?? false;

  const indicatorRef: { current: HTMLSpanElement | null } = { current: null };

  const { transitionStatus, mounted, setMounted } = useTransitionStatus(() => item.checked);

  useOpenChangeComplete({
    batch: true,
    get enabled() {
      return !item.checked;
    },
    get open() {
      return item.checked;
    },
    ref: indicatorRef,
    onComplete() {
      // Read when the completion fires, which can be synchronously inside the effect.
      if (!untrack(() => item.checked)) {
        setMounted(false);
      }
    },
  });

  const state: MenuItemIndicatorState = {
    get checked() {
      return item.checked;
    },
    get disabled() {
      return item.disabled;
    },
    get highlighted() {
      return item.highlighted;
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  return createComponent(Show, {
    get when() {
      return keepMounted() || mounted();
    },
    get children(): any {
      onCleanup(() => {
        indicatorRef.current = null;
      });
      return useRenderElement('span', componentProps, {
        state,
        ref: indicatorRef,
        stateAttributesMapping: itemMapping,
        props: [
          {
            'aria-hidden': true,
          },
          elementProps,
        ],
      });
    },
  });
}

interface MenuItemIndicatorState {
  checked: boolean;
  disabled: boolean;
  highlighted: boolean;
  transitionStatus: TransitionStatus;
}

interface MenuItemIndicatorProps extends BaseUIComponentProps<'span', MenuItemIndicatorState> {
  keepMounted?: boolean | undefined;
}
