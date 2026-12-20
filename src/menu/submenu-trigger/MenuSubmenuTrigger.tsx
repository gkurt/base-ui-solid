// Port of packages/react/src/menu/submenu-trigger/MenuSubmenuTrigger.tsx
//
// Solid:
// - The component runs once. Props are read lazily and the state is a getter object; `ref` stays
//   in the element props (see PORTING.md).
// - `registerTrigger` is unregistered from an effect cleanup (refs are never called with `null`);
//   the layout effects become two-phase `createEffect`s.
// - The dev check for a disabled rendered element runs when `disabled` changes (upstream: after
//   every commit).
// - Events are native: `event.nativeEvent` is the event itself.
import { createEffect, omit, onCleanup, Show, untrack } from 'solid-js';
import { useSelection } from '../../base-utils/store/useStore';
import type { JSX } from '@solidjs/web';
import { isElementDisabled } from '../../base-utils/isElementDisabled';
import { warn } from '../../base-utils/warn';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { platform } from '../../base-utils/platform';
import { getTarget } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useMenuFilterItem } from '../filter-root/MenuFilterContext';
import { mergeProps } from '../../merge-props';
import { safePolygon } from '../../utils/popups/interactions/safePolygon';
import { useClick } from '../../utils/popups/interactions/useClick';
import { useHoverTriggerInteraction } from '../../utils/popups/interactions/useHoverTriggerInteraction';
import type { BaseUIComponentProps, HTMLProps, NonNativeButtonProps } from '../../internals/types';
import { useMenuRootContext } from '../root/MenuRootContext';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { triggerOpenStateMapping } from '../../utils/popups/popupStateMapping';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import { useMenuItem } from '../item/useMenuItem';
import { useRenderElement } from '../../internals/useRenderElement';
import { useMenuPositionerContext } from '../positioner/MenuPositionerContext';
import { useTriggerRegistration } from '../../utils/popups/popupStoreUtils';
import { useMenuSubmenuRootContext } from '../submenu-root/MenuSubmenuRootContext';
import { REASONS } from '../../internals/reasons';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';

const VOICE_OVER_EXPANDED_PROPS = { 'aria-expanded': undefined };

