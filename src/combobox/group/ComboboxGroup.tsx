// Port of packages/react/src/combobox/group/ComboboxGroup.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The
// element renders inside the providers so its children resolve them; the group collection
// context holds an accessor of `items`.
import { omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { ComboboxGroupContext } from './ComboboxGroupContext';
import { GroupCollectionContext } from '../collection/GroupCollectionContext';
import { useComboboxRootContext } from '../root/ComboboxRootContext';

/**
 * Groups related items with the corresponding label.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxGroup(componentProps: ComboboxGroup.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'items');

  const store = useComboboxRootContext();
  const grid = store.useState('grid');

  const [labelId, setLabelId] = signal<string | undefined>(undefined);

  const renderElement = () =>
    useRenderElement('div', componentProps, {
      props: [
        {
          // `group` is not a valid owned element of `grid`, and `row` must be owned
          // by `grid`, `rowgroup`, or `treegrid`.
          get role() {
            return grid() ? 'rowgroup' : 'group';
          },
          get 'aria-labelledby'() {
            return labelId();
          },
        },
        elementProps,
      ],
    });

  const wrappedElement = () => (
    <ComboboxGroupContext value={(value) => setLabelId(value as any)}>
      {renderElement()}
    </ComboboxGroupContext>
  );

  return (
    <Show when={componentProps.items} fallback={wrappedElement()}>
      <GroupCollectionContext value={() => componentProps.items}>
        {wrappedElement()}
      </GroupCollectionContext>
    </Show>
  );
}

export interface ComboboxGroupState {}

export interface ComboboxGroupProps extends BaseUIComponentProps<'div', ComboboxGroupState> {
  /**
   * Items to be rendered within this group.
   * When provided, child `Collection` components will use these items.
   */
  items?: readonly any[] | undefined;
}

export namespace ComboboxGroup {
  export type State = ComboboxGroupState;
  export type Props = ComboboxGroupProps;
}
