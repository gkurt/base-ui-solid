// Port of packages/react/src/checkbox/indicator/CheckboxIndicator.tsx
// Solid: the element is rendered inside `<Show>` while mounted (upstream: `enabled`), and its ref
// is cleared when it unmounts. The component's `ref` stays in the element props, which attach
// before `indicatorRef`, as upstream's `[forwardedRef, indicatorRef]`.
import { isStatic, merge, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useCheckboxRootContext } from '../root/CheckboxRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { getCheckboxStateAttributesMapping } from '../utils/getCheckboxStateAttributesMapping';
import type { CheckboxRootState } from '../root/CheckboxRoot';
import type { BaseUIComponentProps } from '../../internals/types';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';

/**
 * Indicates whether the checkbox is ticked.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Checkbox](https://base-ui.com/react/components/checkbox)
 */
export function CheckboxIndicator(componentProps: CheckboxIndicator.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'keepMounted');

  const rootState = useCheckboxRootContext();

  const rendered = () => rootState.checked || rootState.indeterminate;

  const { mounted, transitionStatus, setMounted } = useTransitionStatus(rendered);

  const indicatorRef = { current: null as HTMLSpanElement | null };

  const state: CheckboxIndicatorState = merge(rootState, {
    get transitionStatus() {
      return transitionStatus();
    },
  }) as CheckboxIndicatorState;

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

  const stateAttributesMapping: StateAttributesMapping<CheckboxIndicatorState> = {
    ...getCheckboxStateAttributesMapping(rootState),
    ...transitionStatusMapping,
  };

  // Solid-only (prototype): without a `render` prop, the element is rendered with each prop bound
  // directly (see `CheckboxRoot`).
  const fastPath =
    isStatic(componentProps, 'render') && untrack(() => componentProps.render) === undefined;
  const userProps = fastPath ? omit(elementProps, 'ref') : elementProps;

  return (
    <Show when={(componentProps.keepMounted ?? false) || mounted()}>
      {(_mounted) => {
        onCleanup(() => {
          indicatorRef.current = null;
        });

        if (fastPath) {
          const ref = useMergedRefs<HTMLSpanElement>(
            untrack(() => componentProps.ref) as any,
            indicatorRef,
          );
          const indeterminate = () => state.indeterminate;
          const valid = () => state.valid;
          return (
            <span
              data-checked={!indeterminate() && state.checked ? '' : undefined}
              data-unchecked={!indeterminate() && !state.checked ? '' : undefined}
              data-indeterminate={indeterminate() ? '' : undefined}
              data-disabled={state.disabled ? '' : undefined}
              data-readonly={state.readOnly ? '' : undefined}
              data-required={state.required ? '' : undefined}
              data-valid={valid() === true ? '' : undefined}
              data-invalid={valid() === false ? '' : undefined}
              data-touched={state.touched ? '' : undefined}
              data-dirty={state.dirty ? '' : undefined}
              data-filled={state.filled ? '' : undefined}
              data-focused={state.focused ? '' : undefined}
              data-starting-style={state.transitionStatus === 'starting' ? '' : undefined}
              data-ending-style={state.transitionStatus === 'ending' ? '' : undefined}
              class={resolveClassName(componentProps.class as any, state)}
              style={resolveStyle(componentProps.style as any, state)}
              ref={ref!}
              {...(userProps as JSX.HTMLAttributes<HTMLSpanElement>)}
            />
          );
        }

        return useRenderElement('span', componentProps, {
          ref: indicatorRef,
          state,
          stateAttributesMapping,
          props: elementProps,
        });
      }}
    </Show>
  );
}

export interface CheckboxIndicatorState extends CheckboxRootState {
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface CheckboxIndicatorProps extends BaseUIComponentProps<
  'span',
  CheckboxIndicatorState
> {
  /**
   * Whether to keep the element in the DOM when the checkbox is not checked.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace CheckboxIndicator {
  export type State = CheckboxIndicatorState;
  export type Props = CheckboxIndicatorProps;
}
