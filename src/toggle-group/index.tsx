import {
  createChangeEventDetails,
  createComposite,
  createControllableSignal,
  renderElement,
  REASONS,
  useDirection,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
  type Orientation,
} from '../utils';
import { ToggleGroupContext, type ToggleGroupContextValue } from './context';

export * from './context';

export interface ToggleGroupState {
  disabled: boolean;
  multiple: boolean;
  orientation: Orientation;
}

export interface ToggleGroupProps extends BaseUIComponentProps<'div', ToggleGroupState> {
  value?: readonly string[];
  defaultValue?: readonly string[];
  onValueChange?: (value: string[], details: BaseUIChangeEventDetails) => void;
  disabled?: boolean;
  /** When false (default) at most one toggle can be pressed. */
  multiple?: boolean;
  orientation?: Orientation;
  loopFocus?: boolean;
}

/** Provides shared state to a series of toggle buttons. Renders a `<div>`. */
export function ToggleGroup(props: ToggleGroupProps) {
  const direction = useDirection();
  const [value, setValue] = createControllableSignal<readonly string[]>({
    value: () => props.value,
    defaultValue: () => props.defaultValue ?? [],
  });
  const composite = (createComposite({
    orientation: () => props.orientation ?? 'horizontal',
    loop: () => props.loopFocus ?? true,
    direction,
  }));

  const ctx: ToggleGroupContextValue = {
    value,
    disabled: () => !!props.disabled,
    composite,
    toggle(item, pressed, event) {
      const current = value();
      let next: string[];
      if (props.multiple) next = pressed ? [...current, item] : current.filter((v) => v !== item);
      else next = pressed ? [item] : [];
      const details = createChangeEventDetails(REASONS.none, event);
      props.onValueChange?.(next, details);
      if (!details.isCanceled) setValue(next);
    },
  };

  const state: ToggleGroupState = {
    get disabled() {
      return !!props.disabled;
    },
    get multiple() {
      return !!props.multiple;
    },
    get orientation() {
      return props.orientation ?? 'horizontal';
    },
  };

  return (
    <ToggleGroupContext value={ctx}>
      {renderElement({
        tag: 'div',
        props,
        state,
        omit: ['value', 'defaultValue', 'onValueChange', 'disabled', 'multiple', 'orientation', 'loopFocus'],
        internal: {
          role: 'group',
          onKeyDown: composite.onKeyDown,
        },
      })}
    </ToggleGroupContext>
  );
}