function MenuSubmenuTriggerPlain(componentProps: MenuSubmenuTrigger.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'label',
    'id',
    'nativeButton',
    'openOnHover',
    'delay',
    'closeDelay',
    'disabled',
  );
  const nativeButton = () => componentProps.nativeButton ?? false;
  const openOnHover = () => componentProps.openOnHover ?? true;
  const delay = () => componentProps.delay ?? 100;
  const closeDelay = () => componentProps.closeDelay ?? 0;
  const disabledProp = () => componentProps.disabled ?? false;

  const context = useMenuRootContext(true);
  if (context?.parent.type !== 'menu') {
    throw new Error('<Menu.SubmenuTrigger> must be placed in <Menu.SubmenuRoot>.');
  }

  // Throws when the trigger isn't rendered inside a parent menu's positioner.
  useMenuPositionerContext();
  const submenuRootContext = useMenuSubmenuRootContext();

  const { store, parentVirtualFocus } = context;
  const parentMenuStore = context.parent.store;

  const listItem = useCompositeListItem({
    guess: true,
    get label() {
      return componentProps.label;
    },
  });
  const thisTriggerId = useBaseUiId(() => componentProps.id);

  const open = store.useState('open');
  const focusReturnedThroughGuardRef = { current: false };
  const positionerElement = store.useState('positionerElement');
  const popupId = () => store.select('triggerPopupId', thisTriggerId());

  const baseRegisterTrigger = useTriggerRegistration(thisTriggerId, () => store);

  // Stable, so the merged ref on the rendered element keeps its identity for the trigger's whole
  // lifetime; the latest `closeDelay` is read when it runs.
  const registerTrigger = (element: Element | null) => {
    baseRegisterTrigger(element);

    const activeTriggerElement = store.select('activeTriggerElement');
    if (
      element !== null &&
      store.select('open') &&
      (activeTriggerElement === element || store.select('activeTriggerId') == null)
    ) {
      store.update({
        activeTriggerId: untrack(thisTriggerId) ?? null,
        activeTriggerElement: element,
        closeDelay: untrack(closeDelay),
      });
    }
  };

  const triggerElementRef: { current: HTMLElement | null } = { current: null };

  const handleTriggerElementRef = (el: HTMLElement | null) => {
    triggerElementRef.current = el;
    store.set('activeTriggerElement', el);
  };

  // A stable ref does not re-fire when the id changes, so register the rendered element here
  // instead.
  createEffect(thisTriggerId, () => {
    registerTrigger(triggerElementRef.current);
    return () => registerTrigger(null);
  });

  createEffect(
    () => [open(), positionerElement()] as const,
    ([isOpen, positioner]) => {
      if (!isOpen || !positioner) {
        return undefined;
      }

      function handleGuardFocusOut(event: FocusEvent) {
        // WORKAROUND(shared bug): `FloatingFocusManager` passes `ref={mergedBeforeGuardRef ??
        // undefined}` to its `FocusGuard`; Solid never calls a component `ref` given as that
        // expression, so `beforeContentFocusGuardRef` stays `null`. The guard before the content is
        // also found as the positioner's first inside focus guard.
        const target = getTarget(event);
        if (
          target === store.context.beforeContentFocusGuardRef.current ||
          (target != null &&
            target ===
              positioner!.querySelector(':scope > [data-base-ui-focus-guard][data-type="inside"]'))
        ) {
          focusReturnedThroughGuardRef.current = event.relatedTarget === triggerElementRef.current;
        }
      }

      // Observe focus leaving the guard inside its positioner. When the portal is in a shadow root,
      // the trigger's focus event can report the shadow host as `relatedTarget`, not the guard.
      positioner.addEventListener('focusout', handleGuardFocusOut, true);
      return () => {
        focusReturnedThroughGuardRef.current = false;
        positioner.removeEventListener('focusout', handleGuardFocusOut, true);
      };
    },
  );

  store.useSyncedValue('closeDelay', closeDelay);

  const rootDisabled = store.useState('disabled');
  const parentDisabled = parentMenuStore.useState('disabled');

  const disabled = () => disabledProp() || rootDisabled() || parentDisabled();

  if (process.env.NODE_ENV !== 'production') {
    createEffect(disabled, (isDisabled) => {
      const element = triggerElementRef.current;
      if (element && isElementDisabled(element) && !isDisabled) {
        warn(
          'A disabled element was detected on <Menu.SubmenuTrigger>. To properly disable the trigger, use the `disabled` prop on the component instead of setting it on the rendered element.',
        );
      }
    });
  }

  const itemProps = createLiveProps(() => parentMenuStore.select('itemProps'));
  // Solid: `useSelection`, so a change of the selected index or value only updates the items
  // whose result changes, as upstream's `useStore` compares each item's selected value before
  // re-rendering it.
  const highlighted = useSelection(() => parentMenuStore.select('isActive', listItem.index()));

  const { getItemProps, itemRef } = useMenuItem({
    closeOnClick: false,
    get disabled() {
      return disabled();
    },
    get highlighted() {
      return highlighted();
    },
    get id() {
      return thisTriggerId();
    },
    get nativeButton() {
      return nativeButton();
    },
    isSubmenuTrigger: true,
  });

  const hoverEnabled = store.useState('hoverEnabled');

  const hoverProps = useHoverTriggerInteraction(store, {
    get enabled() {
      return hoverEnabled() && openOnHover() && !disabled();
    },
    handleClose: safePolygon({ blockPointerEvents: true }),
    mouseOnly: true,
    move: true,
    get restMs() {
      return delay();
    },
    get delay() {
      return { open: delay(), close: closeDelay() };
    },
    get shouldOpen() {
      return delay() > 0 ? () => parentMenuStore.select('allowMouseEnter') : undefined;
    },
    triggerElementRef,
    // Chrome can drop the trigger's `mouseleave` during a fast pointer sweep,
    // leaving a stale submenu open (see #5152) — cancel from `mouseout` too.
    guardStaleOpen: true,
  });

  const click = useClick(store, {
    get enabled() {
      return !disabled();
    },
    event: 'mousedown',
    // Without toggling, TalkBack users cannot close the submenu to reach the next parent menu
    // item: moving the virtual cursor outside does not close it, and moving forward again
    // re-enters the still-open submenu. Keep toggling enabled so activating its trigger closes it.
    // Toggling applies to touch and keyboard activation. In hover mode, mouse presses are
    // ignored and the first activation after hover-opening keeps the submenu open.
    toggle: true,
    get ignoreMouse() {
      return openOnHover();
    },
    get stickIfOpen() {
      return openOnHover();
    },
  });

  const localInteractionProps = createLiveProps(
    () => (click.reference ?? EMPTY_OBJECT) as HTMLProps,
  );

  const rootTriggerProps = createLiveProps(() => {
    const { id, ...rest } = store.select('triggerProps', true) as HTMLProps;
    return rest;
  });

  const state: MenuSubmenuTriggerState = {
    get disabled() {
      return disabled();
    },
    get highlighted() {
      return highlighted();
    },
    get open() {
      return open();
    },
  };

  const openMethod = store.useState('openMethod');
  const lastOpenChangeReason = store.useState('lastOpenChangeReason');
  // Arrow keys open the submenu through list navigation without dispatching a click, so
  // `openMethod` stays null there; Enter and Space do dispatch one and report `keyboard`.
  const openedByKeyboard = () =>
    lastOpenChangeReason() === REASONS.listNavigation || openMethod() === 'keyboard';
  const shouldOmitExpanded = () =>
    open() && openedByKeyboard() && platform.screenReader.voiceOver;
  const submenuKeyDownProps = submenuRootContext?.onTriggerKeyDown
    ? { onKeyDown: submenuRootContext.onTriggerKeyDown }
    : undefined;

  onCleanup(() => {
    // Solid: React calls the ref with `null` on unmount, which also resets the submenu store's
    // `activeTriggerElement`.
    const element = triggerElementRef.current;
    if (element && store.state.activeTriggerElement === element) {
      store.set('activeTriggerElement', null);
    }
    triggerElementRef.current = null;
  });

  return useRenderElement('div', componentProps, {
    state,
    stateAttributesMapping: triggerOpenStateMapping,
    props: [
      {
        onMouseEnter(event: MouseEvent) {
          if (parentMenuStore.select('highlightItemOnHover')) {
            parentMenuStore.setActiveIndex(untrack(listItem.index), REASONS.pointer, event);
          }
        },
      },
      localInteractionProps,
      hoverProps,
      rootTriggerProps,
      // MenuFilterSubmenuRoot overrides the generic trigger handler because entry and exit
      // depend on both the parent and child menu orientations.
      submenuKeyDownProps,
      itemProps,
      // Opening a submenu changes the trigger's expanded state while the trigger still holds
      // focus, and VoiceOver announces that state change instead of the submenu item that focus
      // moves to a moment later, so the first item is never announced. Dropping the state while
      // the submenu is open avoids the announcement without claiming the submenu is collapsed;
      // `aria-haspopup` still conveys that the item opens a submenu.
      createLiveProps(() => (shouldOmitExpanded() ? VOICE_OVER_EXPANDED_PROPS : EMPTY_OBJECT)),
      {
        get 'aria-controls'() {
          return popupId();
        },
        // A virtually focused parent keeps real focus on its input, so the trigger must stay out
        // of the tab order.
        get tabindex() {
          return parentVirtualFocus || !(open() || highlighted()) ? -1 : 0;
        },
        onFocus(event: FocusEvent) {
          // Close when focus returns through the submenu's guard to its trigger. This also lets
          // screen reader users move past the trigger in the parent menu. Direct focus from a
          // submenu item, such as on hover, leaves the submenu open.
          if (store.select('open') && focusReturnedThroughGuardRef.current) {
            focusReturnedThroughGuardRef.current = false;
            store.setOpen(false, createChangeEventDetails(REASONS.focusOut, event));
          }
        },
        onBlur() {
          if (untrack(highlighted)) {
            parentMenuStore.setActiveIndex(null, REASONS.none);
          }
        },
      },
      elementProps,
      // `getItemProps` stays last so `useButton` keeps gating consumer handlers while disabled.
      getItemProps,
    ],
    ref: [listItem.ref, itemRef, registerTrigger, handleTriggerElementRef] as Array<
      (element: HTMLElement) => void
    >,
  });
}

