// Port of packages/react/src/menu/group-label/MenuGroupLabel.tsx
//
// Solid: a plain component; `ref` stays in the element props (see PORTING.md).
// Solid-only: with no `render` prop the `<div>` is rendered with its attributes bound directly
// (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useRegisteredLabelId } from '../../utils/useRegisteredLabelId';
import { useMenuGroupRootContext } from '../group/MenuGroupContext';

/**
 * An accessible label that is automatically associated with its parent group.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuGroupLabel(componentProps: MenuGroupLabel.Props): JSX.Element {
  const setLabelId = useMenuGroupRootContext();

  const id = useRegisteredLabelId(componentProps as { id?: string | undefined }, setLabelId);

  const otherKeys = getOtherPropKeys(componentProps, GROUP_LABEL_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const state = EMPTY_OBJECT as MenuGroupLabelState;
    const element = (
      <div
        id={id()}
        aria-hidden="true"
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={useMergedRefs<HTMLDivElement>(untrack(() => (componentProps as HTMLProps).ref), null)!}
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
        'aria-hidden': true,
      },
      elementProps,
    ],
  });
}

const GROUP_LABEL_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'id', 'ref', 'children'],
  ['aria-hidden'],
);

export interface MenuGroupLabelProps extends BaseUIComponentProps<'div', MenuGroupLabelState> {}

export interface MenuGroupLabelState {}

export namespace MenuGroupLabel {
  export type Props = MenuGroupLabelProps;
  export type State = MenuGroupLabelState;
}
