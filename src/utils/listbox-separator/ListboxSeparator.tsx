// Port of packages/react/src/utils/listbox-separator/ListboxSeparator.tsx
// Solid: a plain component; `ref` is a prop and stays in `elementProps`, where useRenderElement
// applies it (upstream passes `forwardedRef` as `ref`).
import { omit } from 'solid-js';
import type { BaseUIComponentProps, Orientation } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * A visual separator between items.
 * Renders a `<div>` element.
 *
 * @internal
 */
export function ListboxSeparator(componentProps: ListboxSeparator.Props) {
  const elementProps = omit(componentProps, 'class', 'render', 'orientation', 'style');
  const orientation = () => componentProps.orientation ?? 'horizontal';

  const state: ListboxSeparatorState = {
    get orientation() {
      return orientation();
    },
  };

  return useRenderElement('div', componentProps, {
    state,
    props: [{ role: 'presentation' }, elementProps],
  });
}

export interface ListboxSeparatorProps extends BaseUIComponentProps<'div', ListboxSeparatorState> {
  /**
   * The orientation of the separator.
   * @default 'horizontal'
   */
  orientation?: Orientation | undefined;
}

export interface ListboxSeparatorState {
  /**
   * The orientation of the separator.
   */
  orientation: Orientation;
}

export namespace ListboxSeparator {
  export type Props = ListboxSeparatorProps;
  export type State = ListboxSeparatorState;
}
