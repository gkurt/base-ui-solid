// Port of packages/react/src/filter-dropdown/list/FilterDropdownList.tsx
//
// Solid: a plain function component; `ref` stays in the element props. React's `onFocus` bubbles,
// so it becomes `onFocusIn`. `internalProps` is followed as a live props object. The children are wrapped in the group reset through a getter, so they
// render lazily, inside the element.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFilterDropdownRootContext } from '../root/FilterDropdownRootContext';
import { FilterDropdownGroupContext } from '../group/FilterDropdownGroupContext';
import { useRenderedId } from '../../internals/resolveRenderedId';
import { refocusOwner } from '../utils/refocusOwner';

/**
 * @internal
 */
export function FilterDropdownList(componentProps: FilterDropdownList.Props): JSX.Element {
  // `id` is resolved by `useRenderedId`.
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'id',
    'internalProps',
    'children',
  );

  const context = useFilterDropdownRootContext();

  // Set from a press until the focus it causes, which on touch arrives after the touch ends.
  const pointerPressRef = { current: false };

  const [id, registerIdRef] = useRenderedId(
    componentProps,
    () => context.defaultListId,
    context.setRenderedListId,
  );

  const defaultProps: HTMLProps = {
    // Chromium includes scrollable elements in sequential focus navigation by default.
    tabindex: -1,
    get id() {
      return id();
    },
    onFocusIn(event: FocusEvent) {
      // A press on the list's own content, such as its background, a group, or a group label,
      // focuses the list. A screen reader moving its cursor onto the list focuses it too, and
      // keeps it so its options stay reachable.
      const owner = context.focusOwnerRef.current;
      const pressed = pointerPressRef.current;
      pointerPressRef.current = false;
      if (
        pressed &&
        owner &&
        event.relatedTarget === owner &&
        getTarget(event) === event.currentTarget
      ) {
        refocusOwner(owner);
      }
    },
    onPointerMove() {
      context.setKeyboardModality(false);
    },
    onPointerDown() {
      context.setKeyboardModality(false);
      pointerPressRef.current = true;
    },
    onClick() {
      pointerPressRef.current = false;
    },
    onPointerCancel() {
      pointerPressRef.current = false;
    },
  };

  return useRenderElement('div', componentProps, {
    ref: [(element: HTMLElement) => registerIdRef(element)],
    props: [
      defaultProps,
      createLiveProps(() => componentProps.internalProps ?? EMPTY_OBJECT),
      elementProps,
      {
        // The list's groups and items belong to this root's query. A nested root's list renders
        // inside an enclosing group, which must not count them as its own members.
        get children() {
          return (
            <FilterDropdownGroupContext value={null}>
              {componentProps.children}
            </FilterDropdownGroupContext>
          );
        },
      },
    ],
  });
}

export interface FilterDropdownListState {}

export interface FilterDropdownListProps extends BaseUIComponentProps<
  'div',
  FilterDropdownListState
> {
  id?: string | false | undefined;
  /**
   * The host's own props, kept apart from the consumer's so that `class` and `style`
   * functions are resolved rather than merged as strings.
   */
  internalProps?: HTMLProps | undefined;
}

export namespace FilterDropdownList {
  export type Props = FilterDropdownListProps;
  export type State = FilterDropdownListState;
}
