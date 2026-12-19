// Port of packages/react/src/menu/positioner/MenuPositioner.test.tsx
// `positionerConformanceTests` runs from `test/positionerConformanceTests.tsx` in jsdom against
// stubbed layout (see its header; its 'passes the same state object' case is dropped there).
// Dropped:
// - `prop: anchor`, `prop: keepMounted` and `Menubar parent` are browser-only upstream
//   (`skipIf(isJSDOM)`).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect, Errored } from 'solid-js';
import { flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { REASONS } from '../../internals/reasons';
import { DROPDOWN_COLLISION_AVOIDANCE, POPUP_COLLISION_AVOIDANCE } from '../../internals/constants';
import { Popover } from '../../popover';
import { usePopoverRootContext } from '../../popover/root/PopoverRootContext';
import { useMenuRootContext } from '../root/MenuRootContext';
import { getMenuTreeEvents } from '../utils/menuTreeEvents';
import type { MenuNodeOpenChangeDetails } from '../utils/menuTreeEvents';
import { Menu } from '..';
import { ContextMenu } from '../../context-menu';
import { Menubar } from '../../menubar';
import { describeConformance } from '../../../test/describeConformance';
import { positionerConformanceTests } from '../../../test/positionerConformanceTests';

function Trigger(props: Menu.Trigger.Props) {
  return <Menu.Trigger {...props} render="div" nativeButton={false} />;
}

const useAnchorPositioningSpy = vi.hoisted(() => vi.fn());

vi.mock('../../internals/useAnchorPositioning', async () => {
  const actual = await vi.importActual<typeof import('../../internals/useAnchorPositioning')>(
    '../../internals/useAnchorPositioning',
  );

  return {
    ...actual,
    useAnchorPositioning: ((...args: Parameters<typeof actual.useAnchorPositioning>) => {
      useAnchorPositioningSpy(...args);
      return actual.useAnchorPositioning(...args);
    }) satisfies typeof actual.useAnchorPositioning,
  };
});

describe('<Menu.Positioner />', () => {
  describeConformance((props) => <Menu.Positioner {...props} />, () => ({
    render: (node) => {
      return render(() => (
        <Menu.Root open>
          <Menu.Portal>{node()}</Menu.Portal>
        </Menu.Root>
      ));
    },
    refInstanceof: window.HTMLDivElement,
  }));

  beforeEach(() => {
    useAnchorPositioningSpy.mockClear();
  });

  it('renders a div and forwards its ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner
            data-testid="positioner"
            ref={(node: HTMLDivElement) => (element = node)}
          >
            <Menu.Popup />
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    expect(element).toBeInstanceOf(HTMLDivElement);
    expect(element).toBe(screen.getByTestId('positioner'));
  });

  it('throws when rendered outside Menu.Portal', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Menu.Root open>
            <Menu.Positioner />
          </Menu.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('<Menu.Portal> is missing.');
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('collision avoidance', () => {
    function SubmenuApp(props: {
      collisionAvoidance?: Menu.Positioner.Props['collisionAvoidance'];
    }) {
      return (
        <Menu.Root open>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.SubmenuRoot open>
                  <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner
                      data-testid="submenu-positioner"
                      collisionAvoidance={props.collisionAvoidance}
                    >
                      <Menu.Popup />
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      );
    }

    function lastCallFor(positioner: HTMLElement) {
      const calls = useAnchorPositioningSpy.mock.calls.filter(
        ([params]) => params.interactionStore.select('positionerElement') === positioner,
      );
      return calls[calls.length - 1]?.[0];
    }

    it('uses the dropdown default for a context menu', () => {
      render(() => (
        <ContextMenu.Root>
          <ContextMenu.Trigger>Area</ContextMenu.Trigger>
          <ContextMenu.Portal keepMounted>
            <ContextMenu.Positioner data-testid="positioner">
              <ContextMenu.Popup />
            </ContextMenu.Positioner>
          </ContextMenu.Portal>
        </ContextMenu.Root>
      ));

      expect(lastCallFor(screen.getByTestId('positioner'))?.collisionAvoidance).toEqual(
        DROPDOWN_COLLISION_AVOIDANCE,
      );
    });

    it('uses the dropdown default for a menubar menu', () => {
      render(() => (
        <Menubar>
          <Menu.Root open>
            <Menu.Trigger>File</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner data-testid="positioner">
                <Menu.Popup />
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menubar>
      ));

      expect(lastCallFor(screen.getByTestId('positioner'))?.collisionAvoidance).toEqual(
        DROPDOWN_COLLISION_AVOIDANCE,
      );
    });

    it('uses the popup default for a submenu', () => {
      render(() => <SubmenuApp />);

      expect(lastCallFor(screen.getByTestId('submenu-positioner'))?.collisionAvoidance).toEqual(
        POPUP_COLLISION_AVOIDANCE,
      );
    });

    it('uses the collisionAvoidance prop over the default', () => {
      const collisionAvoidance = { side: 'none', align: 'none' } as const;
      render(() => <SubmenuApp collisionAvoidance={collisionAvoidance} />);

      expect(lastCallFor(screen.getByTestId('submenu-positioner'))?.collisionAvoidance).toBe(
        collisionAvoidance,
      );
    });
  });

  it('leaves lazy flipping off for a plain menu', () => {
    render(() => (
      <Menu.Root open>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup />
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    expect(useAnchorPositioningSpy.mock.lastCall?.[0].lazyFlip).toBe(false);
  });

  it('enables lazy flipping for a filter menu', () => {
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root open>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter" />
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    // `'placement'` and not `true`: the filter menu locks the alignment as well as the side, so a
    // popup that flipped once does not jitter back while typing resizes it.
    expect(useAnchorPositioningSpy.mock.lastCall?.[0].lazyFlip).toBe('placement');
  });

  it('closes an open submenu with a sibling reason when its controlled parent closes', async () => {
    const onSubmenuOpenChange = vi.fn();
    const [open, setOpen] = signal(true);

    render(() => (
      <Menu.Root open={open()}>
        <Menu.Trigger>Open</Menu.Trigger>
        <Menu.Portal keepMounted>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.SubmenuRoot defaultOpen onOpenChange={onSubmenuOpenChange}>
                <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup data-testid="submenu-popup" />
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));
    expect(screen.queryByTestId('submenu-popup')).not.toBe(null);

    setOpen(false);
    flush();

    await waitFor(() => {
      expect(onSubmenuOpenChange.mock.lastCall?.[0]).toBe(false);
    });
    expect(onSubmenuOpenChange.mock.lastCall?.[1].reason).toBe('sibling-open');
  });

  describe('layout viewport', () => {
    it('uses the layout viewport for a root context menu', () => {
      render(() => (
        <ContextMenu.Root open>
          <ContextMenu.Portal>
            <ContextMenu.Positioner>
              <ContextMenu.Popup>Popup</ContextMenu.Popup>
            </ContextMenu.Positioner>
          </ContextMenu.Portal>
        </ContextMenu.Root>
      ));

      expect(useAnchorPositioningSpy.mock.lastCall?.[0].shift).toEqual({
        crossAxis: true,
        rootBoundary: 'layoutViewport',
      });
    });

    it('disables cross-axis shifting when side collision avoidance is flip', () => {
      render(() => (
        <ContextMenu.Root open>
          <ContextMenu.Portal>
            <ContextMenu.Positioner collisionAvoidance={{ side: 'flip' }}>
              <ContextMenu.Popup>Popup</ContextMenu.Popup>
            </ContextMenu.Positioner>
          </ContextMenu.Portal>
        </ContextMenu.Root>
      ));

      expect(useAnchorPositioningSpy.mock.lastCall?.[0].shift).toEqual({
        crossAxis: false,
        rootBoundary: 'layoutViewport',
      });
    });

    it('preserves explicit context-menu placement and offsets', () => {
      render(() => (
        <ContextMenu.Root open>
          <ContextMenu.Portal>
            <ContextMenu.Positioner side="right" align="center" sideOffset={11} alignOffset={13}>
              <ContextMenu.Popup>Popup</ContextMenu.Popup>
            </ContextMenu.Positioner>
          </ContextMenu.Portal>
        </ContextMenu.Root>
      ));

      expect(useAnchorPositioningSpy.mock.lastCall?.[0]).toMatchObject({
        side: 'right',
        align: 'center',
        sideOffset: 11,
        alignOffset: 13,
      });
    });

    it('uses the visual viewport for a context menu submenu', () => {
      render(() => (
        <ContextMenu.Root open>
          <ContextMenu.SubmenuRoot defaultOpen>
            <ContextMenu.Portal>
              <ContextMenu.Positioner>
                <ContextMenu.Popup>Popup</ContextMenu.Popup>
              </ContextMenu.Positioner>
            </ContextMenu.Portal>
          </ContextMenu.SubmenuRoot>
        </ContextMenu.Root>
      ));

      expect(useAnchorPositioningSpy).toHaveBeenCalled();
      expect(useAnchorPositioningSpy.mock.lastCall?.[0].shift).toBe(undefined);
    });
  });

  describe('nodeOpenChange across popup families', () => {
    function MenuOpenChangeLog(props: { log: string[] }) {
      const { store } = useMenuRootContext();
      const tree = store.useState('popupTree');

      createEffect(tree, (currentTree) => {
        function handleMenuOpenChange(details: MenuNodeOpenChangeDetails) {
          const positionerMounted = document.querySelector('[data-testid="menu-positioner"]');
          const entry = `open=${details.open} parent=${details.parentNodeId ?? 'none'} positioner=${positionerMounted != null}`;
          props.log.push(entry);
        }

        const menuEvents = getMenuTreeEvents(currentTree);
        menuEvents.on('nodeOpenChange', handleMenuOpenChange);
        return () => {
          menuEvents.off('nodeOpenChange', handleMenuOpenChange);
        };
      });

      return null;
    }

    it('fires while the positioner is mounted for a menu nested in a popover', async () => {
      const user = userEvent.setup();
      const log: string[] = [];
      let popoverNodeId: string | undefined;
      function CapturePopoverNodeId() {
        popoverNodeId = usePopoverRootContext().select('popupNodeId');
        return null;
      }
      render(() => (
        <Popover.Root>
          <CapturePopoverNodeId />
          <Popover.Trigger>Popover</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>
                <Menu.Root>
                  <MenuOpenChangeLog log={log} />
                  <Menu.Trigger>Menu</Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Positioner data-testid="menu-positioner">
                      <Menu.Popup>
                        <Menu.Item>Item</Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));

      await user.click(screen.getByRole('button', { name: 'Popover' }));
      log.push('popover opened');
      await user.click(await screen.findByRole('button', { name: 'Menu' }));
      await screen.findByRole('menuitem', { name: 'Item' });
      log.push('menu opened');
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('menu-positioner')).toBe(null);
      });
      log.push('menu closed');

      expect(popoverNodeId).toEqual(expect.any(String));
      expect(log).toEqual([
        'popover opened',
        `open=true parent=${popoverNodeId} positioner=true`,
        'menu opened',
        `open=false parent=${popoverNodeId} positioner=true`,
        'menu closed',
      ]);
    });

    it('fires while the positioner is mounted for a menu with a popover nested in it', async () => {
      const user = userEvent.setup();
      const log: string[] = [];
      render(() => (
        <Menu.Root>
          <MenuOpenChangeLog log={log} />
          <Menu.Trigger>Menu</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner data-testid="menu-positioner">
              <Menu.Popup>
                <Popover.Root>
                  <Popover.Trigger>Popover</Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Positioner>
                      <Popover.Popup data-testid="popover-popup">
                        <button type="button">Inside</button>
                      </Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      await user.click(screen.getByRole('button', { name: 'Menu' }));
      await screen.findByTestId('menu-positioner');
      log.push('menu opened');
      await user.click(screen.getByRole('button', { name: 'Popover' }));
      await screen.findByTestId('popover-popup');
      log.push('popover opened');
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('popover-popup')).toBe(null);
      });
      log.push(`popover closed, menu open=${screen.queryByTestId('menu-positioner') != null}`);
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByTestId('menu-positioner')).toBe(null);
      });
      log.push('menu closed');

      // Escape on the nested popover closes only the popover, and the menu emits nothing for it.
      expect(log).toEqual([
        'open=true parent=none positioner=true',
        'menu opened',
        'popover opened',
        'popover closed, menu open=true',
        'open=false parent=none positioner=true',
        'menu closed',
      ]);
    });
  });

  it('closes an open submenu with imperativeAction when the parent closes through actionsRef', async () => {
    const user = userEvent.setup();
    const actionsRef = { current: null as Menu.Root.Actions | null };
    const onSubmenuOpenChange = vi.fn();
    render(() => (
      <Menu.Root actionsRef={actionsRef}>
        <Menu.Trigger>Menu</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.SubmenuRoot onOpenChange={onSubmenuOpenChange}>
                <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup data-testid="submenu-popup">
                      <Menu.Item>Item</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'More' }));
    await screen.findByTestId('submenu-popup');
    onSubmenuOpenChange.mockClear();

    actionsRef.current!.close();
    flush();

    await waitFor(() => {
      expect(screen.queryByTestId('submenu-popup')).toBe(null);
    });
    expect(onSubmenuOpenChange).toHaveBeenCalledTimes(1);
    expect(onSubmenuOpenChange.mock.calls[0][0]).toBe(false);
    expect(onSubmenuOpenChange.mock.calls[0][1].reason).toBe(REASONS.imperativeAction);
  });

  positionerConformanceTests({
    render,
    viewport: true,
    createComponent: (props) => (
      <Menu.Root {...props.root}>
        <Trigger {...props.trigger}>Trigger</Trigger>
        <Menu.Portal>
          <Menu.Positioner {...props.positioner}>
            <Menu.Popup {...props.popup}>
              {props.viewport ? <Menu.Viewport>Popup</Menu.Viewport> : 'Popup'}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ),
  });
});
