// Port of packages/react/src/menu/filter-root/MenuFilterList.tsx
//
// Solid:
// - A plain function component; `ref` stays in the props. Events are native.
// - Upstream also receives the keys of nested popups, which bubble through the React tree from
//   their portals. Solid's portaled popups don't propagate here, so that branch only sees keys
//   from popups rendered inside the list's DOM.
// - The map-change subscription is made at setup and released in `onCleanup`.
import { onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { isHTMLElement } from '@floating-ui/utils/dom';
import { ownerDocument } from '../../base-utils/owner';
import { activeElement, contains, getTarget } from '../../base-utils/shadowDom';
import { FilterDropdownList } from '../../filter-dropdown/list/FilterDropdownList';
import { mergeProps } from '../../merge-props';
import { useMenuFilterKeyDown } from './useMenuFilterKeyDown';
import { isMainOrientationKey } from '../../utils/popups/interactions/useListNavigation';
import { useMenuRootContext } from '../root/MenuRootContext';
import type { MenuList } from '../list/MenuList';
import { useCompositeListContext } from '../../internals/composite/list/CompositeListContext';
import {
  useFilterDropdownItemContext,
  useFilterDropdownRootContext,
  useFilterDropdownValueContext,
} from '../../filter-dropdown/root/FilterDropdownRootContext';
import { resolvePopupLabel } from '../../internals/resolvePopupLabel';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { moveHighlightFrom } from './moveHighlightFrom';
import { refocusOwner } from '../../filter-dropdown/utils/refocusOwner';

/**
 * The list of a filterable menu: it takes the `menu` role while the popup is a dialog holding
 * the input, and it forwards keys that land on it to the input.
 */
export function MenuFilterList(componentProps: MenuList.Props): JSX.Element {
  const rootContext = useMenuRootContext();
  const { store } = rootContext;
  const direction = useDirection();
  const filterContext = useFilterDropdownRootContext();
  const { onItemsChange, focusOwnerRef } = filterContext;
  const { listRef } = useFilterDropdownItemContext();
  const { subscribeMapChange } = useCompositeListContext();

  const value = useFilterDropdownValueContext();
  const handleInputKeyDown = useMenuFilterKeyDown(() => value() !== '');

  const handleKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
    const orientation = rootContext.orientation;
    const owner = focusOwnerRef.current;
    const target = getTarget(event) as Element;
    const ownerFocused = owner != null && activeElement(ownerDocument(owner)) === owner;
    const fromNestedPopup = !contains(event.currentTarget, target);
    // Keys the input forwards to its highlighted item arrive here while the input still holds
    // focus, and a nested popup's keys bubble through this React tree from outside the list.
    if (owner == null || ownerFocused || fromNestedPopup) {
      if (
        event.which !== 229 &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        isMainOrientationKey(event.key, orientation)
      ) {
        // Keep main-axis keys from reaching this popup's own list navigation, which lost its
        // place while the nested popup held focus. A plain submenu that closes on the key hands
        // focus back and lets it through, so move on from its trigger as a plain parent would.
        event.stopPropagation();
        const trigger = fromNestedPopup && ownerFocused ? getNestedPopupTrigger(target) : undefined;
        if (trigger) {
          moveHighlightFrom(store, trigger, event, {
            orientation,
            rtl: direction() === 'rtl',
            loopFocus: rootContext.loopFocus,
            allowEscape: rootContext.allowEscape,
          });
        }
      }
      return;
    }

    // An item that already acted on the key (Enter and Space activate it) keeps it.
    if (event.defaultPrevented) {
      return;
    }

    // Real focus can land inside the list while the input still owns the keyboard: a scrollbar
    // press focuses the list itself, and a screen reader following `aria-activedescendant`
    // focuses the highlighted item. Hand focus back and route the key as the input would; a
    // typing key's default action follows the moved focus into the input.
    refocusOwner(owner);
    handleInputKeyDown(event);
  };

  // The item whose `aria-controls` popup holds `target`. The popup shares the target's root,
  // which is a shadow root when it's portaled into one.
  function getNestedPopupTrigger(target: Element) {
    const root = target.getRootNode() as Document | ShadowRoot;
    return listRef.current.find((item): item is HTMLElement => {
      const popupId = item?.getAttribute('aria-controls');
      return (
        popupId != null && isHTMLElement(item) && contains(root.getElementById(popupId), target)
      );
    });
  }

  // `null` distinguishes the initial registration from a list emptied by filtering.
  const previousItemsRef = { current: null as readonly (HTMLElement | null)[] | null };

  // CompositeList notifies subscribers before its `onMapChange`, so the positioner reports the
  // highlight against the settled registry only after the items change has been resolved here.
  const handleItemMapChange = () => {
    const items = [...listRef.current];
    const previousItems = previousItemsRef.current;
    const changed =
      previousItems === null ||
      previousItems.length !== items.length ||
      items.some((item, index) => item !== previousItems[index]);

    if (changed && previousItems !== null) {
      onItemsChange(previousItems);
    }
    previousItemsRef.current = items;
  };

  onCleanup(subscribeMapChange(handleItemMapChange));

  const listProps = mergeProps<MenuList.Props>(
    {
      role: 'menu',
      get 'aria-labelledby'() {
        return resolvePopupLabel(
          componentProps as Parameters<typeof resolvePopupLabel>[0],
          null,
          filterContext.triggerId ?? null,
        );
      },
      get 'aria-orientation'() {
        return rootContext.orientation === 'horizontal' ? 'horizontal' : undefined;
      },
      onKeyDown: handleKeyDown,
    },
    componentProps,
  );

  return <FilterDropdownList {...(listProps as FilterDropdownList.Props)} />;
}
