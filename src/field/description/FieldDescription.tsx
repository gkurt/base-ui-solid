// Port of packages/react/src/field/description/FieldDescription.tsx
// Solid: the id and state are live (accessor and getter object); `ref` is a prop.
import { merge, omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { FieldRootState } from '../root/FieldRoot';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import type { BaseUIComponentProps } from '../../internals/types';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { resolveRenderedId } from '../../internals/resolveRenderedId';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFieldItemContext } from '../item/FieldItemContext';
import { useFieldMessageId } from '../utils/useFieldMessageId';

/**
 * A paragraph with additional information about the field.
 * Renders a `<p>` element.
 *
 * Documentation: [Base UI Field](https://base-ui.com/react/components/field)
 */
export function FieldDescription(componentProps: FieldDescription.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'id', 'class', 'style');

  const defaultId = useBaseUiId(() => componentProps.id);
  const id = () => resolveRenderedId(componentProps, defaultId()) || undefined;

  const fieldRootContext = useFieldRootContext(false);
  const fieldItemContext = useFieldItemContext();

  const state: FieldDescriptionState = merge(fieldRootContext.state, {
    get disabled() {
      return fieldRootContext.disabled || fieldItemContext.disabled;
    },
  }) as FieldDescriptionState;

  useFieldMessageId(id);

  const element = useRenderElement('p', componentProps, {
    state,
    props: [
      {
        get id() {
          return id();
        },
      },
      elementProps,
    ],
    stateAttributesMapping: fieldValidityMapping,
  });

  return element;
}

export interface FieldDescriptionState extends FieldRootState {}

export interface FieldDescriptionProps extends BaseUIComponentProps<'p', FieldDescriptionState> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | undefined;
}

export namespace FieldDescription {
  export type State = FieldDescriptionState;
  export type Props = FieldDescriptionProps;
}
