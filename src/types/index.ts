// Port of packages/react/src/types/index.ts
// Solid: events are native DOM events; elements are JSX.Element.
import type { JSX } from '@solidjs/web';

export type {
  BaseUIChangeEventDetails,
  BaseUIGenericEventDetails,
} from '../internals/createBaseUIEventDetails';

export type HTMLProps<T = any> = JSX.HTMLAttributes<T> & {
  ref?: ((el: T) => void) | { current: T | null } | undefined;
};

/**
 * Shape of the render prop: a function that takes props to be spread on the element and component's state and returns an element.
 *
 * @template Props Props to be spread on the rendered element.
 * @template State Component's internal state.
 */
export type ComponentRenderFn<Props, State> = (props: Props, state: State) => JSX.Element;

export type BaseUIEvent<E extends Event> = E & {
  preventBaseUIHandler: () => void;
  readonly baseUIHandlerPrevented?: boolean | undefined;
};
