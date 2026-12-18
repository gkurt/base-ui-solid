import { splitProps } from 'solid-js';
import { renderElement, type BaseUIComponentProps, type Orientation } from '../utils';

export interface SeparatorState {
  orientation: Orientation;
}
export interface SeparatorProps extends BaseUIComponentProps<'div', SeparatorState> {
  orientation?: Orientation;
}

/** A separator element accessible to screen readers. Renders a `<div>`. */
export function Separator(props: SeparatorProps) {
  const state: SeparatorState = {
    get orientation() {
      return props.orientation ?? 'horizontal';
    },
  };
  return renderElement({
    tag: 'div',
    props,
    state,
    omit: ['orientation'],
    internal: {
      role: 'separator',
      get 'aria-orientation'() {
        return state.orientation;
      },
    },
  });
}
