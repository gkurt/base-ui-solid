// Port of packages/react/src/field/root/FieldRoot.tsx
// Solid: the component runs once. Props are read lazily, state lives in signals, and the state
// object and context value expose the changing fields as getters.
// Solid-only: without a `render` prop the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { createEffect, isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { signal } from '../../base-utils/signal';
import { FieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { FieldControlOwnerContext } from '../control/FieldControlOwnerContext';
import {
  DEFAULT_VALIDITY_STATE,
  fieldValidityMapping,
} from '../../internals/field-constants/constants';
import { useFieldsetRootContext } from '../../fieldset/root/FieldsetRootContext';
import type { Form } from '../../form';
import { useFormContext } from '../../internals/form-context/FormContext';
import { LabelableProvider } from '../../internals/labelable-provider';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFieldValidation } from './useFieldValidation';
import { getFormError } from '../utils/getFormError';
import { useFieldControlRegistration } from '../../internals/field-register-control/useFieldControlRegistration';
import { registerAfterHydration } from '../../utils/ssr';

type SetStateAction<T> = T | ((prev: T) => T);

/**
 * @internal
 */
function FieldRootInner(componentProps: FieldRoot.Props) {
  const formContext = useFormContext();
  const { submitCountRef } = formContext;

  const validationDebounceTime = () => componentProps.validationDebounceTime ?? 0;
  const validationMode = () => componentProps.validationMode ?? formContext.validationMode;
  const disabledProp = () => componentProps.disabled ?? false;

  const fieldsetContext = useFieldsetRootContext(true);
  const disabledFieldset = () => fieldsetContext?.disabled;

  // Solid: reads the latest `validate` prop when called (upstream: `useStableCallback`).
  const validate: NonNullable<FieldRoot.Props['validate']> = (value, formValues) =>
    (untrack(() => componentProps.validate) || (() => null))(value, formValues);

  const disabled = () => disabledFieldset() || disabledProp();

  const [touchedState, setTouchedUnwrapped] = signal(false);
  const [dirtyState, setDirtyUnwrapped] = signal(false);
  const [filledState, setFilled] = signal(false);
  // Solid: a control may provide its filled state as a source (see `registerFilledSource` in
  // `FieldRootContext`); it wins over the pushed state while registered.
  const [filledSource, setFilledSource] = signal<(() => boolean) | undefined>(undefined);
  const filled = () => {
    const source = filledSource();
    return source ? source() : filledState();
  };
  const registerFilledSource = (source: () => boolean) =>
    registerAfterHydration(() => {
      setFilledSource(() => source);
      return () => {
        if (untrack(filledSource) === source) {
          setFilledSource(undefined);
        }
      };
    });
  const [focused, setFocused] = signal(false);
  const focusOwnerRef = { current: undefined as unknown };

  const dirty = () => componentProps.dirty ?? dirtyState();
  const touched = () => componentProps.touched ?? touchedState();

  // Solid: seeded once from the initial value, as `React.useRef(dirty)`.
  const markedDirtyRef = { current: untrack(dirty) };
  const registeredFieldIdRef = { current: undefined as string | undefined };
  const [registeredFieldName, setRegisteredFieldName] = signal<string>();
  const effectiveName = () => componentProps.name ?? registeredFieldName();

  createEffect(
    () => componentProps.dirty,
    (dirtyProp) => {
      if (dirtyProp !== undefined) {
        markedDirtyRef.current = dirtyProp;
      }
    },
  );

  // Solid: setters run from event handlers and effect callbacks, so props are read untracked.
  const setDirty = (value: SetStateAction<boolean>) => {
    if (untrack(() => componentProps.dirty) !== undefined) {
      return;
    }

    if (value) {
      markedDirtyRef.current = true;
    }
    setDirtyUnwrapped(value);
  };

  const setTouched = (value: SetStateAction<boolean>) => {
    if (untrack(() => componentProps.touched) !== undefined) {
      return;
    }
    setTouchedUnwrapped(value);
  };

  const shouldValidateOnChange = () => {
    const mode = untrack(validationMode);
    return mode === 'onChange' || (mode === 'onSubmit' && submitCountRef.current > 0);
  };

  const invalid = () =>
    componentProps.invalid === true || !!getFormError(formContext.errors, effectiveName());

  const [validityData, setValidityData] = signal<FieldValidityData>({
    state: DEFAULT_VALIDITY_STATE,
    error: '',
    errors: [],
    value: null,
    initialValue: null,
  });

  // App-controlled invalidity (the `invalid` prop and `<Form>` errors) keeps the field marked
  // invalid even while disabled. Only computed validity (native constraints and `validate`)
  // is suppressed when disabled, matching `:disabled` not participating in constraint validation.
  const valid = () => !invalid() && (disabled() ? null : validityData().state.valid);

  const state: FieldRootState = {
    get disabled() {
      return disabled();
    },
    get touched() {
      return touched();
    },
    get dirty() {
      return dirty();
    },
    get valid() {
      return valid();
    },
    get filled() {
      return filled();
    },
    get focused() {
      return focused();
    },
  };

  const validation = useFieldValidation({
    setValidityData,
    validate,
    get validityData() {
      return validityData();
    },
    get validationDebounceTime() {
      return validationDebounceTime();
    },
    get invalid() {
      return invalid();
    },
    markedDirtyRef,
    state,
    shouldValidateOnChange,
    get validationMode() {
      return validationMode();
    },
    registeredFieldIdRef,
  });

  const [validateFieldControl, registerFieldControl] = useFieldControlRegistration({
    change: validation.change,
    commit: validation.commit,
    get invalid() {
      return invalid();
    },
    markedDirtyRef,
    get name() {
      return componentProps.name;
    },
    setRegisteredFieldName,
    registeredFieldIdRef,
    setValidityData,
    get validityData() {
      return validityData();
    },
  });

  // `React.useImperativeHandle`: assign the actions while `actionsRef` is set.
  createEffect(
    () => componentProps.actionsRef,
    (actionsRef) => {
      if (!actionsRef) {
        return undefined;
      }
      actionsRef.current = { validate: validateFieldControl };
      return () => {
        actionsRef.current = null;
      };
    },
  );

  const contextValue: FieldRootContext = {
    get invalid() {
      return invalid();
    },
    get name() {
      return effectiveName();
    },
    get validityData() {
      return validityData();
    },
    setValidityData,
    get disabled() {
      return disabled();
    },
    setTouched,
    setDirty,
    setFilled,
    registerFilledSource,
    setFocused,
    focusOwnerRef,
    get validationMode() {
      return validationMode();
    },
    shouldValidateOnChange,
    state,
    registerFieldControl,
    validation,
  };

  const otherKeys = getOtherPropKeys(componentProps, ROOT_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  // Solid: the element is rendered inside the providers so its children resolve them.
  const renderElement = () =>
    untrack(() => {
      if (!fastPath) {
        const elementProps = omit(
          componentProps,
          'render',
          'class',
          'validate',
          'validationDebounceTime',
          'validationMode',
          'name',
          'disabled',
          'invalid',
          'dirty',
          'touched',
          'actionsRef',
          'style',
        );

        return useRenderElement('div', componentProps, {
          state,
          props: elementProps,
          stateAttributesMapping: fieldValidityMapping,
        });
      }

      const ref = useMergedRefs<HTMLDivElement>(
        untrack(() => componentProps.ref) as any,
        undefined,
      );
      const element = (
        <div
          data-disabled={state.disabled ? '' : undefined}
          data-touched={state.touched ? '' : undefined}
          data-dirty={state.dirty ? '' : undefined}
          data-valid={state.valid === true ? '' : undefined}
          data-invalid={state.valid === false ? '' : undefined}
          data-filled={state.filled ? '' : undefined}
          data-focused={state.focused ? '' : undefined}
          class={resolveClassName(componentProps.class as any, state)}
          style={resolveStyle(componentProps.style as any, state)}
          ref={ref ?? undefined}
        >
          {componentProps.children}
        </div>
      ) as HTMLDivElement;
      spreadOtherProps(element, componentProps, otherKeys!, ROOT_DIRECT_PROPS);
      return element;
    });

  return (
    <FieldRootContext value={contextValue}>
      {/* A nested field's controls register with it, not with a control that owns an outer one. */}
      <FieldControlOwnerContext value={null}>{renderElement()}</FieldControlOwnerContext>
    </FieldRootContext>
  );
}

/**
 * Groups all parts of the field.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Field](https://base-ui.com/react/components/field)
 */
export function FieldRoot(componentProps: FieldRoot.Props): JSX.Element {
  return (
    <LabelableProvider>
      <FieldRootInner {...componentProps} />
    </LabelableProvider>
  );
}

const ROOT_DIRECT_PROPS = createDirectProps(
  // The props the root reads itself.
  [
    'render',
    'class',
    'validate',
    'validationDebounceTime',
    'validationMode',
    'name',
    'disabled',
    'invalid',
    'dirty',
    'touched',
    'actionsRef',
    'style',
    'ref',
    'children',
  ],
  // The state attributes the root binds itself.
  [
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
  ],
);

export interface FieldValidityData {
  state: {
    badInput: boolean;
    customError: boolean;
    patternMismatch: boolean;
    rangeOverflow: boolean;
    rangeUnderflow: boolean;
    stepMismatch: boolean;
    tooLong: boolean;
    tooShort: boolean;
    typeMismatch: boolean;
    valueMissing: boolean;
    valid: boolean | null;
  };
  error: string;
  errors: string[];
  value: unknown;
  initialValue: unknown;
}

export interface FieldRootActions {
  validate: () => void;
}

export interface FieldRootState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the field has been touched.
   */
  touched: boolean;
  /**
   * Whether the field value has changed from its initial value.
   */
  dirty: boolean;
  /**
   * Whether the field is valid.
   */
  valid: boolean | null;
  /**
   * Whether the field has a value.
   */
  filled: boolean;
  /**
   * Whether the field is focused.
   */
  focused: boolean;
}

