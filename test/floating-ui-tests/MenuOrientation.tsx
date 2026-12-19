// Port of packages/react/test/floating-ui-tests/MenuOrientation.tsx
// Solid:
// - State is signals; the context value reads them through getters; options and props are getters.
// - `forwardRef` is the `ref` prop. The remaining HTML props are forwarded with `omit`.
// - The hover hooks switch between the menu's store and an empty one with `allowHover`:
//   `useHoverTriggerInteraction` takes the store as an accessor; `useHoverPopupInteraction` takes a
//   fixed store, so it gets the menu's own store when nested, enabled while hover is allowed.
// - `{cond && ...}` is `<Show>`; `GridRows` resolves the children for `renderGridRows`.
// - `clsx` is a local `c` helper.
import {
  children as resolveChildren,
  createContext,
  createEffect,
  omit,
  Show,
  untrack,
  useContext,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import { autoUpdate, flip, offset, shift } from '@floating-ui/dom';
import { signal } from '../../src/base-utils/signal';
import { useMergedRefsN } from '../../src/base-utils/useMergedRefs';
import { useTestInteractions } from '../useTestInteractions';
import { useBaseUiId } from '../../src/internals/useBaseUiId';
import { CompositeList } from '../../src/internals/composite/list/CompositeList';
import { useCompositeListItem } from '../../src/internals/composite/list/useCompositeListItem';
import { getEmptyRootStore } from '../../src/utils/popups/floating-root/getEmptyRootStore';
import { FloatingFocusManager } from '../../src/utils/popups/focus/FloatingFocusManager';
import {
  PopupTreeNode,
  PopupTree,
  usePopupNodeId,
  usePopupParentNodeId,
} from '../../src/utils/popups/tree/PopupTree';
import { FloatingPortal } from '../../src/utils/popups/portal/FloatingPortal';
import { safePolygon } from '../../src/utils/popups/interactions/safePolygon';
import { useClick } from '../../src/utils/popups/interactions/useClick';
import { useHoverPopupInteraction } from '../../src/utils/popups/interactions/useHoverPopupInteraction';
import { useHoverTriggerInteraction } from '../../src/utils/popups/interactions/useHoverTriggerInteraction';
import { useDismiss } from '../../src/utils/popups/interactions/useDismiss';
import { useListNavigation } from '../../src/utils/popups/interactions/useListNavigation';
import { usePopupTypeahead } from '../../src/utils/popups/interactions/usePopupTypeahead';
import { useFloating } from './useFloating';
import { useFixtureTree } from './useFixtureTree';
import { gridNavigation } from '../../src/utils/popups/interactions/gridNavigation';
import { GRID_COLUMN_COUNT, renderGridRows } from './renderGridRows';
import styles from './MenuOrientation.module.css';

function c(...classes: Array<string | undefined | Record<string, boolean | undefined>>) {
  return classes
    .flatMap((value) =>
      typeof value === 'object'
        ? Object.entries(value)
            .filter(([, enabled]) => enabled)
            .map(([name]) => name)
        : value
          ? [value]
          : [],
    )
    .join(' ');
}

type MenuContextType = {
  getItemProps: ReturnType<typeof useTestInteractions>['getItemProps'];
  activeIndex: number | null;
  setActiveIndex: (index: number | null) => void;
  setHasFocusInside: (value: boolean) => void;
  allowHover: boolean;
  isOpen: boolean;
  setIsOpen: (value: boolean) => void;
  parent: MenuContextType | null;
  orientation: 'vertical' | 'horizontal' | 'both';
};

const MenuContext = createContext<MenuContextType>({
  getItemProps: () => ({}),
  activeIndex: null,
  setActiveIndex: () => {},
  setHasFocusInside: () => {},
  allowHover: true,
  isOpen: false,
  setIsOpen: () => {},
  parent: null,
  orientation: 'vertical',
});

interface MenuProps {
  label: string;
  nested?: boolean;
  children?: JSX.Element;
  keepMounted?: boolean;
  orientation?: 'vertical' | 'horizontal' | 'both';
  grid?: boolean;
}

type MenuComponentProps = MenuProps &
  Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
    ref?: ((node: HTMLButtonElement) => void) | undefined;
  };

