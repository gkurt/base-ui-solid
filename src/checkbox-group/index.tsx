import {
  createChangeEventDetails,
  createControllableSignal,
  renderElement,
  REASONS,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
} from '../utils';
import { useFieldControl } from '../field/context';
import { CheckboxGroupContext, type CheckboxGroupContextValue } from './context';

export interface CheckboxGroupState {
  disabled: boolean;
}

export interface CheckboxGroupProps extends BaseUIComponentProps<'div', CheckboxGroupState> {
  value?: readonly string[];
  defaultValue?: readonly string[];
  onValueChange?: (value: string[], details: BaseUIChangeEventDetails) => void;
  /** All checkbox values in the group; enables a `parent` checkbox. */
  allValues?: readonly string[];
  disabled?: boolean;
}

/** Provides shared state to a series of checkboxes. Renders a `<div>`. */
export function CheckboxGroup(props: CheckboxGroupProps) {
  const field = useFieldControl();
  const [value, setValue] = createControllableSignal<readonly string[]>({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? [],
  });
  const disabled = () => !!props.disabled || !!field?.disabled();

  const commit = (next: string[], event: Event) => {
    const details = createChangeEventDetails(REASONS.none, event);
    props.onValueChange?.(next, details);
    if (details.isCanceled) return;
    setValue(next);
    field?.markDirty(next);
  };

  const ctx: CheckboxGroupContextValue = {
    value,
    allValues: () => props.allValues,
    disabled,
    setItem(item, checked, event) {
      const current = value();
      const next = checked ? [...current.filter((v) => v !== item), item] : current.filter((v) => v !== item);
      commit(next, event);
    },
    setAll(checked, event) {
      commit(checked ? [...(props.allValues ?? [])] : [], event);
    },
  };

  const state: CheckboxGroupState = {
    get disabled() {
      return disabled();
    },
  };

  return (
    <CheckboxGroupContext value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        omit: ['value', 'defaultValue', 'onValueChange', 'allValues', 'disabled'],
        internal: {
          role: 'group',
          get 'aria-labelledby'() {
            return field?.labelId();
          },
        },
      })}
    </CheckboxGroupContext>
  );
}
