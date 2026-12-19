// Port of packages/react/src/listbox/group-label/ListboxGroupLabel.tsx
// Solid: a plain function component; the component's `ref` stays in the element props.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useRegisteredLabelId } from '../../utils/useRegisteredLabelId';
import { useListboxGroupContext } from '../group/ListboxGroupContext';

/**
 * An accessible label that is automatically associated with its parent group.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxGroupLabel(componentProps: ListboxGroupLabel.Props): JSX.Element {
  const elementProps = omit(componentProps, 'class', 'render', 'style', 'id');

  const { setLabelId } = useListboxGroupContext();

  const id = useRegisteredLabelId(componentProps, setLabelId);

  return useRenderElement('div', componentProps, {
    props: [
      {
        get id() {
          return id();
        },
        'aria-hidden': 'true',
      },
      elementProps,
    ],
  });
}

export interface ListboxGroupLabelState {}

export interface ListboxGroupLabelProps extends BaseUIComponentProps<
  'div',
  ListboxGroupLabelState
> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | undefined;
}

export namespace ListboxGroupLabel {
  export type State = ListboxGroupLabelState;
  export type Props = ListboxGroupLabelProps;
}