/** @internal */
export function MenuComponent(componentProps: MenuComponentProps) {
  const props = omit(
    componentProps,
    'children',
    'label',
    'keepMounted',
    'grid',
    'orientation',
    'ref',
    'nested',
  );
  const keepMounted = () => componentProps.keepMounted ?? false;
  const [isOpen, setIsOpen] = signal(false);
  const [activeIndex, setActiveIndex] = signal<number | null>(null);
  const [allowHover, setAllowHover] = signal(false);
  const [hasFocusInside, setHasFocusInside] = signal(false);

  const elementsRef = { current: [] as Array<HTMLButtonElement | null> };
  const labelsRef = { current: [] as Array<string | null> };

  const tree = useFixtureTree();
  const nodeId = usePopupNodeId();
  const parentId = usePopupParentNodeId();
  const isNested = parentId != null;
  const orientation = () =>
    componentProps.orientation ?? (componentProps.grid ? 'both' : 'vertical');

  const parent = useContext(MenuContext);
  const item = useCompositeListItem();
  const triggerId = useBaseUiId();

  const floating = useFloating({
    nodeId,
    get open() {
      return isOpen();
    },
    onOpenChange: setIsOpen,
    placement: isNested ? 'right-start' : 'bottom-start',
    middleware: [
      offset({ mainAxis: isNested ? 0 : 4, alignmentAxis: isNested ? -4 : 0 }),
      flip(),
      shift(),
    ],
    whileElementsMounted: autoUpdate,
  });
  const { refs, context } = floating;
  const fallbackStore = getEmptyRootStore();
  const hoverStore = () => (isNested && allowHover() ? context.rootStore : fallbackStore);

  const hoverReferenceProps = useHoverTriggerInteraction(hoverStore, {
    delay: { open: 75 },
    handleClose: safePolygon({ blockPointerEvents: true }),
    // Solid: the hook reads `triggerElementRef` once, so the ref resolves the active store lazily.
    triggerElementRef: {
      get current() {
        return untrack(hoverStore) === fallbackStore ? null : refs.domReference.current;
      },
    },
  });
  // Solid: see the file header.
  useHoverPopupInteraction(isNested ? context.rootStore : fallbackStore, {
    get enabled() {
      return isNested && allowHover();
    },
  });
  const hover = { reference: hoverReferenceProps };
  const click = useClick(context.rootStore, {
    event: 'mousedown',
    get toggle() {
      return !isNested || !allowHover();
    },
    ignoreMouse: isNested,
  });
  const dismiss = useDismiss(context.rootStore, { bubbles: true });
  const listNavigation = useListNavigation(context.rootStore, {
    listRef: elementsRef,
    get activeIndex() {
      return activeIndex();
    },
    nested: isNested,
    onNavigate: setActiveIndex,
    get orientation() {
      return orientation();
    },
    get grid() {
      return componentProps.grid ? gridNavigation : undefined;
    },
  });
  const typeahead = usePopupTypeahead(context.rootStore, {
    listRef: labelsRef,
    get onMatch() {
      return isOpen() ? setActiveIndex : undefined;
    },
    get activeIndex() {
      return activeIndex();
    },
  });

  const { getReferenceProps, getFloatingProps, getItemProps } = useTestInteractions([
    hover,
    click,
    dismiss,
    listNavigation,
    typeahead,
  ]);

  // Event emitter allows you to communicate across tree components.
  // This effect closes all menus when an item gets clicked anywhere
  // in the tree.
  createEffect(
    () => tree,
    (currentTree) => {
      if (!currentTree) {
        return undefined;
      }

      function handleTreeClick() {
        setIsOpen(false);
      }

      function onSubMenuOpen(event: { nodeId: string; parentId: string }) {
        if (event.nodeId !== nodeId && event.parentId === parentId) {
          setIsOpen(false);
        }
      }

      currentTree.events.on('click', handleTreeClick);
      currentTree.events.on('menuopen', onSubMenuOpen);

      return () => {
        currentTree.events.off('click', handleTreeClick);
        currentTree.events.off('menuopen', onSubMenuOpen);
      };
    },
  );

  createEffect(isOpen, (open) => {
    if (open && tree) {
      tree.events.emit('menuopen', { parentId, nodeId });
    }
  });

  // Determine if "hover" logic can run based on the modality of input. This
  // prevents unwanted focus synchronization as menus open and close with
  // keyboard navigation and the cursor is resting on the menu.
  createEffect(allowHover, () => {
    function onPointerMove({ pointerType }: PointerEvent) {
      if (pointerType !== 'touch') {
        setAllowHover(true);
      }
    }

    function onKeyDown() {
      setAllowHover(false);
    }

    window.addEventListener('pointermove', onPointerMove, {
      once: true,
      capture: true,
    });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointermove', onPointerMove, {
        capture: true,
      });
      window.removeEventListener('keydown', onKeyDown, true);
    };
  });

  const menuContext: MenuContextType = {
    get activeIndex() {
      return activeIndex();
    },
    setActiveIndex,
    getItemProps,
    setHasFocusInside,
    get allowHover() {
      return allowHover();
    },
    get isOpen() {
      return isOpen();
    },
    setIsOpen,
    parent,
    get orientation() {
      return orientation();
    },
  };

  const triggerRef = useMergedRefsN<HTMLButtonElement>([
    refs.setReference,
    item.ref,
    untrack(() => componentProps.ref),
  ])!;

  return (
    <PopupTreeNode id={nodeId}>
      <button
        type="button"
        ref={triggerRef}
        id={triggerId()}
        aria-haspopup="menu"
        aria-expanded={isOpen() ? 'true' : 'false'}
        aria-controls={isOpen() ? context.defaultPopupId : undefined}
        data-open={isOpen() ? '' : undefined}
        // eslint-disable-next-line no-nested-ternary
        tabindex={!isNested ? props.tabindex : parent.activeIndex === item.index() ? 0 : -1}
        class={c((props.class as string | undefined) || styles.Trigger, {
          [styles.TriggerNested]: isNested,
          [styles.TriggerNestedOpenNoFocus]: isOpen() && isNested && !hasFocusInside(),
          [styles.TriggerNestedOpenHasFocus]: isNested && isOpen() && hasFocusInside(),
          [styles.TriggerRootOpen]: !isNested && isOpen(),
        })}
        {...getReferenceProps(
          parent.getItemProps({
            ...omit(props, 'class', 'tabindex'),
            onFocus(event: FocusEvent) {
              (props.onFocus as ((event: FocusEvent) => void) | undefined)?.(event);
              setHasFocusInside(false);
              parent.setHasFocusInside(true);
            },
            onMouseEnter(event: MouseEvent) {
              (props.onMouseEnter as ((event: MouseEvent) => void) | undefined)?.(event);
              if (parent.allowHover && parent.isOpen) {
                parent.setActiveIndex(item.index());
              }
            },
          }),
        )}
      >
        {componentProps.label}
        <Show when={isNested}>
          <span aria-hidden="true" class={styles.Icon}>
            Icon
          </span>
        </Show>
      </button>
      <MenuContext value={menuContext}>
        <CompositeList elementsRef={elementsRef} labelsRef={labelsRef}>
          <Show when={keepMounted() || isOpen()}>
            <FloatingPortal>
              <FloatingFocusManager
                store={context.rootStore}
                modal={false}
                initialFocus={!isNested}
                returnFocus={!isNested}
              >
                <div
                  ref={refs.setFloating}
                  id={context.defaultPopupId}
                  role="menu"
                  aria-labelledby={triggerId()}
                  class={c(
                    styles.Panel,
                    {
                      [styles.PanelFlexCol]: !componentProps.grid && orientation() !== 'horizontal',
                    },
                    {
                      [styles.PanelFlexRow]: orientation() === 'horizontal',
                    },
                    {
                      [styles.PanelGrid]: componentProps.grid,
                    },
                  )}
                  style={{
                    ...floating.floatingStyles,
                    '--cols': GRID_COLUMN_COUNT,
                    // eslint-disable-next-line no-nested-ternary
                    visibility: !keepMounted() ? undefined : isOpen() ? 'visible' : 'hidden',
                  }}
                  aria-hidden={!isOpen() ? 'true' : 'false'}
                  {...getFloatingProps()}
                >
                  <GridRows grid={componentProps.grid}>{componentProps.children}</GridRows>
                </div>
              </FloatingFocusManager>
            </FloatingPortal>
          </Show>
        </CompositeList>
      </MenuContext>
    </PopupTreeNode>
  );
}

