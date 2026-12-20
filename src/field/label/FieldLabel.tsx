// Port of packages/react/src/field/label/FieldLabel.tsx
// Solid: the state is a getter object and the label props are live; `ref` is a prop.
// `nativeLabel` picks the label behavior once at setup (see `useLabel`).
// Solid-only: without a `render` prop the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { createEffect, isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { makeEventPreventable } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { error } from '../../base-utils/error';
import type { FieldRootState } from '../root/FieldRoot';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import type { BaseUIComponentProps, BaseUIEvent } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useLabel } from '../../internals/labelable-provider/useLabel';
import { useFieldItemContext } from '../item/FieldItemContext';

/**
 * An accessible label that is automatically associated with the field control.
 * Renders a `<label>` element.
 *
 * Documentation: [Base UI Field](https://base-ui.com/react/components/field)
 */
export function FieldLabel(componentProps: FieldLabel.Props): JSX.Element {
  const nativeLabel = () => componentProps.nativeLabel ?? true;

  const fieldRootContext = useFieldRootContext(false);
  const fieldItemContext = useFieldItemContext();

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: FieldLabelState = {
    get disabled() {
      return (fieldRootContext.disabled || fieldItemContext.disabled) as boolean;
    },
    get touched() {
      return fieldState.touched;
    },
    get dirty() {
      return fieldState.dirty;
    },
    get valid() {
      return fieldState.valid;
    },
    get filled() {
      return fieldState.filled;
    },
    get focused() {
      return fieldState.focused;
    },
  };

  const labelRef = { current: null as HTMLElement | null };
  const labelProps = useLabel({
    get id() {
      return componentProps.id;
    },
    get render() {
      return componentProps.render;
    },
    get native() {
      return nativeLabel();
    },
  });

  if (process.env.NODE_ENV !== 'production') {
    createEffect(nativeLabel, (isNativeLabel) => {
      if (!labelRef.current) {
        return;
      }

      const isLabelTag = labelRef.current.tagName === 'LABEL';

      if (isNativeLabel ? !isLabelTag : isLabelTag) {
        const message = isNativeLabel
          ? '<Field.Label> expected a <label> element because the `nativeLabel` prop is true. ' +
            'Rendering a non-<label> disables native label association, so `htmlFor` will not ' +
            'work. Use a real <label> in the `render` prop, or set `nativeLabel` to `false`.'
          : '<Field.Label> expected a non-<label> element because the `nativeLabel` prop is false. ' +
            'Rendering a <label> assumes native label behavior while Base UI treats it as ' +
            'non-native, which can cause unexpected pointer behavior. Use a non-<label> in the ' +
            '`render` prop, or set `nativeLabel` to `true`.';
        // React-only: SafeReact.captureOwnerStack
        error(message);
      }
    });
  }

  const setLabelRef = (el: HTMLElement) => {
    labelRef.current = el;
  };

  const otherKeys = getOtherPropKeys(componentProps, LABEL_DIRECT_PROPS);
  if (
    otherKeys === undefined ||
    !isStatic(componentProps, 'render') ||
    untrack(() => componentProps.render) !== undefined
  ) {
    const elementProps = omit(componentProps, 'render', 'class', 'style', 'id', 'nativeLabel');

    return useRenderElement('label', componentProps, {
      ref: setLabelRef,
      state,
      props: [labelProps, elementProps],
      stateAttributesMapping: fieldValidityMapping,
    });
  }

  const userProps = componentProps as Record<string, any>;
  // The user's handler runs first and can skip the label's with `preventBaseUIHandler()`, as
  // `mergeProps` chains them.
  const chained = (key: 'onClick' | 'onMouseDown' | 'onPointerDown') => {
    const internal = labelProps[key] as ((event: Event) => void) | undefined;
    return (event: BaseUIEvent<any>) => {
      makeEventPreventable(event);
      userProps[key]?.(event);
      if (internal && !event.baseUIHandlerPrevented) {
        internal(event);
      }
    };
  };
  const ref = useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, setLabelRef);

  const element = (
    <label
      id={labelProps.id}
      for={labelProps.for}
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
      onClick={chained('onClick')}
      onMouseDown={chained('onMouseDown')}
      onPointerDown={chained('onPointerDown')}
    >
      {componentProps.children}
    </label>
  ) as HTMLLabelElement;
  spreadOtherProps(element, componentProps, otherKeys, LABEL_DIRECT_PROPS);
  return element;
}

const LABEL_DIRECT_PROPS = createDirectProps(
  // The props the label reads itself.
  [
    'render',
    'class',
    'style',
    'id',
    'nativeLabel',
    'ref',
    'children',
    // Chained with the label's handlers, as the merged path does.
    'onClick',
    'onMouseDown',
    'onPointerDown',
  ],
  // The attributes the label binds itself.
  [
    'for',
    'htmlFor',
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
  ],
);

export interface FieldLabelState extends FieldRootState {}

export interface FieldLabelProps extends BaseUIComponentProps<'label', FieldLabelState> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | undefined;
  /**
   * Whether the component renders a native `<label>` element when replacing it via the `render` prop.
   * Set to `false` if the rendered element is not a label (for example, `<div>`).
   *
   * This is useful to avoid inheriting label behaviors on `<button>` controls (such as `<Select.Trigger>` and `<Combobox.Trigger>`), including avoiding `:hover` on the button when hovering the label, and preventing clicks on the label from firing on the button.
   * @default true
   */
  nativeLabel?: boolean | undefined;
}

export namespace FieldLabel {
  export type State = FieldLabelState;
  export type Props = FieldLabelProps;
}
