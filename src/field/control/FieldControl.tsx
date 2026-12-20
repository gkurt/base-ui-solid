// Port of packages/react/src/field/control/FieldControl.tsx
// Solid: `ref` is a prop (kept in the element props); `defaultValue` takes the Solid input type.
// Solid-only: without a `render` prop the input is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { createRenderEffect, isStatic, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { makeEventPreventable } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import type { FieldRootState } from '../root/FieldRoot';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import type { BaseUIComponentProps, BaseUIEvent } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import type { REASONS } from '../../internals/reasons';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { useFieldControl } from './useFieldControl';

/**
 * The form control to label and validate.
 * Renders an `<input>` element.
 *
 * You can omit this part and use any Base UI input component instead. For example,
 * [Input](https://base-ui.com/react/components/input), [Checkbox](https://base-ui.com/react/components/checkbox),
 * or [Select](https://base-ui.com/react/components/select), among others, will work with Field out of the box.
 *
 * Documentation: [Base UI Field](https://base-ui.com/react/components/field)
 */
export function FieldControl(componentProps: FieldControl.Props): JSX.Element {
  const fieldControl = useFieldControl(componentProps);
  const { state, ref: inputRef, control } = fieldControl;

  const otherKeys = getOtherPropKeys(componentProps, CONTROL_DIRECT_PROPS);
  if (
    control === undefined ||
    otherKeys === undefined ||
    !isStatic(componentProps, 'render') ||
    untrack(() => componentProps.render) !== undefined
  ) {
    return useRenderElement('input', componentProps, {
      ref: inputRef,
      state,
      props: fieldControl.props,
      stateAttributesMapping: fieldValidityMapping,
    });
  }

  const { validation } = useFieldRootContext();
  const userProps = componentProps as Record<string, any>;
  const controlProps = control.props as Record<string, any>;
  // The user's handler runs first and can skip the control's with `preventBaseUIHandler()`, as
  // `mergeProps` chains them.
  const chained = (key: string) => (event: BaseUIEvent<any>) => {
    makeEventPreventable(event);
    userProps[key]?.(event);
    if (!event.baseUIHandlerPrevented) {
      controlProps[key](event);
    }
  };
  // The user's `aria-describedby` and `aria-invalid` go through `getValidationProps`, which
  // combines them with the field's, as on the merged path.
  const validationProps = validation.getValidationProps(control.disabled, {
    get 'aria-describedby'() {
      return userProps['aria-describedby'];
    },
    get 'aria-invalid'() {
      return userProps['aria-invalid'];
    },
  });
  // Solid: the user's ref is attached alongside the field's input ref, as upstream does (the
  // merged path's `mergeProps` lets the user's `ref` replace `validation.inputRef`).
  const ref = useMergedRefs<HTMLInputElement>(
    validation.inputRef,
    untrack(() => componentProps.ref) as any,
    inputRef as { current: HTMLInputElement | null },
  );
  const isControlled = control.isControlled;

  const element = (
    <input
      id={control.id()}
      disabled={control.disabled()}
      name={control.name()}
      autofocus={componentProps.autofocus ?? false}
      aria-labelledby={control.props['aria-labelledby']}
      aria-describedby={validationProps['aria-describedby']}
      aria-invalid={ariaValue(validationProps['aria-invalid'])}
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
      onInput={chained('onInput')}
      onFocus={chained('onFocus')}
      onBlur={chained('onBlur')}
      onKeyDown={chained('onKeyDown')}
    />
  ) as HTMLInputElement;
  // `value` when controlled, `defaultValue` otherwise. Written as Solid's `spread` writes the
  // merged path's props: as properties, and an absent value is not written on mount.
  let currentValue: unknown;
  let currentDefaultValue: unknown;
  createRenderEffect(
    () =>
      isControlled()
        ? ([componentProps.value, undefined] as const)
        : ([undefined, componentProps.defaultValue] as const),
    ([value, defaultValue]) => {
      if (value !== currentValue) {
        element.value = (value ?? '') as string;
        currentValue = value;
      }
      if (defaultValue !== currentDefaultValue) {
        element.defaultValue = (defaultValue ?? '') as string;
        currentDefaultValue = defaultValue;
      }
    },
  );
  spreadOtherProps(element, componentProps, otherKeys, CONTROL_DIRECT_PROPS);
  return element;
}

const CONTROL_DIRECT_PROPS = createDirectProps(
  // The props the control reads itself.
  [
    'render',
    'class',
    'id',
    'name',
    'value',
    'disabled',
    'onValueChange',
    'defaultValue',
    'autofocus',
    'style',
    'ref',
    'children',
    // Merged into the bound value by `getValidationProps`.
    'aria-describedby',
    'aria-invalid',
    // Chained with the control's handlers, as the merged path does.
    'onInput',
    'onFocus',
    'onBlur',
    'onKeyDown',
  ],
  // The attributes the control binds itself.
  [
    'aria-labelledby',
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
  ],
);

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

export interface FieldControlState extends FieldRootState {}

export interface FieldControlProps extends BaseUIComponentProps<'input', FieldControlState> {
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
  onValueChange?:
    | ((value: string, eventDetails: FieldControl.ChangeEventDetails) => void)
    | undefined;
  defaultValue?: JSX.InputHTMLAttributes<HTMLInputElement>['defaultValue'] | undefined;
}

export type FieldControlChangeEventReason = typeof REASONS.none;

export type FieldControlChangeEventDetails =
  BaseUIChangeEventDetails<FieldControl.ChangeEventReason>;

export namespace FieldControl {
  export type State = FieldControlState;
  export type Props = FieldControlProps;
  export type ChangeEventReason = FieldControlChangeEventReason;
  export type ChangeEventDetails = FieldControlChangeEventDetails;
}
