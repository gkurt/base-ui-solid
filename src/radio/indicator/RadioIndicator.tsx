// Port of packages/react/src/radio/indicator/RadioIndicator.tsx
// Solid: the element is rendered inside `<Show>` while mounted (upstream: `enabled`), and its ref
// is cleared when it unmounts. The component's `ref` stays in the element props, which attach
// before `indicatorRef`, as upstream's `[forwardedRef, indicatorRef]`.
import { merge, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useRadioRootContext } from '../root/RadioRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { stateAttributesMapping } from '../utils/stateAttributesMapping';
import type { RadioRootState } from '../root/RadioRoot';
import type { BaseUIComponentProps } from '../../internals/types';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';

/**
 * Indicates whether the radio button is selected.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Radio](https://base-ui.com/react/components/radio-group)
 */
export function RadioIndicator(componentProps: RadioIndicator.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'keepMounted');

  const rootState = useRadioRootContext();

  const rendered = () => rootState.checked;

  const { mounted, transitionStatus, setMounted } = useTransitionStatus(rendered);

  const state: RadioIndicatorState = merge(rootState, {
    get transitionStatus() {
      return transitionStatus();
    },
  }) as RadioIndicatorState;

  const indicatorRef = { current: null as HTMLSpanElement | null };

  useOpenChangeComplete({
    batch: true,
    get enabled() {
      return !rendered();
    },
    get open() {
      return rendered();
    },
    ref: indicatorRef,
    onComplete() {
      // Solid: may run inside an effect callback, so the read is untracked.
      if (!untrack(rendered)) {
        setMounted(false);
      }
    },
  });

  return (
    <Show when={(componentProps.keepMounted ?? false) || mounted()}>
      {(_mounted) => {
        onCleanup(() => {
          indicatorRef.current = null;
        });

        return useRenderElement('span', componentProps, {
          ref: indicatorRef,
          state,
          props: elementProps,
          stateAttributesMapping,
        });
      }}
    </Show>
  );
}

export interface RadioIndicatorProps extends BaseUIComponentProps<'span', RadioIndicatorState> {
  /**
   * Whether to keep the HTML element in the DOM when the radio button is inactive.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export interface RadioIndicatorState extends RadioRootState {
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export namespace RadioIndicator {
  export type Props = RadioIndicatorProps;
  export type State = RadioIndicatorState;
}
