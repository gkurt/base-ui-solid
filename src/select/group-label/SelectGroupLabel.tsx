// Port of packages/react/src/select/group-label/SelectGroupLabel.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. Without a
// `render` prop, the element is rendered with its attributes bound directly (Solid-only, see
// `CheckboxRoot`).
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRegisteredLabelId } from '../../utils/useRegisteredLabelId';
import { useSelectGroupContext } from '../group/SelectGroupContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { EMPTY_OBJECT, NOOP } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
} from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';

/**
 * An accessible label that is automatically associated with its parent group.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectGroupLabel(componentProps: SelectGroupLabel.Props): JSX.Element {
  const { setLabelId } = useSelectGroupContext();

  const id = useRegisteredLabelId(componentProps, setLabelId);

  const otherKeys = getOtherPropKeys(componentProps, GROUP_LABEL_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isDefaultRender(componentProps)
  ) {
    const ref = useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, null);
    const element = (
      <div
        id={id()}
        aria-hidden="true"
        class={resolveClassName(componentProps.class as any, EMPTY_OBJECT)}
        style={resolveStyle(componentProps.style as any, EMPTY_OBJECT)}
        ref={ref ?? NOOP}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys, GROUP_LABEL_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style', 'id');
  return useRenderElement('div', componentProps, {
    props: [
      {
        get id() {
          return id();
        },
        'aria-hidden': 'true',
      },
      elementProps,
    ],
  });
}

const GROUP_LABEL_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'id', 'ref', 'children'],
  ['aria-hidden'],
);

export interface SelectGroupLabelState {}

export interface SelectGroupLabelProps extends BaseUIComponentProps<'div', SelectGroupLabelState> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | false | undefined;
}

export namespace SelectGroupLabel {
  export type State = SelectGroupLabelState;
  export type Props = SelectGroupLabelProps;
}