export interface FieldRootProps extends BaseUIComponentProps<'div', FieldRootState> {
  /**
   * Whether the component should ignore user interaction.
   * Takes precedence over the `disabled` prop on the `<Field.Control>` component.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Identifies the field when a form is submitted.
   * Takes precedence over the `name` prop on the `<Field.Control>` component.
   */
  name?: string | undefined;
  /**
   * A function for custom validation. Return a string or an array of strings with
   * the error message(s) if the value is invalid. Returning nothing, `null`, an empty
   * string, or an empty array means the value is valid.
   * Asynchronous functions are supported, but they do not prevent form submission
   * when using `validationMode="onSubmit"`.
   */
  validate?:
    | ((
        value: unknown,
        formValues: Form.Values,
      ) => string | string[] | null | void | Promise<string | string[] | null | void>)
    | undefined;
  /**
   * Determines when the field should be validated.
   * This takes precedence over the `validationMode` prop on `<Form>`.
   *
   * - `onSubmit`: triggers validation when the form is submitted, and re-validates on change after submission.
   * - `onBlur`: triggers validation when the control loses focus.
   * - `onChange`: triggers validation on every change to the control value.
   *
   * @default 'onSubmit'
   */
  validationMode?: Form.ValidationMode | undefined;
  /**
   * How long to wait between `validate` callbacks if
   * `validationMode="onChange"` is used. Specified in milliseconds.
   * @default 0
   */
  validationDebounceTime?: number | undefined;
  /**
   * Whether the field is invalid.
   * Useful when the field state is controlled by an external library.
   */
  invalid?: boolean | undefined;
  /**
   * Whether the field's value has been changed from its initial value.
   * Useful when the field state is controlled by an external library.
   */
  dirty?: boolean | undefined;
  /**
   * Whether the field has been touched.
   * Useful when the field state is controlled by an external library.
   */
  touched?: boolean | undefined;
  /**
   * A ref to imperative actions.
   * - `validate`: Validates the field when called.
   */
  actionsRef?: { current: FieldRoot.Actions | null } | undefined;
}

export namespace FieldRoot {
  export type State = FieldRootState;
  export type Props = FieldRootProps;
  export type Actions = FieldRootActions;
}
