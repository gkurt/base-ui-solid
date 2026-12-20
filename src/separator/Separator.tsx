// Port of packages/react/src/separator/Separator.tsx
// Solid: props are read lazily (getters); the component's `ref` stays in the element props.
// Solid-only: without a `render` prop, the element is rendered with each attribute bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { BaseUIComponentProps, Orientation } from '../internals/types';
import { useRenderElement } from '../internals/useRenderElement';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../utils/directProps';
import { useMergedRefs } from '../base-utils/useMergedRefs';
import { resolveClassName } from '../utils/resolveClassName';
import { resolveStyle } from '../utils/resolveStyle';

/**
 * A separator element accessible to screen readers.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Separator](https://base-ui.com/react/components/separator)
 */
export function Separator(componentProps: Separator.Props) {
  const orientation = () => componentProps.orientation ?? 'horizontal';

  const state: SeparatorState = {
    get orientation() {
      return orientation();
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, SEPARATOR_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const element = (
      <div
        role="separator"
        aria-orientation={orientation()}
        data-orientation={orientation()}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={useMergedRefs<HTMLDivElement>(untrack(() => componentProps.ref) as any, null)!}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys, SEPARATOR_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'class', 'render', 'orientation', 'style');

  const element = useRenderElement('div', componentProps, {
    state,
    props: [
      {
        role: 'separator',
        get 'aria-orientation'() {
          return orientation();
        },
      },
      elementProps,
    ],
  });

  return element;
}

const SEPARATOR_DIRECT_PROPS = createDirectProps(
  ['class', 'render', 'orientation', 'style', 'ref', 'children'],
  ['role', 'aria-orientation', 'data-orientation'],
);

export interface SeparatorProps extends BaseUIComponentProps<'div', SeparatorState> {
  /**
   * The orientation of the separator.
   * @default 'horizontal'
   */
  orientation?: Orientation | undefined;
}

export interface SeparatorState {
  /**
   * The orientation of the separator.
   */
  orientation: Orientation;
}

export namespace Separator {
  export type Props = SeparatorProps;
  export type State = SeparatorState;
}
