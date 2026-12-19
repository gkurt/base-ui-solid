// Port of packages/react/src/combobox/value/ComboboxValue.tsx
// Solid: the children are a reactive expression, and the `hasNullItemLabel` selector, whose
// argument changes, is read through `store.select`.
import type { JSX } from '@solidjs/web';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import { resolveMultipleLabels, resolveSelectedLabel } from '../../internals/resolveValueLabel';

/**
 * The current value of the combobox.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxValue(props: ComboboxValue.Props): JSX.Element {
  const store = useComboboxRootContext();

  const itemToStringLabel = store.useState('itemToStringLabel');
  const selectedValue = store.useState('selectedValue');
  const items = store.useState('items');
  const selectionMode = store.useState('selectionMode');
  const hasSelectedValue = store.useState('hasSelectedValue');

  const children = () => {
    const childrenProp = props.children;
    const placeholder = props.placeholder;
    const multiple = selectionMode() === 'multiple';
    const currentSelectedValue = selectedValue();

    const shouldCheckNullItemLabel =
      !hasSelectedValue() && placeholder != null && childrenProp == null;
    const hasNullLabel = store.select('hasNullItemLabel', shouldCheckNullItemLabel);

    if (typeof childrenProp === 'function') {
      return childrenProp(currentSelectedValue);
    }
    if (childrenProp != null) {
      return childrenProp;
    }
    if (!hasSelectedValue() && placeholder != null && !hasNullLabel) {
      return placeholder;
    }
    if (multiple && Array.isArray(currentSelectedValue)) {
      return resolveMultipleLabels(currentSelectedValue, items(), itemToStringLabel());
    }
    return resolveSelectedLabel(currentSelectedValue, items(), itemToStringLabel());
  };

  return <>{children()}</>;
}

export interface ComboboxValueState {}

export interface ComboboxValueProps {
  /**
   * Accepts a function that returns a `ReactNode` to format the selected value.
   * Treat the value as read-only: in `multiple` mode it may be a shared frozen array
   * when nothing is selected.
   */
  children?: JSX.Element | ((selectedValue: any) => JSX.Element);
  /**
   * The placeholder value to display when no value is selected.
   * This is overridden by `children` if specified, or by a null item's label in `items`.
   */
  placeholder?: JSX.Element;
}

export namespace ComboboxValue {
  export type State = ComboboxValueState;
  export type Props = ComboboxValueProps;
}
