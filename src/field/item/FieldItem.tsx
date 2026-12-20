// Port of packages/react/src/field/item/FieldItem.tsx
// Solid: the state and context value are getter objects; the element is rendered inside the
// providers so its children resolve them. `ref` is a prop.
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
import { useRenderElement } from '../../internals/useRenderElement';
import { FieldItemContext } from './FieldItemContext';
import { LabelableProvider } from '../../internals/labelable-provider';

/**
 * Groups individual items in a checkbox group or radio group with a label and description.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Field](https://base-ui.com/react/components/field)
 */
export function FieldItem(componentProps: FieldItem.Props): JSX.Element {
  const fieldRootContext = useFieldRootContext(false);

  const disabled = () => fieldRootContext.disabled || (componentProps.disabled ?? false);
  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: FieldItemState = {
    get disabled() {
      return disabled();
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

  const fieldItemContext: FieldItemContext = {
    get disabled() {
      return disabled();
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, ITEM_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  const renderElement = () =>
    untrack(() => {
      if (!fastPath) {
        return useRenderElement('div', componentProps, {
          state,
          props: omit(componentProps, 'render', 'class', 'style', 'disabled'),
          stateAttributesMapping: fieldValidityMapping,
        });
      }

      const ref = useMergedRefs<HTMLDivElement>(
        untrack(() => componentProps.ref) as any,
        undefined,
      );
      const element = (
        <div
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
        </div>
      ) as HTMLDivElement;
      spreadOtherProps(element, componentProps, otherKeys!, ITEM_DIRECT_PROPS);
      return element;
    });

  return (
    <LabelableProvider>
      <FieldItemContext value={fieldItemContext}>{renderElement()}</FieldItemContext>
    </LabelableProvider>
  );
}

const ITEM_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'disabled', 'ref', 'children'],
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

export interface FieldItemState extends FieldRootState {}

export interface FieldItemProps extends BaseUIComponentProps<'div', FieldItemState> {
  /**
   * Whether the wrapped control should ignore user interaction.
   * The `disabled` prop on `<Field.Root>` takes precedence over this.
   * @default false
   */
  disabled?: boolean | undefined;
}

export namespace FieldItem {
  export type State = FieldItemState;
  export type Props = FieldItemProps;
}
