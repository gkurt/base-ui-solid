// Port of packages/react/src/listbox/group/ListboxGroup.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The
// element renders inside the provider, so `Listbox.GroupLabel` resolves the context.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { ListboxGroupContext } from './ListboxGroupContext';

/**
 * Groups related listbox items with the corresponding label.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxGroup(componentProps: ListboxGroup.Props): JSX.Element {
  const elementProps = omit(componentProps, 'class', 'render', 'style');

  const [labelId, setLabelId] = signal<string | undefined>(undefined);

  const contextValue: ListboxGroupContext = {
    setLabelId: (action) => {
      setLabelId(action as any);
    },
  };

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    useRenderElement('div', componentProps, {
      props: [
        {
          role: 'group',
          get 'aria-labelledby'() {
            return labelId();
          },
        },
        elementProps,
      ],
    });

  return <ListboxGroupContext value={contextValue}>{renderElement()}</ListboxGroupContext>;
}

export interface ListboxGroupState {}

export interface ListboxGroupProps extends BaseUIComponentProps<'div', ListboxGroupState> {}

export namespace ListboxGroup {
  export type State = ListboxGroupState;
  export type Props = ListboxGroupProps;
}
