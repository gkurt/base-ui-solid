// Port of packages/react/src/password-field/toggle/PasswordFieldToggle.tsx
// Solid: props and the root state are read lazily; `ref` is a prop (kept in the element props, so
// it attaches before `buttonRef`, as upstream's `[forwardedRef, buttonRef]`). `event.nativeEvent`
// reads become `event`; `aria-pressed` is a string (Solid 2 renders `true` as `""`).
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { activeElement } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useButton } from '../../internals/use-button/useButton';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, NativeButtonProps } from '../../internals/types';
import { REASONS } from '../../internals/reasons';
import { usePasswordFieldRootContext } from '../root/PasswordFieldRootContext';
import { PasswordFieldToggleContext } from './PasswordFieldToggleContext';

/**
 * A button that toggles the password's visibility.
 * Renders a `<button>` element.
 * Label it with `aria-label` or text outside the indicator, which is hidden from assistive
 * technology.
 * Its pressed state is announced to screen readers, so don't change the label when it's pressed.
 *
 * Documentation: [Base UI Password Field](https://base-ui.com/react/components/password-field)
 */
export function PasswordFieldToggle(componentProps: PasswordFieldToggle.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'disabled',
    'nativeButton',
    'render',
    'class',
    'style',
  );

  const rootContext = usePasswordFieldRootContext();
  const { state: rootState, requestRevealed, inputRef } = rootContext;

  const nativeButton = () => componentProps.nativeButton ?? true;
  const disabled = () => rootState.disabled || (componentProps.disabled ?? false);

  const { getButtonProps, buttonRef } = useButton({
    get disabled() {
      return disabled();
    },
    get native() {
      return nativeButton();
    },
  });

  const state: PasswordFieldToggle.State = {
    get revealed() {
      return rootState.revealed;
    },
    get disabled() {
      return disabled();
    },
  };

  // `type` isn't part of the props, and a spread or untyped one is overridden too, so the
  // toggle doesn't submit a form.
  const typeProps = createLiveProps(() =>
    nativeButton() ? { type: 'button' as const } : {},
  );

  return (
    <PasswordFieldToggleContext value={disabled}>
      {useRenderElement<PasswordFieldToggle.State, HTMLElement, 'button'>('button', componentProps, {
        ref: buttonRef,
        state,
        props: [
          {
            // A toggle button: `aria-pressed` is announced reliably on change, unlike a swapped
            // `aria-label` (which VoiceOver in particular often fails to re-announce).
            get 'aria-pressed'() {
              return rootState.revealed ? 'true' : 'false';
            },
            get 'aria-controls'() {
              return rootContext.inputId;
            },
            // A pointer press on the toggle keeps focus (and the caret) on a focused input, so the
            // user can keep typing. Keyboard activation has no `mousedown` and focuses the toggle.
            onMouseDown(event: MouseEvent) {
              const input = inputRef.current;
              if (event.button !== 0 || !input) {
                return;
              }

              if (activeElement(input) === input) {
                event.preventDefault();
              }
            },
            onClick(event: MouseEvent & { currentTarget: HTMLElement }) {
              requestRevealed(REASONS.none, event, event.currentTarget);
            },
          },
          elementProps,
          getButtonProps,
          typeProps,
        ],
      })}
    </PasswordFieldToggleContext>
  );
}

export interface PasswordFieldToggleState {
  /**
   * Whether the password is currently revealed as plain text.
   */
  revealed: boolean;
  /**
   * Whether the toggle should ignore user interaction.
   */
  disabled: boolean;
}

export interface PasswordFieldToggleProps
  extends
    NativeButtonProps,
    Omit<BaseUIComponentProps<'button', PasswordFieldToggleState>, 'type'> {
  /**
   * Whether the toggle should ignore user interaction.
   * Use the `disabled` prop on `PasswordField.Root` to disable the input as well.
   * @default false
   */
  disabled?: boolean | undefined;
}

export namespace PasswordFieldToggle {
  export type State = PasswordFieldToggleState;
  export type Props = PasswordFieldToggleProps;
}
