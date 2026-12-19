// Port of packages/react/src/input/Input.tsx
// Solid: `ref` is a prop, so the props are passed through as they are.
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../internals/types';
import { Field } from '../field';
import type { FieldControlState } from '../field';

/**
 * A native input element that automatically works with [Field](https://base-ui.com/react/components/field).
 * Renders an `<input>` element.
 *
 * Documentation: [Base UI Input](https://base-ui.com/react/components/input)
 */
export function Input(props: Input.Props): JSX.Element {
  return <Field.Control {...props} />;
}

export interface InputProps extends BaseUIComponentProps<'input', InputState> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | undefined;
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `''`).
   */
  disabled?: boolean | undefined;
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  name?: string | undefined;
  /**
   * Callback fired when the `value` changes. Use when controlled.
   */
  onValueChange?: ((value: string, eventDetails: Input.ChangeEventDetails) => void) | undefined;
  /**
   * The default value of the input. Use when uncontrolled.
   */
  defaultValue?: Field.Control.Props['defaultValue'] | undefined;
  /**
   * The value of the input. Use when controlled.
   */
  value?: JSX.InputHTMLAttributes<HTMLInputElement>['value'] | undefined;
}

export interface InputState extends FieldControlState {}

export type InputChangeEventReason = Field.Control.ChangeEventReason;
export type InputChangeEventDetails = Field.Control.ChangeEventDetails;

export namespace Input {
  export type Props = InputProps;
  export type State = InputState;
  export type ChangeEventReason = InputChangeEventReason;
  export type ChangeEventDetails = InputChangeEventDetails;
}
