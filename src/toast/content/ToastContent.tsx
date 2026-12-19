// Port of packages/react/src/toast/content/ToastContent.tsx
// Solid: runs once; the state is a getter object. The mount-time layout effect becomes
// `onSettled` (upstream's only dependency, `recalculateHeight`, is stable). The component's `ref`
// stays in its element props.
import { omit, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useToastRootContext } from '../root/ToastRootContext';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * A container for the contents of a toast.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Toast](https://base-ui.com/react/components/toast)
 */
export function ToastContent(componentProps: ToastContent.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const context = useToastRootContext();
  const { recalculateHeight } = context;

  const contentRef = { current: null as HTMLDivElement | null };

  onSettled(() => {
    recalculateHeight();

    const node = contentRef.current;
    if (!node || typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function') {
      return undefined;
    }

    const resizeObserver = new ResizeObserver(() => recalculateHeight(true));
    const mutationObserver = new MutationObserver(() => recalculateHeight(true));

    resizeObserver.observe(node);
    mutationObserver.observe(node, { childList: true, subtree: true, characterData: true });

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  });

  const behind = () => context.visibleIndex > 0;

  const state: ToastContentState = {
    get expanded() {
      return context.expanded;
    },
    get behind() {
      return behind();
    },
  };

  return useRenderElement('div', componentProps, {
    ref: [
      (node: HTMLDivElement) => {
        contentRef.current = node;
      },
    ],
    state,
    props: elementProps,
  });
}

export interface ToastContentState {
  /**
   * Whether the toast viewport is expanded.
   */
  expanded: boolean;
  /**
   * Whether the toast is behind the frontmost toast in the stack.
   */
  behind: boolean;
}

export interface ToastContentProps extends BaseUIComponentProps<'div', ToastContentState> {}

export namespace ToastContent {
  export type State = ToastContentState;
  export type Props = ToastContentProps;
}
