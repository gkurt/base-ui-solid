// Port of packages/react/src/menubar/Menubar.tsx
//
// Solid:
// - Runs once; props are read lazily. The context value and the state are static objects with
//   getters (upstream rebuilds them when a value changes).
// - The content element is published after mount (upstream: `setContentElement` as a ref), so the
//   ref doesn't write a signal during the element's own spread.
// - `ref` stays in the element props, so `forwardedRef` is not listed in the refs.
import { omit, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../base-utils/signal';
import {
  PopupTreeNode,
  PopupTree,
  usePopupNodeId,
  usePopupTree,
} from '../utils/popups/tree/PopupTree';
import type { MenuRoot } from '../menu/root/MenuRoot';
import type { BaseUIComponentProps, HTMLProps } from '../internals/types';
import { MenubarContext } from './MenubarContext';
import type { MenubarProviderValue } from './MenubarContext';
import { MenubarTrigger } from './MenubarTrigger';
import { CompositeRoot } from '../internals/composite/root/CompositeRoot';
import { useBaseUiId } from '../internals/useBaseUiId';
import { getMenuTreeEvents } from '../menu/utils/menuTreeEvents';
import type { MenuNodeOpenChangeDetails } from '../menu/utils/menuTreeEvents';
import type { StateAttributesMapping } from '../internals/getStateAttributesProps';
import * as MenubarDataAttributes from './MenubarDataAttributes';
import { REASONS } from '../internals/reasons';

const menubarStateAttributesMapping: StateAttributesMapping<MenubarState> = {
  hasSubmenuOpen(value) {
    return value ? { [MenubarDataAttributes.hasSubmenuOpen]: '' } : null;
  },
};

/**
 * The container for menus.
 *
 * Documentation: [Base UI Menubar](https://base-ui.com/react/components/menubar)
 */
export function Menubar(props: Menubar.Props): JSX.Element {
  const elementProps = omit(
    props,
    'orientation',
    'loopFocus',
    'render',
    'class',
    'modal',
    'disabled',
    'id',
    'style',
  );
  const orientation = () => props.orientation ?? 'horizontal';
  const loopFocus = () => props.loopFocus ?? true;
  const modal = () => props.modal ?? true;
  const disabled = () => props.disabled ?? false;

  const [contentElement, setContentElement] = signal<HTMLElement | null>(null);
  const [hasSubmenuOpen, setHasSubmenuOpen] = signal(false);

  const id = useBaseUiId(() => props.id as string | undefined);

  const state: MenubarState = {
    get orientation() {
      return orientation();
    },
    get modal() {
      return modal();
    },
    get hasSubmenuOpen() {
      return hasSubmenuOpen();
    },
  };

  const allowMouseUpTriggerRef = { current: false };

  const context: MenubarProviderValue = {
    Trigger: MenubarTrigger,
    parent: {
      type: 'menubar',
      context: {
        get contentElement() {
          return contentElement();
        },
        setContentElement: (element) => setContentElement(() => element),
        setHasSubmenuOpen: (open) => setHasSubmenuOpen(open),
        get hasSubmenuOpen() {
          return hasSubmenuOpen();
        },
        get modal() {
          return modal();
        },
        get disabled() {
          return disabled();
        },
        get orientation() {
          return orientation();
        },
        allowMouseUpTriggerRef,
        get rootId() {
          return id();
        },
      },
    },
  };

  let contentNode: HTMLElement | null = null;
  onSettled(() => {
    setContentElement(() => contentNode);
  });

  const defaultProps: HTMLProps = {
    role: 'menubar',
    get id() {
      return id();
    },
    get 'aria-orientation'() {
      return orientation();
    },
  } as HTMLProps;

  return (
    <MenubarContext value={context}>
      <PopupTree>
        <MenubarContent setHasSubmenuOpen={setHasSubmenuOpen}>
          <CompositeRoot<{}, MenubarState>
            render={props.render}
            class={props.class}
            style={props.style}
            state={state}
            stateAttributesMapping={menubarStateAttributesMapping}
            refs={[
              (element: HTMLElement | null) => {
                contentNode = element;
              },
            ]}
            props={[defaultProps, elementProps]}
            orientation={orientation()}
            loopFocus={loopFocus()}
            enableHomeAndEndKeys
            highlightItemOnHover={hasSubmenuOpen()}
          />
        </MenubarContent>
      </PopupTree>
    </MenubarContext>
  );
}

function MenubarContent(props: {
  children?: JSX.Element;
  setHasSubmenuOpen: (open: boolean) => void;
}): JSX.Element {
  const { setHasSubmenuOpen } = props;
  const nodeId = usePopupNodeId();
  const menuEvents = getMenuTreeEvents(usePopupTree()!);

  onSettled(() => {
    function onSubmenuOpenChange(details: MenuNodeOpenChangeDetails) {
      if (!details.nodeId || details.parentNodeId !== nodeId) {
        return;
      }

      if (details.open) {
        setHasSubmenuOpen(true);
      } else if (
        details.reason !== REASONS.siblingOpen &&
        details.reason !== REASONS.listNavigation
      ) {
        setHasSubmenuOpen(false);
      }
    }

    menuEvents.on('nodeOpenChange', onSubmenuOpenChange);

    return () => {
      menuEvents.off('nodeOpenChange', onSubmenuOpenChange);
    };
  });

  return <PopupTreeNode id={nodeId}>{props.children}</PopupTreeNode>;
}

export interface MenubarState {
  /**
   * The orientation of the menubar.
   */
  orientation: MenuRoot.Orientation;
  /**
   * Whether the menubar is modal.
   */
  modal: boolean;
  /**
   * Whether any submenu within the menubar is open.
   */
  hasSubmenuOpen: boolean;
}

export interface MenubarProps extends BaseUIComponentProps<'div', MenubarState> {
  /**
   * Whether the menubar is modal.
   * @default true
   */
  modal?: boolean | undefined;
  /**
   * Whether the whole menubar is disabled.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * The orientation of the menubar.
   * @default 'horizontal'
   */
  orientation?: MenuRoot.Orientation | undefined;
  /**
   * Whether to loop keyboard focus back to the first item
   * when the end of the list is reached while using the arrow keys.
   * @default true
   */
  loopFocus?: boolean | undefined;
}

export namespace Menubar {
  export type State = MenubarState;
  export type Props = MenubarProps;
}
