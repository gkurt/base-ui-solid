// Port of packages/react/src/context-menu/root/ContextMenuRoot.tsx
//
// Solid: the context value is a static object with an `anchor` getter (upstream rebuilds it when
// `anchor` changes). `<MenuRootContext.Provider value={undefined}>` provides `null`, the port's
// "missing" value (see PORTING.md).
import type { JSX } from '@solidjs/web';
import { useId } from '../../base-utils/useId';
import { signal } from '../../base-utils/signal';
import { ContextMenuRootContext } from './ContextMenuRootContext';
import { Menu } from '../../menu';
import type { MenuRoot } from '../../menu/root/MenuRoot';
import { MenuRootContext } from '../../menu/root/MenuRootContext';
import type { BaseUIChangeEventDetails } from '../../types';

/**
 * A component that creates a context menu activated by right clicking or long pressing.
 * Doesn't render its own HTML element.
 *
 * Documentation: [Base UI Context Menu](https://base-ui.com/react/components/context-menu)
 */
export function ContextMenuRoot(props: ContextMenuRoot.Props): JSX.Element {
  const [anchor, setAnchor] = signal<ContextMenuRootContext['anchor']>({
    getBoundingClientRect() {
      return DOMRect.fromRect({ width: 0, height: 0, x: 0, y: 0 });
    },
  });

  const backdropRef = { current: null as HTMLDivElement | null };
  const internalBackdropRef = { current: null as HTMLDivElement | null };
  const actionsRef: ContextMenuRootContext['actionsRef'] = { current: null };
  const positionerRef = { current: null as HTMLElement | null };
  const allowMouseUpTriggerRef = { current: true };
  const initialCursorPointRef = { current: null as { x: number; y: number } | null };
  const id = useId();

  const contextValue: ContextMenuRootContext = {
    get anchor() {
      return anchor();
    },
    setAnchor: setAnchor as ContextMenuRootContext['setAnchor'],
    actionsRef,
    backdropRef,
    internalBackdropRef,
    positionerRef,
    allowMouseUpTriggerRef,
    initialCursorPointRef,
    get rootId() {
      return id();
    },
  };

  return (
    <ContextMenuRootContext value={contextValue}>
      <MenuRootContext value={null}>
        <Menu.Root {...(props as MenuRoot.Props)} />
      </MenuRootContext>
    </ContextMenuRootContext>
  );
}

export interface ContextMenuRootState {}

export interface ContextMenuRootProps extends Omit<
  MenuRoot.Props,
  // Context Menu has no detached-trigger support (it opens from a right-click/long-press
  // area, not a registered trigger), so these inherited props are not applicable.
  | 'handle'
  | 'triggerId'
  | 'defaultTriggerId'
  | 'modal'
  | 'openOnHover'
  | 'delay'
  | 'closeDelay'
  | 'closeParentOnEsc'
  | 'onOpenChange'
  | 'actionsRef'
  // Context Menu opens from a pointer position rather than a registered trigger, so the
  // render-function form of `children` (which receives the active trigger's payload) is not applicable.
  | 'children'
> {
  /**
   * Event handler called when the menu is opened or closed.
   */
  onOpenChange?:
    ((open: boolean, eventDetails: ContextMenuRoot.ChangeEventDetails) => void) | undefined;
  /**
   * A ref to imperative actions.
   * - `unmount`: Ends the closing phase of the menu after an externally controlled closing animation finishes.
   * Call `preventUnmountOnClose()` in `onOpenChange` first, otherwise the menu completes closing on its own.
   * Whether it leaves the DOM is decided by `keepMounted` on the portal.
   * - `close`: Closes the menu imperatively when called.
   */
  actionsRef?: { current: ContextMenuRoot.Actions | null } | undefined;
  /**
   * @ignore
   * @deprecated This prop has no effect on Context Menu.
   */
  closeParentOnEsc?: MenuRoot.Props['closeParentOnEsc'] | undefined;
  children?: JSX.Element | undefined;
}

export type ContextMenuRootActions = MenuRoot.Actions;
export type ContextMenuRootChangeEventReason = MenuRoot.ChangeEventReason;
export type ContextMenuRootChangeEventDetails =
  BaseUIChangeEventDetails<ContextMenuRoot.ChangeEventReason>;

export namespace ContextMenuRoot {
  export type State = ContextMenuRootState;
  export type Props = ContextMenuRootProps;
  export type Actions = ContextMenuRootActions;
  export type ChangeEventReason = ContextMenuRootChangeEventReason;
  export type ChangeEventDetails = ContextMenuRootChangeEventDetails;
}