// Solid: resolves the children inside the menu's providers, then calls `renderGridRows`.
function GridRows(props: { grid?: boolean; children?: JSX.Element }) {
  const resolved = resolveChildren(() => props.children);
  return <>{renderGridRows(resolved.toArray(), props.grid)}</>;
}

interface MenuItemProps {
  label: string;
  disabled?: boolean;
}

/** @internal */
export function MenuItem(
  componentProps: MenuItemProps &
    JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
      ref?: ((node: HTMLButtonElement) => void) | undefined;
    },
) {
  const props = omit(componentProps, 'label', 'disabled', 'ref');
  const menu = useContext(MenuContext);
  const item = useCompositeListItem({
    get label() {
      return componentProps.disabled ? null : componentProps.label;
    },
  });
  const tree = useFixtureTree();
  const isActive = () => item.index() === menu.activeIndex;
  const itemRef = useMergedRefsN<HTMLButtonElement>([
    item.ref,
    untrack(() => componentProps.ref),
  ])!;

  return (
    <button
      {...props}
      ref={itemRef}
      type="button"
      role="menuitem"
      disabled={componentProps.disabled}
      tabindex={isActive() ? 0 : -1}
      class={c(styles.Item, { [styles.ItemDisabled]: componentProps.disabled })}
      {...menu.getItemProps({
        get active() {
          return isActive();
        },
        onClick(event: MouseEvent) {
          (props.onClick as ((event: MouseEvent) => void) | undefined)?.(event);
          tree?.events.emit('click');
        },
        onFocus(event: FocusEvent) {
          (props.onFocus as ((event: FocusEvent) => void) | undefined)?.(event);
          menu.setHasFocusInside(true);
        },
        onMouseEnter(event: MouseEvent) {
          (props.onMouseEnter as ((event: MouseEvent) => void) | undefined)?.(event);
          if (menu.allowHover && menu.isOpen) {
            menu.setActiveIndex(item.index());
          }
        },
        onKeyDown(event: KeyboardEvent) {
          function closeParents(parent: MenuContextType | null) {
            parent?.setIsOpen(false);
            if (parent?.parent) {
              closeParents(parent.parent);
            }
          }

          if (
            event.key === 'ArrowRight' &&
            // If the root reference is in a menubar, close parents
            (tree?.nodes[0].context?.elements.domReference as Element | null | undefined)?.closest(
              '[role="menubar"]',
            )
          ) {
            closeParents(menu.parent);
          }
        },
      })}
    >
      {componentProps.label}
    </button>
  );
}

