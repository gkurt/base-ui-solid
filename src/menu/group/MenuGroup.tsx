// Port of packages/react/src/menu/group/MenuGroup.tsx
//
// Solid: a plain component; `ref` stays in the element props (see PORTING.md). The element renders
// inside the provider (see PORTING.md).
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { useMenuFilterImpl } from '../filter-root/MenuFilterContext';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { MenuGroupContext } from './MenuGroupContext';

/**
 * @internal
 */
export function MenuGroupPlain(componentProps: MenuGroup.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const [labelId, setLabelId] = signal<string | undefined>(undefined);

  return (
    <MenuGroupContext value={setLabelId}>
      {useRenderElement('div', componentProps, {
        props: [
          {
            role: 'group',
            get 'aria-labelledby'() {
              return labelId();
            },
          },
          elementProps,
        ],
      })}
    </MenuGroupContext>
  );
}

/**
 * Groups related menu items with the corresponding label.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuGroup(props: MenuGroup.Props): JSX.Element {
  const Group = useMenuFilterImpl()?.Group ?? MenuGroupPlain;
  return <Group {...props} />;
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
