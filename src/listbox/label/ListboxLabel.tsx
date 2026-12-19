// Port of packages/react/src/listbox/label/ListboxLabel.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. Upstream
// deletes a runtime `id` from the element props; here `id` is omitted.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { focusElementWithVisible, useLabel } from '../../internals/labelable-provider/useLabel';
import { getDefaultLabelId } from '../../utils/resolveAriaLabelledBy';
import { useStoreIdSetter } from '../../utils/useStoreIdSetter';
import { useListboxRootContext } from '../root/ListboxRootContext';

/**
 * An accessible label that is automatically associated with the listbox.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxLabel(componentProps: ListboxLabel.Props): JSX.Element {
  const elementProps = omit(
    componentProps as ListboxLabel.Props & { id?: string | undefined },
    'render',
    'class',
    'style',
    'id',
  );

  const store = useListboxRootContext();
  const rootId = store.useState('id');
  const defaultLabelId = () => getDefaultLabelId(rootId());

  const setLabelId = useStoreIdSetter(store, 'labelId');

  // Focus the list element directly, so a custom or changed `id` on the list can't break it.
  function focusList() {
    const listElement = store.state.listElement;
    if (listElement && !store.state.disabled) {
      focusElementWithVisible(listElement);
    }
  }

  const labelProps = useLabel({
    get id() {
      return defaultLabelId();
    },
    get render() {
      return componentProps.render;
    },
    setLabelId,
    focusControl: focusList,
    labelsFieldControl: false,
  });

  return useRenderElement('div', componentProps, {
    props: [labelProps, elementProps],
  });
}

export interface ListboxLabelState {}

export type ListboxLabelProps = Omit<BaseUIComponentProps<'div', ListboxLabelState>, 'id'>;

export namespace ListboxLabel {
  export type State = ListboxLabelState;
  export type Props = ListboxLabelProps;
}
