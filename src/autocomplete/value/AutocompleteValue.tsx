// Port of packages/react/src/autocomplete/value/AutocompleteValue.tsx
// Solid: the input value context holds an accessor, and the children are a reactive expression.
import type { JSX } from '@solidjs/web';
import { useComboboxInputValueContext } from '../../combobox/root/ComboboxRootContext';

/**
 * The current value of the autocomplete.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Autocomplete](https://base-ui.com/react/components/autocomplete)
 */
export function AutocompleteValue(props: AutocompleteValue.Props): JSX.Element {
  const inputValue = useComboboxInputValueContext();

  const children = () => {
    const childrenProp = props.children;
    return typeof childrenProp === 'function'
      ? childrenProp(String(inputValue()))
      : (childrenProp ?? (inputValue() as JSX.Element));
  };

  return <>{children()}</>;
}

export interface AutocompleteValueState {}

export interface AutocompleteValueProps {
  children?: JSX.Element | ((value: string) => JSX.Element);
}

export namespace AutocompleteValue {
  export type State = AutocompleteValueState;
  export type Props = AutocompleteValueProps;
}
