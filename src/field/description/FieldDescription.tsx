// Port of packages/react/src/field/description/FieldDescription.tsx
// Solid: the id and state are live (accessor and getter object); `ref` is a prop.
// Solid-only: without a `render` prop the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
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
  const defaultId = useBaseUiId(() => componentProps.id);
  const id = () => resolveRenderedId(componentProps, defaultId()) || undefined;

  const fieldRootContext = useFieldRootContext(false);
  const fieldItemContext = useFieldItemContext();

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: FieldDescriptionState = {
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

  useFieldMessageId(id);

  const otherKeys = getOtherPropKeys(componentProps, DESCRIPTION_DIRECT_PROPS);
  if (
    otherKeys === undefined ||
    !isStatic(componentProps, 'render') ||
    untrack(() => componentProps.render) !== undefined
  ) {
    const elementProps = omit(componentProps, 'render', 'id', 'class', 'style');

    return useRenderElement('p', componentProps, {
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
  }

  const ref = useMergedRefs<HTMLParagraphElement>(
    untrack(() => componentProps.ref) as any,
    undefined,
  );
  const element = (
    <p
      id={id()}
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
    >
      {componentProps.children}
    </p>
  ) as HTMLParagraphElement;
  spreadOtherProps(element, componentProps, otherKeys, DESCRIPTION_DIRECT_PROPS);
  return element;
}

const DESCRIPTION_DIRECT_PROPS = createDirectProps(
  ['render', 'id', 'class', 'style', 'ref', 'children'],
  [
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
  ],
);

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
