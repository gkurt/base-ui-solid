// Port of packages/react/src/number-field/group/NumberFieldGroup.tsx
// Solid: the component's `ref` stays in its element props (no `forwardRef`).
// Solid-only: without a `render` prop the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useNumberFieldRootContext } from '../root/NumberFieldRootContext';
import type { NumberFieldRootState } from '../root/NumberFieldRoot';
import type { BaseUIComponentProps } from '../../internals/types';
import { stateAttributesMapping } from '../utils/stateAttributesMapping';
import { useRenderElement } from '../../internals/useRenderElement';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';

/**
 * Groups the input with the increment and decrement buttons.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Number Field](https://base-ui.com/react/components/number-field)
 */
export function NumberFieldGroup(componentProps: NumberFieldGroup.Props): JSX.Element {
  const { state } = useNumberFieldRootContext();

  const otherKeys = getOtherPropKeys(componentProps, GROUP_DIRECT_PROPS);
  if (
    otherKeys === undefined ||
    !isStatic(componentProps, 'render') ||
    untrack(() => componentProps.render) !== undefined
  ) {
    const elementProps = omit(componentProps, 'render', 'class', 'style');

    return useRenderElement('div', componentProps, {
      state,
      props: [{ role: 'group' }, elementProps],
      stateAttributesMapping,
    });
  }

  const ref = useMergedRefs<HTMLDivElement>(untrack(() => componentProps.ref) as any, undefined);
  const element = (
    <div
      role="group"
      data-disabled={state.disabled ? '' : undefined}
      data-readonly={state.readOnly ? '' : undefined}
      data-required={state.required ? '' : undefined}
      data-scrubbing={state.scrubbing ? '' : undefined}
      data-valid={state.valid === true ? '' : undefined}
      data-invalid={state.valid === false ? '' : undefined}
      data-touched={state.touched ? '' : undefined}
      data-dirty={state.dirty ? '' : undefined}
      data-filled={state.filled ? '' : undefined}
      data-focused={state.focused ? '' : undefined}
      class={resolveClassName(componentProps.class as any, state)}
      style={resolveStyle(componentProps.style as any, state)}
      ref={ref ?? undefined}
    >
      {componentProps.children}
    </div>
  ) as HTMLDivElement;
  spreadOtherProps(element, componentProps, otherKeys, GROUP_DIRECT_PROPS);
  return element;
}

const GROUP_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  [
    'role',
    'data-disabled',
    'data-readonly',
    'data-required',
    'data-scrubbing',
    'data-valid',
    'data-invalid',
    'data-touched',
    'data-dirty',
    'data-filled',
    'data-focused',
  ],
);

export interface NumberFieldGroupState extends NumberFieldRootState {}

export interface NumberFieldGroupProps extends BaseUIComponentProps<'div', NumberFieldGroupState> {}

export namespace NumberFieldGroup {
  export type State = NumberFieldGroupState;
  export type Props = NumberFieldGroupProps;
}
