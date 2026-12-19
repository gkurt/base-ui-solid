// Port of packages/react/src/menubar/MenubarContext.ts
//
// Solid:
// - Only this context file is ported, for the menu's `MenuParent` type and the `Menu.Trigger`
//   branch that renders inside a menubar. `MenubarTrigger` is not ported yet, so its props are
//   restated here (`MenubarTriggerComponent`) instead of `typeof MenubarTrigger`.
// - Contexts default to `null` (see PORTING.md). The values that change (`hasSubmenuOpen`,
//   `contentElement`, ...) are getters on a static object.
import { createContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { MenuRoot } from '../menu/root/MenuRoot';
import type { HTMLProps } from '../internals/types';

export interface MenubarContext {
  modal: boolean;
  disabled: boolean;
  contentElement: HTMLElement | null;
  setContentElement: (element: HTMLElement | null) => void;
  hasSubmenuOpen: boolean;
  setHasSubmenuOpen: (open: boolean) => void;
  orientation: MenuRoot.Orientation;
  allowMouseUpTriggerRef: { current: boolean };
  rootId: string | undefined;
}

/**
 * Solid-only: the props `Menu.Trigger` passes to the menubar's trigger implementation (upstream:
 * `typeof MenubarTrigger`, which is not ported yet).
 */
export type MenubarTriggerComponent = (props: {
  store: unknown;
  focusEnabled: boolean;
  render: unknown;
  class: unknown;
  style: unknown;
  state: unknown;
  refs: unknown[];
  getProps: (menubarProps?: HTMLProps) => unknown[];
}) => JSX.Element;

// Share the parent metadata across the bar's menus. The trigger implementation
// stays separate because the metadata is part of the exported MenuParent type.
export interface MenubarProviderValue {
  Trigger: MenubarTriggerComponent;
  parent: { type: 'menubar'; context: MenubarContext };
}

export const MenubarContext = createContext<MenubarProviderValue | null>(null);