/**
 * A menu item that opens a submenu.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuSubmenuTrigger(props: MenuSubmenuTrigger.Props): JSX.Element {
  const filterItem = useMenuFilterItem(props, 'submenu-trigger');

  // Solid: the filter's ref goes in the last layer; a JSX `ref` after a spread loses to the
  // spread's own `ref`.
  const mergedProps = filterItem.props
    ? mergeProps(filterItem.props, props, { ref: filterItem.ref ?? undefined })
    : mergeProps(props, { ref: filterItem.ref ?? undefined });

  const element = () => (
    <MenuSubmenuTriggerPlain
      {...(mergedProps as MenuSubmenuTrigger.Props)}
    />
  );

  return filterItem.filtered ? <Show when={filterItem.visible()}>{element()}</Show> : element();
}

export interface MenuSubmenuTriggerState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the item is highlighted.
   */
  highlighted: boolean;
  /**
   * Whether the menu is currently open.
   */
  open: boolean;
}

export interface MenuSubmenuTriggerProps
  extends NonNativeButtonProps, BaseUIComponentProps<'div', MenuSubmenuTriggerState> {
  onClick?: BaseUIComponentProps<'div', MenuSubmenuTriggerState>['onClick'] | undefined;
  /**
   * Overrides the text used for keyboard text navigation and filtering.
   * Falls back to the rendered text when not provided.
   */
  label?: string | undefined;
  /**
   * @ignore
   */
  id?: string | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * How long to wait before the menu may be opened on hover. Specified in milliseconds.
   *
   * Requires the `openOnHover` prop.
   * @default 100
   */
  delay?: number | undefined;
  /**
   * How long to wait before closing the menu that was opened on hover.
   * Specified in milliseconds.
   *
   * Requires the `openOnHover` prop.
   * @default 0
   */
  closeDelay?: number | undefined;
  /**
   * Whether the menu should also open when the trigger is hovered.
   * @default true
   */
  openOnHover?: boolean | undefined;
}

export namespace MenuSubmenuTrigger {
  export type Props = MenuSubmenuTriggerProps;
  export type State = MenuSubmenuTriggerState;
}
