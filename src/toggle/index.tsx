import {
  buttonProps,
  createChangeEventDetails,
  createControllableSignal,
  renderElement,
  REASONS,
  type BaseUIChangeEventDetails,
  type BaseUIComponentProps,
} from '../utils';
import { useToggleGroupContext } from '../toggle-group/context';

export interface ToggleState {
  pressed: boolean;
  disabled: boolean;
}
export interface ToggleProps extends Omit<BaseUIComponentProps<'button', ToggleState>, 'value'> {
  pressed?: boolean;
  defaultPressed?: boolean;
  onPressedChange?: (pressed: boolean, details: BaseUIChangeEventDetails) => void;
  disabled?: boolean;
  /** Identifies the toggle inside a ToggleGroup. */
  value?: string;
  nativeButton?: boolean;
}

/** A two-state button that can be on or off. Renders a `<button>`. */
export function Toggle(props: ToggleProps) {
  const group = useToggleGroupContext();
  // Registers with the group after mount (see createComposite().item).
  const item = group?.composite.item();
  const [ownPressed, setOwnPressed] = createControllableSignal({
    value: () => props.pressed,
    defaultValue: () => props.defaultPressed ?? false,
  });
  const pressed = () => (group && props.value != null ? group.value().includes(props.value) : ownPressed());
  const disabled = () => !!props.disabled || !!group?.disabled();

  const state: ToggleState = {
    get pressed() {
      return pressed();
    },
    get disabled() {
      return disabled();
    },
  };

  const composite = group?.composite.itemProps(() => item?.el());

  return renderElement({
    tag: 'button',
    props,
    state,
    omit: ['pressed', 'defaultPressed', 'onPressedChange', 'disabled', 'value', 'nativeButton'],
    ref: item?.ref,
    internal: [
      buttonProps({ disabled, native: () => props.nativeButton !== false }),
      composite,
      {
        get 'aria-pressed'() {
          return pressed();
        },
        onClick(event: MouseEvent) {
          if (disabled()) return;
          const next = !pressed();
          const details = createChangeEventDetails(REASONS.none, event);
          props.onPressedChange?.(next, details);
          if (details.isCanceled) return;
          if (group && props.value != null) group.toggle(props.value, next, event);
          else setOwnPressed(next);
        },
      },
    ],
  });
}
