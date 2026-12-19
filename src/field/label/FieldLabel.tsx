// Port of packages/react/src/field/label/FieldLabel.tsx
// Solid: the state is a getter object and the label props are live; `ref` is a prop.
// `nativeLabel` picks the label behavior once at setup (see `useLabel`).
import { createEffect, merge, omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { error } from '../../base-utils/error';
import type { FieldRootState } from '../root/FieldRoot';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import type { BaseUIComponentProps } from '../../internals/types';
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
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'id', 'nativeLabel');
  const nativeLabel = () => componentProps.nativeLabel ?? true;

  const fieldRootContext = useFieldRootContext(false);
  const fieldItemContext = useFieldItemContext();

  const state: FieldLabelState = merge(fieldRootContext.state, {
    get disabled() {
      return fieldRootContext.disabled || fieldItemContext.disabled;
    },
  }) as FieldLabelState;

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

  const element = useRenderElement('label', componentProps, {
    ref: (el: HTMLElement) => {
      labelRef.current = el;
    },
    state,
    props: [labelProps, elementProps],
    stateAttributesMapping: fieldValidityMapping,
  });

  return element;
}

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
