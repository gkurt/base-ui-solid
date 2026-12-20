// Port of packages/react/src/checkbox/indicator/CheckboxIndicator.tsx
// Solid: the element is rendered inside `<Show>` while mounted (upstream: `enabled`), and its ref
// is cleared when it unmounts. The component's `ref` stays in the element props, which attach
// before `indicatorRef`, as upstream's `[forwardedRef, indicatorRef]`.
import { isStatic, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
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
  const rootState = useCheckboxRootContext();

  const rendered = () => rootState.checked || rootState.indeterminate;

  const { mounted, transitionStatus, setMounted } = useTransitionStatus(rendered);

  const indicatorRef = { current: null as HTMLSpanElement | null };

  // Solid: a plain object of getters (cheaper than a `merge` view over the root's state).
  const state: CheckboxIndicatorState = {
    get checked() {
      return rootState.checked;
    },
    get disabled() {
      return rootState.disabled;
    },
    get readOnly() {
      return rootState.readOnly;
    },
    get required() {
      return rootState.required;
    },
    get indeterminate() {
      return rootState.indeterminate;
    },
    get touched() {
      return rootState.touched;
    },
    get dirty() {
      return rootState.dirty;
    },
    get valid() {
      return rootState.valid;
    },
    get filled() {
      return rootState.filled;
    },
    get focused() {
      return rootState.focused;
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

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

  // Solid-only: without a `render` prop, the element is rendered with each attribute bound
  // directly and the user's other props spread separately (see `CheckboxRoot`).
  const otherKeys = getOtherPropKeys(componentProps, INDICATOR_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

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
          const element = (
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
            >
              {componentProps.children}
            </span>
          ) as HTMLSpanElement;
          spreadOtherProps(element, componentProps, otherKeys!, INDICATOR_DIRECT_PROPS);
          return element;
        }

        return useRenderElement('span', componentProps, {
          ref: indicatorRef,
          state,
          stateAttributesMapping,
          props: omit(componentProps, 'render', 'class', 'style', 'keepMounted'),
        });
      }}
    </Show>
  );
}

const INDICATOR_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'keepMounted', 'ref', 'children'],
  [
    'data-checked',
    'data-unchecked',
    'data-indeterminate',
    'data-disabled',
    'data-readonly',
    'data-required',
    'data-valid',
    'data-invalid',
    'data-touched',
    'data-dirty',
    'data-filled',
    'data-focused',
    'data-starting-style',
    'data-ending-style',
  ],
);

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
