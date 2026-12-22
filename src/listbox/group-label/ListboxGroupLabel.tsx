// Port of packages/react/src/listbox/group-label/ListboxGroupLabel.tsx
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
  isDefaultRender,
  spreadOtherProps,
} from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { EMPTY_OBJECT, NOOP } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { useRegisteredLabelId } from '../../utils/useRegisteredLabelId';
import { useListboxGroupContext } from '../group/ListboxGroupContext';

/**
 * An accessible label that is automatically associated with its parent group.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxGroupLabel(componentProps: ListboxGroupLabel.Props): JSX.Element {
  const { setLabelId } = useListboxGroupContext();

  const id = useRegisteredLabelId(componentProps, setLabelId);

  const otherKeys = getOtherPropKeys(componentProps, GROUP_LABEL_DIRECT_PROPS);
  if (otherKeys !== undefined && isDefaultRender(componentProps)) {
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

  const elementProps = omit(componentProps, 'class', 'render', 'style', 'id');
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

export interface ListboxGroupLabelState {}

export interface ListboxGroupLabelProps extends BaseUIComponentProps<
  'div',
  ListboxGroupLabelState
> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | false | undefined;
}

export namespace ListboxGroupLabel {
  export type State = ListboxGroupLabelState;
  export type Props = ListboxGroupLabelProps;
}
