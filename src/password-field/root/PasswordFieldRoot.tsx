// Port of packages/react/src/password-field/root/PasswordFieldRoot.tsx
// Solid: props are read lazily; the state and the context value are objects with getters, built
// once. `initialRevealed` and the pending visibility are read untracked at setup.
import { merge, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../../base-utils/useControlled';
import { signal } from '../../base-utils/signal';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { NOOP } from '../../internals/noop';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useFieldsetRootContext } from '../../fieldset/root/FieldsetRootContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { PasswordFieldRootContext } from './PasswordFieldRootContext';

/**
 * Provides the password visibility and the input's id to the other parts.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Password Field](https://base-ui.com/react/components/password-field)
 */
export function PasswordFieldRoot(props: PasswordFieldRoot.Props): JSX.Element {
  // A native `<fieldset disabled>` doesn't disable a non-native toggle, so the Fieldset's state is
  // read directly, as `Field.Root` does, for a field that isn't wrapped in one.
  const fieldsetContext = useFieldsetRootContext(true);
  const fieldRootContext = useFieldRootContext();
  const disabled = () =>
    (fieldsetContext?.disabled ?? false) ||
    (fieldRootContext.disabled ?? false) ||
    (props.disabled ?? false);

  // A Field control resolves its id as `controlId ?? id`. Inside a Field, an input without an
  // explicit id takes the Field's id, so only a standalone input needs a generated one.
  const labelableContext = useLabelableContext();
  const defaultId = useBaseUiId();
  const fallbackInputId = () =>
    props.id ?? (labelableContext.registerControlId === NOOP ? defaultId() : undefined);

  // An id on the input's render element wins, so the Input publishes it once mounted.
  const [renderedInputId, setRenderedInputId] = signal<string | undefined>(undefined);
  const inputId = () =>
    (renderedInputId() ?? labelableContext.controlId ?? fallbackInputId()) || undefined;

  const [revealed, setRevealedState] = useControlled({
    controlled: () => props.revealed,
    default: untrack(() => props.defaultRevealed ?? false),
    name: 'PasswordField',
    state: 'revealed',
  });

  const isControlled = () => props.revealed !== undefined;
  const initialRevealed = untrack(revealed);

  const inputRef = { current: null as HTMLInputElement | null };
  // Uncontrolled, the visibility that the latest accepted change leads to. A handler can toggle,
  // reset and submit in one go, before any of them renders, so each change applies to the one
  // before it.
  const pendingRevealedRef = { current: initialRevealed };

  // Submitting the owning form hides the password, and resetting it restores the initial
  // visibility. Neither has to happen before the browser reads the form, because `autocomplete`
  // and mounting as a password protect the value whatever its type is then.
  const requestRevealed = (
    reason: PasswordFieldRoot.ChangeEventReason,
    event: Event,
    trigger?: Element,
  ) => {
    const controlled = untrack(isControlled);
    const currentRevealed = controlled ? untrack(revealed) : pendingRevealedRef.current;

    let nextRevealed = !currentRevealed;
    if (reason === REASONS.formSubmit) {
      nextRevealed = false;
    } else if (reason === REASONS.formReset) {
      nextRevealed = initialRevealed;
    }

    // A controlled parent may not have applied an earlier change yet, such as a reveal in a
    // transition, so a submit or reset is always reported.
    const alwaysReported = controlled && reason !== REASONS.none;
    if (nextRevealed === currentRevealed && !alwaysReported) {
      return;
    }

    const eventDetails = createChangeEventDetails(reason, event, trigger);
    props.onRevealedChange?.(nextRevealed, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    if (!controlled) {
      pendingRevealedRef.current = nextRevealed;
    }

    setRevealedState(nextRevealed);
  };

  const state: PasswordFieldRoot.State = merge(fieldRootContext.state, {
    get disabled() {
      return disabled();
    },
    get revealed() {
      return revealed();
    },
  }) as PasswordFieldRoot.State;

  const contextValue: PasswordFieldRootContext = {
    state,
    requestRevealed,
    get inputId() {
      return inputId();
    },
    get fallbackInputId() {
      return fallbackInputId();
    },
    setRenderedInputId: (id) => setRenderedInputId(() => id),
    inputRef,
  };

  return <PasswordFieldRootContext value={contextValue}>{props.children}</PasswordFieldRootContext>;
}

export interface PasswordFieldRootState extends FieldRootState {
  /**
   * Whether the password is currently revealed as plain text.
   */
  revealed: boolean;
}

export interface PasswordFieldRootProps {
  /**
   * The id of the input element.
   */
  id?: string | undefined;
  /**
   * Whether the password is currently revealed as plain text.
   *
   * To render an uncontrolled password field, use the `defaultRevealed` prop instead.
   */
  revealed?: boolean | undefined;
  /**
   * Whether the password is initially revealed as plain text.
   *
   * To render a controlled password field, use the `revealed` prop instead.
   * @default false
   */
  defaultRevealed?: boolean | undefined;
  /**
   * Callback fired when the password visibility is requested to change.
   * Besides the toggle, submitting the owning form hides the password (`'form-submit'`), and
   * resetting it restores the initial visibility (`'form-reset'`). When `revealed` is controlled,
   * a submit or reset is reported even if the visibility already matches.
   * To submit from code, call `form.requestSubmit()`: `form.submit()` fires no `submit` event, so
   * the password stays revealed. To prevent either change, call `eventDetails.cancel()`. Calling
   * `preventDefault()` on the form's event only cancels what the browser does, such as resetting
   * the values.
   */
  onRevealedChange?:
    ((revealed: boolean, eventDetails: PasswordFieldRoot.ChangeEventDetails) => void) | undefined;
  /**
   * Whether the component should ignore user interaction.
   * Applies to both the input and the toggle.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * The parts of the password field.
   */
  children?: JSX.Element;
}

export type PasswordFieldRootChangeEventReason =
  typeof REASONS.none | typeof REASONS.formSubmit | typeof REASONS.formReset;
export type PasswordFieldRootChangeEventDetails =
  BaseUIChangeEventDetails<PasswordFieldRoot.ChangeEventReason>;

export namespace PasswordFieldRoot {
  export type State = PasswordFieldRootState;
  export type Props = PasswordFieldRootProps;
  export type ChangeEventReason = PasswordFieldRootChangeEventReason;
  export type ChangeEventDetails = PasswordFieldRootChangeEventDetails;
}
