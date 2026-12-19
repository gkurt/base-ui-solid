// Port of packages/react/src/listbox/item-indicator/ListboxItemIndicator.tsx
// Solid: a plain function component; the component's `ref` stays in the props passed on. The early
// `return null` becomes a `<Show>`.
import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { ItemIndicator } from '../../utils/ItemIndicator';
import { useListboxItemContext } from '../item/ListboxItemContext';

/**
 * Indicates whether the listbox item is selected.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxItemIndicator(componentProps: ListboxItemIndicator.Props): JSX.Element {
  const selected = useListboxItemContext();
  const shouldRender = () => componentProps.keepMounted || selected();

  return (
    <Show when={shouldRender()}>
      <ItemIndicator {...componentProps} selected={selected()} />
    </Show>
  );
}

export interface ListboxItemIndicatorState {
  /**
   * Whether the item is selected.
   */
  selected: boolean;
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface ListboxItemIndicatorProps extends BaseUIComponentProps<
  'span',
  ListboxItemIndicatorState
> {
  children?: JSX.Element;
  /**
   * Whether to keep the HTML element in the DOM when the item is not selected.
   * @default false
   */
  keepMounted?: boolean | undefined;
}

export namespace ListboxItemIndicator {
  export type State = ListboxItemIndicatorState;
  export type Props = ListboxItemIndicatorProps;
}
