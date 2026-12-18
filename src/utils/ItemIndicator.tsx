// Port of packages/react/src/utils/ItemIndicator.tsx
// Solid: a plain component (no `React.memo`/`forwardRef`); `ref` is a prop and stays in
// `elementProps`, where useRenderElement merges it with `indicatorRef`.
import { omit, untrack } from 'solid-js';
import type { BaseUIComponentProps } from '../internals/types';
import { useTransitionStatus } from '../internals/useTransitionStatus';
import type { TransitionStatus } from '../internals/useTransitionStatus';
import { useOpenChangeComplete } from '../internals/useOpenChangeComplete';
import { useRenderElement } from '../internals/useRenderElement';
import { transitionStatusMapping } from '../internals/stateAttributesMapping';

// The public wrappers mount this component only when selected or kept mounted, avoiding the
// hook costs for unselected items. Pass selection as a prop so memoization observes changes.
export function ItemIndicator(componentProps: ItemIndicatorProps) {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'keepMounted', 'selected');

  const indicatorRef = { current: null as HTMLSpanElement | null };

  const { transitionStatus, setMounted } = useTransitionStatus(() => componentProps.selected);

  const state: ItemIndicatorState = {
    get selected() {
      return componentProps.selected;
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  const element = useRenderElement('span', componentProps, {
    ref: indicatorRef,
    state,
    props: [
      {
        'aria-hidden': true,
        children: '✔️',
      },
      elementProps,
    ],
    stateAttributesMapping: transitionStatusMapping,
  });

  useOpenChangeComplete({
    batch: true,
    get enabled() {
      return !componentProps.selected;
    },
    get open() {
      return componentProps.selected;
    },
    ref: indicatorRef,
    onComplete() {
      // Read when the completion fires, which can be synchronously inside the effect.
      if (!untrack(() => componentProps.selected)) {
        setMounted(false);
      }
    },
  });

  return element;
}

interface ItemIndicatorState {
  selected: boolean;
  transitionStatus: TransitionStatus;
}

interface ItemIndicatorProps extends BaseUIComponentProps<'span', ItemIndicatorState> {
  keepMounted?: boolean | undefined;
  selected: boolean;
}
