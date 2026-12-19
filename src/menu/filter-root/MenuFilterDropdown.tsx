// Port of packages/react/src/menu/filter-root/MenuFilterDropdown.tsx
//
// Solid:
// - Props are read lazily; store values are accessors.
// - The trigger props are one static object whose handlers read the store and the query when they
//   fire, so they are published once (upstream: seeded, then synced when the memo changes).
// - Events are native.
import { untrack, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useControlled } from '../../base-utils/useControlled';
import { MenubarContext } from '../../menubar/MenubarContext';
import { isVirtualPointerEvent } from '../../utils/popups/event';
import { FilterDropdownRoot } from '../../filter-dropdown/root/FilterDropdownRoot';
import { useKeyboardOpenReset } from '../../filter-dropdown/root/useKeyboardOpenReset';
import { useFilterDropdownCloseQuery } from '../../filter-dropdown/root/useFilterDropdownCloseQuery';
import type { FilterDropdownFilter } from '../../filter-dropdown/root/FilterDropdownRootContext';
import { useMenuRootContext } from '../root/MenuRootContext';
import { REASONS } from '../../internals/reasons';
import type { BaseUIEvent, HTMLProps } from '../../internals/types';
import type { MenuFilterProvider } from '../filter-provider/MenuFilterProvider';
import { MenuFilterImplContext } from './MenuFilterContext';
import { MENU_FILTER_IMPL } from './MenuFilterImpl';
import { useMenuFilterKeyDown } from './useMenuFilterKeyDown';
import { isTypingKey } from '../../filter-dropdown/utils/isTypingKey';

export interface MenuFilterDropdownProps {
  value: string | undefined;
  defaultValue: string | undefined;
  onValueChange: MenuFilterProvider.Props['onValueChange'];
  filter: FilterDropdownFilter | null | undefined;
  autoHighlight: boolean | 'always';
  locale: Intl.LocalesArgument | undefined;
  children?: JSX.Element;
}

/**
 * Reads the menu store, which is only available below the menu root, and hands the filter
 * engine the list the menu navigates and the command that moves its highlight. The query is
 * owned here; the menu root keeps sole ownership of the open state.
 */
export function MenuFilterDropdown(props: MenuFilterDropdownProps) {
  const { store } = useMenuRootContext();

  const open = store.useState('open');
  const mounted = store.useState('mounted');
  const keyboardOpen = store.useState('keyboardOpen');
  const activeTriggerId = store.useState('activeTriggerId');
  const activeTriggerElement = store.useState('activeTriggerElement');
  const disabled = store.useState('disabled');

  const [value, setValue] = useControlled({
    controlled: () => props.value,
    default: untrack(() => props.defaultValue) ?? '',
    name: 'MenuFilterProvider',
    state: 'value',
  });

  const handleValueChange = (
    nextValue: string,
    eventDetails: MenuFilterProvider.ChangeEventDetails,
  ) => {
    // Solid: read untracked, as the close reset calls it from an effect.
    untrack(() => props.onValueChange)?.(nextValue, eventDetails);
    if (!eventDetails.isCanceled) {
      setValue(nextValue);
    }
  };

  const getActiveIndex = () => store.state.activeIndex;
  const setActiveIndex = (index: number | null) => {
    store.setActiveIndex(index, REASONS.none);
  };

  const query = useFilterDropdownCloseQuery({
    get open() {
      return open();
    },
    get mounted() {
      return mounted();
    },
    get value() {
      return value();
    },
    onValueChange: handleValueChange,
  });

  const filterTriggerProps = useFilterTriggerProps(() => value() !== '');
  // Seeded before the triggers below render, like the root's inactive trigger props.
  store.set('filterTriggerProps', filterTriggerProps);

  useKeyboardOpenReset(store, open, keyboardOpen);

  // Trust the rendered element's id once it exists: an explicitly empty id must not fall back to a
  // registered id that no element carries.
  const triggerId = () => {
    const element = activeTriggerElement();
    return element ? element.id || null : activeTriggerId();
  };

  return (
    <MenuFilterImplContext value={MENU_FILTER_IMPL}>
      <FilterDropdownRoot
        filter={props.filter}
        autoHighlight={props.autoHighlight}
        locale={props.locale}
        open={open()}
        openedByKeyboard={keyboardOpen()}
        disabled={disabled()}
        value={value()}
        query={query()}
        onValueChange={handleValueChange}
        triggerId={triggerId()}
        listRef={store.context.itemDomElements}
        getActiveIndex={getActiveIndex}
        setActiveIndex={setActiveIndex}
        focusOwnerRef={store.context.virtualFocusRef}
      >
        {props.children}
      </FilterDropdownRoot>
    </MenuFilterImplContext>
  );
}

/**
 * The props a filterable menu adds to its triggers: dialog semantics, screen reader press
 * tracking, and a relay of list navigation typed on the trigger to the input, since the input
 * holds real focus while the popup is open.
 */
function useFilterTriggerProps(hasValue: () => boolean): HTMLProps {
  const { store } = useMenuRootContext();
  const isInMenubar = useContext(MenubarContext) != null;

  const handleInputKeyDown = useMenuFilterKeyDown(hasValue);

  return {
    'aria-haspopup': 'dialog',
    onPointerDown(event: PointerEvent) {
      store.context.virtualPress = isVirtualPointerEvent(event);
    },
    onKeyDown(event: BaseUIEvent<KeyboardEvent>) {
      const focusOwner = store.context.virtualFocusRef?.current;
      if (!store.select('open') || !focusOwner || isInMenubar) {
        return;
      }

      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        focusOwner.focus({ preventScroll: true });
        handleInputKeyDown(event);
        event.preventDefault();
        event.preventBaseUIHandler();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        // Cross-axis keys drive submenu open/close, which the trigger must not relay.
        event.preventBaseUIHandler();
      } else if (isTypingKey(event)) {
        focusOwner.focus({ preventScroll: true });
      }
    },
  } as unknown as HTMLProps;
}
