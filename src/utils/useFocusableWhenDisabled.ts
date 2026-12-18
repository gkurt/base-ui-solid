// Port of packages/react/src/utils/useFocusableWhenDisabled.ts
// Solid: `parameters` fields are read lazily (pass getters). `props` is a live props object: its
// key set follows the parameters, as upstream's memoized object does, because a key that is
// present (even as `undefined`) overrides props merged before it. Native events; `tabIndex`
// is spelled `tabindex`, the attribute name Solid's JSX uses.
import { createMemo } from 'solid-js';
import { createLiveProps } from '../base-utils/createLiveProps';
import { isEventFromCurrentTarget } from './popups/element';

export function useFocusableWhenDisabled(
  parameters: UseFocusableWhenDisabledParameters,
): UseFocusableWhenDisabledReturnValue {
  const focusableWhenDisabled = () => parameters.focusableWhenDisabled;
  const disabled = () => parameters.disabled;
  const composite = () => parameters.composite ?? false;
  const disabledKeys = () => parameters.disabledKeys ?? 'all';
  const tabIndexProp = () => parameters.tabIndex ?? 0;
  const isNativeButton = () => parameters.isNativeButton;

  // The handler keeps one identity and reads the parameters when the event fires.
  // Tab always moves focus away. Some composites also handle navigation themselves.
  function onKeyDown(event: KeyboardEvent) {
    if (
      disabled() &&
      focusableWhenDisabled() &&
      event.key !== 'Tab' &&
      (disabledKeys() === 'all' || event.key === ' ' || event.key === 'Enter') &&
      isEventFromCurrentTarget(event)
    ) {
      event.preventDefault();
    }
  }

  // we can't explicitly assign `undefined` to any of these props because it
  // would otherwise prevent subsequently merged props from setting them
  const props = createMemo(() => {
    const isFocusableComposite = composite() && focusableWhenDisabled() !== false;
    const isNonFocusableComposite = composite() && focusableWhenDisabled() === false;

    const additionalProps = {
      onKeyDown,
    } as FocusableWhenDisabledProps;

    if (!composite()) {
      additionalProps.tabindex = tabIndexProp();

      if (!isNativeButton() && disabled()) {
        additionalProps.tabindex = focusableWhenDisabled() ? tabIndexProp() : -1;
      }
    }

    if (
      (isNativeButton() && (focusableWhenDisabled() || isFocusableComposite)) ||
      (!isNativeButton() && disabled())
    ) {
      additionalProps['aria-disabled'] = disabled();
    }

    if (isNativeButton() && (!focusableWhenDisabled() || isNonFocusableComposite)) {
      additionalProps.disabled = disabled();
    }

    return additionalProps;
  });

  return { props: createLiveProps(props) };
}

interface FocusableWhenDisabledProps {
  'aria-disabled'?: boolean | undefined;
  disabled?: boolean | undefined;
  onKeyDown: (event: KeyboardEvent) => void;
  tabindex: number;
}

export interface UseFocusableWhenDisabledParameters {
  /**
   * Whether the component should be focusable when disabled.
   * When `undefined`, composite items are focusable when disabled by default.
   */
  focusableWhenDisabled?: boolean | undefined;
  /** Which keys to prevent by default when the disabled item has focus. */
  disabledKeys?: 'all' | 'activation' | undefined;
  /**
   * The disabled state of the component.
   */
  disabled: boolean;
  /**
   * Whether this is a composite item or not.
   * @default false
   */
  composite?: boolean | undefined;
  /**
   * @default 0
   */
  tabIndex?: number | undefined;
  /**
   * @default true
   */
  isNativeButton: boolean;
}

export interface UseFocusableWhenDisabledReturnValue {
  props: FocusableWhenDisabledProps;
}

export interface UseFocusableWhenDisabledState {}
