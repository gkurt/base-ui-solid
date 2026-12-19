// Port of packages/react/src/password-field/toggle-indicator/PasswordFieldToggleIndicator.tsx
// Solid: the element is rendered inside `<Show>` while mounted (upstream: `enabled: mounted`), and
// its ref is cleared when it unmounts. The component's `ref` stays in the element props, which
// attach before `indicatorRef`, as upstream's `[forwardedRef, indicatorRef]`. `aria-hidden` is a
// string (Solid 2 renders `true` as `""`).
import { omit, onCleanup, Show, untrack, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import { usePasswordFieldRootContext } from '../root/PasswordFieldRootContext';
import { PasswordFieldToggleContext } from '../toggle/PasswordFieldToggleContext';

/**
 * Indicates whether the password is revealed or hidden.
 * Renders a `<span>` element that is hidden from assistive technology.
 *
 * Documentation: [Base UI Password Field](https://base-ui.com/react/components/password-field)
 */
export function PasswordFieldToggleIndicator(
  componentProps: PasswordFieldToggleIndicator.Props,
): JSX.Element {
  const elementProps = omit(componentProps, 'match', 'render', 'class', 'style');

  const { state: rootState } = usePasswordFieldRootContext();

  // Inside a toggle, the indicator follows the toggle's own `disabled` prop too.
  const toggleDisabled = useContext(PasswordFieldToggleContext) ?? undefined;
  const disabled = () => (toggleDisabled ? toggleDisabled() : rootState.disabled);

  // Without `match`, the indicator always renders and reflects the state through `data-revealed`.
  const rendered = () =>
    componentProps.match === undefined || (componentProps.match === 'on') === rootState.revealed;

  const { mounted, transitionStatus, setMounted } = useTransitionStatus(rendered);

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

  const state: PasswordFieldToggleIndicator.State = {
    get revealed() {
      return rootState.revealed;
    },
    get disabled() {
      return disabled();
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  // Rendered only while mounted, so a render element is never resolved for an indicator that
  // isn't shown.
  return (
    <Show when={mounted()}>
      {(_mounted) => {
        onCleanup(() => {
          indicatorRef.current = null;
        });

        return useRenderElement('span', componentProps, {
          ref: indicatorRef,
          state,
          props: [{ 'aria-hidden': 'true' }, elementProps],
          stateAttributesMapping: transitionStatusMapping,
        });
      }}
    </Show>
  );
}

export interface PasswordFieldToggleIndicatorState {
  /**
   * Whether the password is currently revealed as plain text.
   */
  revealed: boolean;
  /**
   * Whether the toggle should ignore user interaction.
   */
  disabled: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface PasswordFieldToggleIndicatorProps extends BaseUIComponentProps<
  'span',
  PasswordFieldToggleIndicatorState
> {
  /**
   * The password state the indicator renders in.
   * Use `'on'` for the icon shown while the password is revealed (the toggle is pressed), and
   * `'off'` for the icon shown while it is hidden.
   * When omitted, the indicator always renders.
   */
  match?: 'on' | 'off' | undefined;
}

export namespace PasswordFieldToggleIndicator {
  export type State = PasswordFieldToggleIndicatorState;
  export type Props = PasswordFieldToggleIndicatorProps;
}
