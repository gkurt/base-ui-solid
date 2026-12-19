// Port of packages/react/src/select/list/SelectList.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The
// default props, whose key set follows `alignItemWithTriggerActive`, are a live props object, and
// `className` is `class`. Solid never calls refs with `null`, so the list clears `listElement` in
// `onCleanup`.
import { omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../base-utils/createLiveProps';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useSelectPositionerContext } from '../positioner/SelectPositionerContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { styleDisableScrollbar } from '../../utils/styles';
import { LIST_FUNCTIONAL_STYLES } from '../popup/utils';
import { useSelectFilterImpl } from '../filter-root/SelectFilterContext';

export function SelectListPlain(componentProps: SelectList.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const store = useSelectRootContext();
  const multiple = store.useState('multiple');
  const readOnly = store.useState('readOnly');
  const positionerContext = useSelectPositionerContext();

  const hasScrollArrows = store.useState('hasScrollArrows');
  const openMethod = store.useState('openMethod');
  const id = store.useState('id');

  const onScroll = (event: Event & { currentTarget: HTMLDivElement }) => {
    store.context.scrollHandlerRef.current?.(event.currentTarget);
  };

  const defaultProps: HTMLProps = createLiveProps(
    () =>
      ({
        id: `${id()}-list`,
        role: 'listbox',
        'aria-multiselectable': multiple() || undefined,
        'aria-readonly': readOnly() || undefined,
        onScroll,
        ...(positionerContext.alignItemWithTriggerActive && {
          style: LIST_FUNCTIONAL_STYLES,
        }),
        class:
          hasScrollArrows() && openMethod() !== 'touch'
            ? styleDisableScrollbar.className
            : undefined,
      }) as HTMLProps,
  );

  const setListElement = store.useStateSetter('listElement');

  // Solid: refs are never called with `null` (see the file header).
  let listElement: HTMLDivElement | null = null;
  onCleanup(() => {
    if (listElement && store.state.listElement === listElement) {
      setListElement(null);
    }
    listElement = null;
  });

  return useRenderElement('div', componentProps, {
    ref: [
      (node: HTMLDivElement) => {
        listElement = node;
      },
      setListElement,
    ],
    props: [defaultProps, elementProps],
  });
}

/**
 * A container for the select items.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectList(props: SelectList.Props): JSX.Element {
  const List = useSelectFilterImpl()?.List ?? SelectListPlain;
  return <List {...props} />;
}

export interface SelectListProps extends BaseUIComponentProps<'div', SelectListState> {}

export interface SelectListState {}

export namespace SelectList {
  export type Props = SelectListProps;
  export type State = SelectListState;
}
