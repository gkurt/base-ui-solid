// Port of packages/react/src/radio/indicator/RadioIndicator.tsx
// Solid: the element is rendered inside `<Show>` while mounted (upstream: `enabled`), and its ref
// is cleared when it unmounts. The component's `ref` stays in the element props, which attach
// before `indicatorRef`, as upstream's `[forwardedRef, indicatorRef]`.
// Solid-only: without a `render` prop, the element is rendered with each attribute bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useRadioRootContext } from '../root/RadioRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { stateAttributesMapping } from '../utils/stateAttributesMapping';
import type { RadioRootState } from '../root/RadioRoot';
import type { BaseUIComponentProps } from '../../internals/types';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';

/**
 * Indicates whether the radio button is selected.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Radio](https://base-ui.com/react/components/radio-group)
 */
export function RadioIndicator(componentProps: RadioIndicator.Props): JSX.Element {
  const rootState = useRadioRootContext();

  const rendered = () => rootState.checked;

  const { mounted, transitionStatus, setMounted } = useTransitionStatus(rendered);

  // Solid: a plain object of getters (cheaper than a `merge` view over the root's state).
  const state: RadioIndicatorState = {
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
          const valid = () => state.valid;
          const element = (
            <span
              data-checked={state.checked ? '' : undefined}
              data-unchecked={state.checked ? undefined : ''}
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
          props: omit(componentProps, 'render', 'class', 'style', 'keepMounted'),
          stateAttributesMapping,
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
