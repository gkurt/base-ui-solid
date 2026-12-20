// Port of packages/react/src/select/icon/SelectIcon.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. Without a
// `render` prop, the element is rendered with its attributes bound directly (Solid-only, see
// `CheckboxRoot`).
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { NOOP } from '../../base-utils/empty';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
} from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useSelectRootContext } from '../root/SelectRootContext';
import { triggerOpenStateMapping } from '../../utils/popups/popupStateMapping';

/**
 * An icon that indicates that the trigger button opens a select popup.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectIcon(componentProps: SelectIcon.Props): JSX.Element {
  const store = useSelectRootContext();
  const open = store.useState('open');

  const state: SelectIconState = {
    get open() {
      return open();
    },
  };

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
        data-popup-open={open() ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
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
    state,
    props: [{ 'aria-hidden': 'true', children: '▼' }, elementProps],
    stateAttributesMapping: triggerOpenStateMapping,
  });
}

const ICON_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  ['aria-hidden', 'data-popup-open'],
);

export interface SelectIconState {
  /**
   * Whether the select popup is currently open.
   */
  open: boolean;
}

export interface SelectIconProps extends BaseUIComponentProps<'span', SelectIconState> {}

export namespace SelectIcon {
  export type State = SelectIconState;
  export type Props = SelectIconProps;
}
