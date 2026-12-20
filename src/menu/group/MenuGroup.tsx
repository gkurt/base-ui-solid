// Port of packages/react/src/menu/group/MenuGroup.tsx
//
// Solid: a plain component; `ref` stays in the element props (see PORTING.md). The element renders
// inside the provider (see PORTING.md).
// Solid-only: with no `render` prop the `<div>` is rendered with its attributes bound directly
// (see `utils/directProps.ts`), and `MenuGroup` passes its props on with `createComponent`, which
// keeps them the user's own object (a JSX spread would make them a merged proxy).
import { createComponent, isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useMenuFilterImpl } from '../filter-root/MenuFilterContext';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { MenuGroupContext } from './MenuGroupContext';

/**
 * @internal
 */
export function MenuGroupPlain(componentProps: MenuGroup.Props): JSX.Element {
  const [labelId, setLabelId] = signal<string | undefined>(undefined);

  const otherKeys = getOtherPropKeys(componentProps, GROUP_DIRECT_PROPS);
  const renderElement =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
      ? () => {
          const state = EMPTY_OBJECT as MenuGroupState;
          const element = (
            <div
              role="group"
              aria-labelledby={labelId()}
              class={resolveClassName(componentProps.class as any, state)}
              style={resolveStyle(componentProps.style as any, state)}
              ref={
                useMergedRefs<HTMLDivElement>(
                  untrack(() => (componentProps as HTMLProps).ref),
                  null,
                )!
              }
            >
              {componentProps.children}
            </div>
          ) as HTMLDivElement;
          spreadOtherProps(element, componentProps, otherKeys, GROUP_DIRECT_PROPS);
          return element;
        }
      : () =>
          useRenderElement('div', componentProps, {
            props: [
              {
                role: 'group',
                get 'aria-labelledby'() {
                  return labelId();
                },
              },
              omit(componentProps, 'render', 'class', 'style'),
            ],
          });

  return <MenuGroupContext value={setLabelId}>{renderElement()}</MenuGroupContext>;
}

const GROUP_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  ['role', 'aria-labelledby'],
);

/**
 * Groups related menu items with the corresponding label.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuGroup(props: MenuGroup.Props): JSX.Element {
  const Group = useMenuFilterImpl()?.Group ?? MenuGroupPlain;
  return createComponent(Group, props);
}

export interface MenuGroupProps extends BaseUIComponentProps<'div', MenuGroupState> {
  /**
   * The content of the component.
   */
  children?: JSX.Element;
}

export interface MenuGroupState {}

export namespace MenuGroup {
  export type Props = MenuGroupProps;
  export type State = MenuGroupState;
}
