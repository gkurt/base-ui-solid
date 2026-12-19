// Port of packages/react/src/password-field/group/PasswordFieldGroup.tsx
// Solid: `ref` is a prop (kept in the element props).
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import type { PasswordFieldRoot } from '../root/PasswordFieldRoot';
import { usePasswordFieldRootContext } from '../root/PasswordFieldRootContext';

/**
 * Groups the password input and its visibility toggle.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Password Field](https://base-ui.com/react/components/password-field)
 */
export function PasswordFieldGroup(componentProps: PasswordFieldGroup.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const { state } = usePasswordFieldRootContext();

  return useRenderElement('div', componentProps, {
    state,
    props: elementProps,
    stateAttributesMapping: fieldValidityMapping,
  });
}

export interface PasswordFieldGroupState extends PasswordFieldRoot.State {}

export interface PasswordFieldGroupProps extends BaseUIComponentProps<
  'div',
  PasswordFieldGroupState
> {}

export namespace PasswordFieldGroup {
  export type State = PasswordFieldGroupState;
  export type Props = PasswordFieldGroupProps;
}
