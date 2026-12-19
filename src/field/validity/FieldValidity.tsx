// Port of packages/react/src/field/validity/FieldValidity.tsx
// Solid: `children` receives a state object with getters (read its fields where they are used);
// upstream memoizes the object to keep its identity stable, here it is built once.
import { createMemo } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { getCombinedFieldValidityData } from '../utils/getCombinedFieldValidityData';
import type { FieldValidityData } from '../root/FieldRoot';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';

/**
 * Used to display a custom message based on the field's validity.
 * Requires `children` to be a function that accepts field validity state as an argument.
 *
 * Documentation: [Base UI Field](https://base-ui.com/react/components/field)
 */
export function FieldValidity(props: FieldValidity.Props): JSX.Element {
  const fieldRootContext = useFieldRootContext(false);

  const combinedFieldValidityData = createMemo(() =>
    getCombinedFieldValidityData(fieldRootContext.validityData, fieldRootContext.invalid),
  );
  const isInvalid = () => combinedFieldValidityData().state.valid === false;
  const { transitionStatus } = useTransitionStatus(isInvalid);

  // `fieldValidityState` is handed straight to a public render prop, so its identity is observable:
  // consumers can pass it to a memoized child. Keep it stable across unrelated field-state changes
  // (focus, dirty, filled) so those children don't rerender when the validity itself is unchanged.
  const fieldValidityState: FieldValidityState = {
    get state() {
      return combinedFieldValidityData().state;
    },
    get error() {
      return combinedFieldValidityData().error;
    },
    get errors() {
      return combinedFieldValidityData().errors;
    },
    get value() {
      return combinedFieldValidityData().value;
    },
    get initialValue() {
      return combinedFieldValidityData().initialValue;
    },
    get validity() {
      return combinedFieldValidityData().state;
    },
    get transitionStatus() {
      return transitionStatus();
    },
  } as FieldValidityState;

  return <>{props.children(fieldValidityState)}</>;
}

export interface FieldValidityState extends Omit<FieldValidityData, 'state'> {
  /**
   * The validity state.
   */
  validity: FieldValidityData['state'];
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface FieldValidityProps {
  /**
   * A function that accepts the field validity state as an argument.
   *
   * ```jsx
   * <Field.Validity>
   *   {(validity) => {
   *     return <div>...</div>
   *   }}
   * </Field.Validity>
   * ```
   */
  children: (state: FieldValidityState) => JSX.Element;
}

export namespace FieldValidity {
  export type State = FieldValidityState;
  export type Props = FieldValidityProps;
}