/** @internal */
export function Menu(props: MenuComponentProps) {
  const parentId = usePopupParentNodeId();

  if (parentId === null) {
    return (
      <PopupTree>
        <MenuComponent {...props} />
      </PopupTree>
    );
  }

  return <MenuComponent {...props} />;
}

/** @internal */
export function HorizontalMenu() {
  return (
    <>
      <h1 class={styles.Heading}>Horizontal menu</h1>
      <div class={styles.Container}>
        <Menu label="Edit" orientation="horizontal">
          <MenuItem
            label="Undo"
            onClick={() => {
              // eslint-disable-next-line no-console
              return console.log('Undo');
            }}
          />
          <MenuItem label="Redo" />
          <MenuItem label="Cut" disabled />
          <Menu label="Copy as" keepMounted>
            <MenuItem label="Text" />
            <MenuItem label="Video" />
            <Menu label="Image" keepMounted grid>
              <MenuItem label=".png" />
              <MenuItem label=".jpg" />
              <MenuItem label=".svg" />
              <MenuItem label=".gif" />
            </Menu>
            <MenuItem label="Audio" />
          </Menu>
          <Menu label="Share">
            <MenuItem label="Mail" />
            <MenuItem label="Instagram" />
          </Menu>
        </Menu>
      </div>
    </>
  );
}

/** @internal */
export function VerticalMenu() {
  return (
    <>
      <h1 class={styles.Heading}>Vertical menu</h1>
      <div class={styles.Container}>
        <Menu label="Edit">
          <MenuItem
            label="Undo"
            onClick={() => {
              // eslint-disable-next-line no-console
              return console.log('Undo');
            }}
          />
          <MenuItem label="Redo" />
          <MenuItem label="Cut" disabled />
          <Menu label="Copy as" keepMounted orientation="horizontal">
            <MenuItem label="Text" />
            <MenuItem label="Video" />
            <Menu label="Image" keepMounted grid>
              <MenuItem label=".png" />
              <MenuItem label=".jpg" />
              <MenuItem label=".svg" />
              <MenuItem label=".gif" />
            </Menu>
            <MenuItem label="Audio" />
          </Menu>
          <Menu label="Share">
            <MenuItem label="Mail" />
            <MenuItem label="Instagram" />
          </Menu>
        </Menu>
      </div>
    </>
  );
}

/** @internal */
export function HorizontalMenuWithHorizontalSubmenus() {
  return (
    <>
      <h1 class={styles.Heading}>Horizontal menu with horizontal submenus</h1>
      <div class={styles.Container}>
        <Menu label="Edit" orientation="horizontal">
          <MenuItem
            label="Undo"
            onClick={() => {
              // eslint-disable-next-line no-console
              return console.log('Undo');
            }}
          />
          <MenuItem label="Redo" />
          <MenuItem label="Cut" disabled />
          <Menu label="Copy as" keepMounted orientation="horizontal">
            <MenuItem label="Text" />
            <MenuItem label="Video" />
            <Menu label="Image" keepMounted grid>
              <MenuItem label=".png" />
              <MenuItem label=".jpg" />
              <MenuItem label=".svg" />
              <MenuItem label=".gif" />
            </Menu>
            <MenuItem label="Audio" />
          </Menu>
          <Menu label="Share">
            <MenuItem label="Mail" />
            <MenuItem label="Instagram" />
          </Menu>
        </Menu>
      </div>
    </>
  );
}
