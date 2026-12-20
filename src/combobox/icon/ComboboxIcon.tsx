// Port of packages/react/src/combobox/icon/ComboboxIcon.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. Without a
// `render` prop, the element is rendered with its attributes bound directly (Solid-only, see
// `CheckboxRoot`).
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
} from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { EMPTY_OBJECT, NOOP } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';

/**
 * An icon that indicates that the trigger button opens the popup.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxIcon(componentProps: ComboboxIcon.Props): JSX.Element {
  const otherKeys = getOtherPropKeys(componentProps, ICON_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isDefaultRender(componentProps)
  ) {
    const ref = useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, null);
    // A `children` prop that is present replaces the default icon, as in the merged props.
    const hasChildren = 'children' in componentProps;
    const element = (
      <span
        aria-hidden="true"
        class={resolveClassName(componentProps.class as any, EMPTY_OBJECT)}
        style={resolveStyle(componentProps.style as any, EMPTY_OBJECT)}
        ref={ref ?? NOOP}
      >
        {hasChildren ? componentProps.children : '▼'}
      </span>
    ) as HTMLSpanElement;
    spreadOtherProps(element, componentProps, otherKeys, ICON_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style');
  return useRenderElement('span', componentProps, {
    props: [
      {
        'aria-hidden': 'true',
        children: '▼',
      },
      elementProps,
    ],
  });
}

const ICON_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  ['aria-hidden'],
);

export interface ComboboxIconState {}

export interface ComboboxIconProps extends BaseUIComponentProps<'span', ComboboxIconState> {}

export namespace ComboboxIcon {
  export type State = ComboboxIconState;
  export type Props = ComboboxIconProps;
}
