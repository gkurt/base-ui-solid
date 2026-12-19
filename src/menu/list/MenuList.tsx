// Port of packages/react/src/menu/list/MenuList.tsx
//
// Solid: plain function components; `ref` stays in the element props. The id layout effect is a
// two-phase `createEffect`. Solid never calls refs with `null`, so the list clears `listElement`
// in `onCleanup`.
import { createEffect, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMenuFilterImpl } from '../filter-root/MenuFilterContext';
import { useMenuRootContext } from '../root/MenuRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { useBaseUiId } from '../../internals/useBaseUiId';
import type { BaseUIComponentProps } from '../../internals/types';
import { resolvePopupLabel } from '../../internals/resolvePopupLabel';

function MenuListPlain(componentProps: MenuList.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'id');

  const rootContext = useMenuRootContext();
  const { store } = rootContext;

  const activeTriggerId = store.useState('activeTriggerId');
  const activeTriggerElement = store.useState('activeTriggerElement');
  const setListElement = store.useStateSetter('listElement');

  const id = useBaseUiId(() => componentProps.id as string | undefined);

  // The trigger reads `aria-controls` off the stored element, which an id change alone leaves in
  // place, so subscribers are told to read it again. Mounting publishes the element itself.
  const renderedIdRef = { current: untrack(id) };
  createEffect(id, (nextId) => {
    if (renderedIdRef.current !== nextId) {
      renderedIdRef.current = nextId;
      store.notifyAll();
    }
  });

  // Solid: refs are never called with `null` (see the file header).
  let listElement: HTMLElement | null = null;
  onCleanup(() => {
    if (listElement && store.state.listElement === listElement) {
      setListElement(null);
    }
    listElement = null;
  });

  return useRenderElement('div', componentProps, {
    ref: [
      (element: HTMLElement) => {
        listElement = element;
        setListElement(element);
      },
    ],
    props: [
      {
        get id() {
          return id();
        },
        role: 'menu',
        // The popup focuses the list on a pointer open in place of itself.
        tabindex: -1,
        // `menu` is implicitly vertical, so only the non-default value needs to be rendered.
        get 'aria-orientation'() {
          return rootContext.orientation === 'horizontal' ? 'horizontal' : undefined;
        },
        get 'aria-labelledby'() {
          return resolvePopupLabel(
            componentProps as Parameters<typeof resolvePopupLabel>[0],
            activeTriggerElement(),
            activeTriggerId(),
          );
        },
      },
      elementProps,
    ],
  });
}

/**
 * Groups menu items so other content, such as a filter input, can share the popup.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuList(props: MenuList.Props): JSX.Element {
  const List = useMenuFilterImpl()?.List ?? MenuListPlain;
  return <List {...props} />;
}

export interface MenuListState {}

export interface MenuListProps extends BaseUIComponentProps<'div', MenuListState> {
  children?: JSX.Element;
}

export namespace MenuList {
  export type Props = MenuListProps;
  export type State = MenuListState;
}
