// Port of packages/react/src/filter-dropdown/empty/FilterDropdownEmpty.tsx
//
// Solid: a plain function component; `ref` stays in the element props. The conditional element
// (`enabled: visible`) renders in a `<Show>`, and the mount layout effect is `onSettled`.
import { omit, onSettled, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useStore } from '../../base-utils/store';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFilterDropdownItemContext } from '../root/FilterDropdownRootContext';
import { selectors } from '../store';
import { useInitialLiveRegionTextMutation } from '../../internals/useInitialLiveRegionTextMutation';

/**
 * @internal
 */
export function FilterDropdownEmpty(componentProps: FilterDropdownEmpty.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const { store } = useFilterDropdownItemContext();

  const isEmpty = useStore(store, selectors.isEmpty);

  // Items mounting in the same commit register in layout effects, after this first render, and
  // don't register on the server at all. Deciding once they have keeps the children from
  // mounting for a frame on every open, and the message out of server markup.
  const [ready, setReady] = signal(false);
  onSettled(() => {
    setReady(true);
  });

  const visible = () => ready() && isEmpty();

  const emptyRef = useInitialLiveRegionTextMutation<HTMLDivElement>(visible);

  return (
    <Show when={visible()}>
      {(_) =>
        useRenderElement('div', componentProps, {
          ref: emptyRef,
          props: [
            {
              role: 'status',
              'aria-live': 'polite',
              'aria-atomic': 'true',
            },
            elementProps,
          ],
        })
      }
    </Show>
  );
}

export interface FilterDropdownEmptyState {}

export interface FilterDropdownEmptyProps extends BaseUIComponentProps<
  'div',
  FilterDropdownEmptyState
> {}

export namespace FilterDropdownEmpty {
  export type Props = FilterDropdownEmptyProps;
  export type State = FilterDropdownEmptyState;
}
