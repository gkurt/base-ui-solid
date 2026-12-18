import { Field, type FieldControlProps } from '../field';

export type InputProps = FieldControlProps;

/** A native input element that automatically works with Field. Renders an `<input>`. */
export function Input(props: InputProps) {
  return Field.Control(props);
}
