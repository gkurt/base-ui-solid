// Port of packages/react/src/password-field/input/PasswordFieldInput.tsx
// Solid:
// - `ref` is a prop (kept in the element props, so it attaches first, as upstream's
//   `forwardedRef`).
// - Upstream's `handleInputRef` runs whenever a native input attaches (a ref callback with a
//   cleanup). Solid runs refs before it sets attributes and before the input is connected, so the
//   work (`attachInput`) runs in `onSettled` for the first input and in a microtask for a later
//   one; its cleanup runs on the next attach and in `onCleanup`. Deferring it also avoids writing
//   `maskedForMount`, which the input's own spread reads, from its ref
//   (`EFFECT_WRITES_OWN_SOURCE`).
// - Attribute names are Solid's: `autocomplete`, `autocapitalize`, `autocorrect`, `spellcheck`
//   (`'false'` as a string, as React renders it).
import { merge, omit, onCleanup, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { addEventListener } from '../../base-utils/addEventListener';
import { mergeCleanups } from '../../base-utils/mergeCleanups';
import { ownerDocument } from '../../base-utils/owner';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { signal } from '../../base-utils/signal';
import { isShadowRoot } from '@floating-ui/utils/dom';
import { useFieldControl } from '../../field/control/useFieldControl';
import { FieldControlOwnerContext } from '../../field/control/FieldControlOwnerContext';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import { useRenderElement } from '../../internals/useRenderElement';
import { REASONS } from '../../internals/reasons';
import { useRenderedId } from '../../internals/resolveRenderedId';
import { styleHideNativeReveal } from '../../utils/styles';
import { useCSPContext } from '../../internals/csp-context/CSPContext';
import type { BaseUIComponentProps } from '../../internals/types';
import type {
  InputChangeEventDetails,
  InputChangeEventReason,
  InputProps,
  InputState,
} from '../../input/Input';
import type { FieldControl } from '../../field/control/FieldControl';
import { usePasswordFieldRootContext } from '../root/PasswordFieldRootContext';

/**
 * The password input.
 * Renders an `<input>` element.
 * It turns `autocomplete` off while revealed, so browsers don't save the password to autofill
 * history.
 *
 * Documentation: [Base UI Password Field](https://base-ui.com/react/components/password-field)
 */
export function PasswordFieldInput(componentProps: PasswordFieldInput.Props): JSX.Element {
  const elementProps = omit(componentProps, 'id', 'render', 'class', 'style');

  const rootContext = usePasswordFieldRootContext();
  const { state: rootState, requestRevealed, setRenderedInputId, inputRef } = rootContext;

  const csp = useCSPContext();

  // An id on the input or its render element is published to the Root, so the toggle's
  // `aria-controls` follows it once mounted.
  const [id, registerIdRef] = useRenderedId(
    componentProps,
    () => rootContext.fallbackInputId,
    setRenderedInputId,
  );

  // The Root owns `disabled`, so the input and the toggle share it.
  const control = useFieldControl(
    merge(elementProps, {
      get id() {
        return id();
      },
      get disabled() {
        return rootState.disabled;
      },
    }) as FieldControl.Props,
  );

  // A field that starts revealed mounts as `type="password"` and switches to text once mounted.
  // WebKit, Blink and Gecko all remember that a field has been a password field and keep
  // treating it as one once it's revealed, so they still offer to save a password typed while it
  // shows as text. A field that starts hidden already mounts as one, so it doesn't re-render.
  // This keeps the server-rendered markup masked too.
  const [maskedForMount, setMaskedForMount] = signal(untrack(() => rootState.revealed));
  const showsText = () => rootState.revealed && !maskedForMount();

  // The input's form is read when the events fire, so a late or changed form owner is followed.
  const handleFormEvent = (event: Event) => {
    const input = inputRef.current;
    if (input && event.target === input.form) {
      requestRevealed(event.type === 'submit' ? REASONS.formSubmit : REASONS.formReset, event);
    }
  };

  // The last native input attached. Attaching the same input again must not switch its type
  // again: that clears the browser's undo history.
  const lastInputRef = { current: null as HTMLInputElement | null };
  let cleanupListeners: (() => void) | undefined;
  let settled = false;

  // Upstream's `handleInputRef`: runs whenever a native input attaches, so one rendered after the
  // Root, or later by a render element, is covered too.
  const attachInput = (input: HTMLInputElement) => {
    cleanupListeners?.();
    cleanupListeners = undefined;

    // A native input that replaces another one while revealed is created as text. Making it a
    // password field once gives it the same classification as the first one.
    if (input !== lastInputRef.current && input.type !== 'password') {
      const type = input.type;
      input.type = 'password';
      input.type = type;
    }

    lastInputRef.current = input;
    setMaskedForMount(false);

    // Capture listeners run before a form handler can stop propagation. `submit` and `reset`
    // don't leave a shadow root, so the input's shadow root is listened to as well as its
    // document, which also covers an input moved into its form after it attaches.
    const doc = ownerDocument(input);
    const rootNode = input.getRootNode();
    const targets: Array<Document | ShadowRoot> = isShadowRoot(rootNode) ? [doc, rootNode] : [doc];

    cleanupListeners = mergeCleanups(
      ...targets.flatMap((target) => [
        addEventListener(target, 'reset', handleFormEvent, true),
        addEventListener(target, 'submit', handleFormEvent, true),
      ]),
    );
  };

  // Solid: refs run before the input's attributes are set and before it is connected, so an input
  // attached during the first render is handled once mounted, and a later one (rendered by a
  // render element) in a microtask, once it is in the document.
  onSettled(() => {
    settled = true;
    const input = inputRef.current;
    if (input) {
      attachInput(input);
    }
  });

  onCleanup(() => {
    cleanupListeners?.();
    cleanupListeners = undefined;
    if (inputRef.current === lastInputRef.current) {
      inputRef.current = null;
    }
    lastInputRef.current = null;
  });

  const handleInputRef = (input: HTMLInputElement) => {
    inputRef.current = input;
    if (settled) {
      queueMicrotask(() => {
        if (inputRef.current === input && input !== lastInputRef.current) {
          attachInput(input);
        }
      });
    }
  };

  const state: PasswordFieldInput.State = merge(control.state, {
    get revealed() {
      return rootState.revealed;
    },
  }) as PasswordFieldInput.State;

  // The input owns `type`, so a spread `type` can't break switching. While revealed,
  // `autocomplete` is off, which keeps the value out of autofill history whatever the
  // submission path.
  const typeProps = createLiveProps(() =>
    showsText() ? { type: 'text', autocomplete: 'off' } : { type: 'password' },
  );

  return (
    <>
      {!csp.disableStyleElements && styleHideNativeReveal.getElement(csp.nonce)}
      {/* A Base UI Input used as the render element keeps this input as the Field's control. */}
      <FieldControlOwnerContext value={control.state}>
        {useRenderElement('input', componentProps, {
          ref: [handleInputRef, registerIdRef, control.ref as { current: HTMLInputElement | null }],
          state,
          props: [
            // Password-friendly defaults; consumer props override them.
            {
              autocomplete: 'current-password',
              autocapitalize: 'off',
              autocorrect: 'off',
              spellcheck: 'false',
            },
            ...control.props,
            // Hides the browser's own reveal button, through the style rendered above.
            { class: styleHideNativeReveal.className },
            typeProps,
          ],
          stateAttributesMapping: fieldValidityMapping,
        })}
      </FieldControlOwnerContext>
    </>
  );
}

export interface PasswordFieldInputState extends InputState {
  /**
   * Whether the password is currently revealed as plain text.
   */
  revealed: boolean;
}

export interface PasswordFieldInputProps
  extends
    Omit<InputProps, 'type' | 'disabled' | 'class' | 'style' | 'render' | 'autocomplete'>,
    Pick<BaseUIComponentProps<'input', PasswordFieldInputState>, 'class' | 'style' | 'render'> {
  /**
   * The id of the input element.
   * The toggle's `aria-controls` follows it once the input mounts. To point it at the input in
   * server-rendered markup, set `id` on `PasswordField.Root` instead. Inside a Field, the Field's
   * id is used until hydration.
   */
  id?: string | false | undefined;
  /**
   * The browser autofill hint for the input.
   * Use `'new-password'` on sign-up or change-password forms so browsers and password managers
   * offer to generate one.
   * While the password is revealed, the input renders `autocomplete="off"` instead.
   * Set it here rather than on a `render` element, whose props take precedence.
   * @default 'current-password'
   */
  autocomplete?: InputProps['autocomplete'] | undefined;
}

export type PasswordFieldInputChangeEventReason = InputChangeEventReason;
export type PasswordFieldInputChangeEventDetails = InputChangeEventDetails;

export namespace PasswordFieldInput {
  export type State = PasswordFieldInputState;
  export type Props = PasswordFieldInputProps;
  export type ChangeEventReason = PasswordFieldInputChangeEventReason;
  export type ChangeEventDetails = PasswordFieldInputChangeEventDetails;
}
