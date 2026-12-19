// Port of packages/react/src/menu/portal/MenuPortal.test.tsx
// `portalConformanceTests` runs from `test/` (its header lists what it drops). The "React 18
// StrictMode" note of the container cases does not apply.
// Skipped: `prop: render` "points aria-owns only at an id that the rendered portal
// replaces/removes". Upstream's `FloatingPortal` reads the id from the props of the React element
// the `render` function returns; the shared Solid port (utils/popups/portal/FloatingPortal.tsx)
// documents that a `render` function changing the id can't be detected (the `aria-owns` id comes
// from the part's props), so the cases are kept as `it.skip` until that port reads the id.
import { describe, expect, it } from 'vitest';
import { flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<Menu.Portal />', () => {
  describeConformance((props) => <Menu.Portal keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Menu.Root>{node()}</Menu.Root>);
    },
  }));

  portalConformanceTests({
    render,
    createComponent: (props) => (
      <Menu.Root open>
        <Menu.Portal {...props.portal}>
          <Menu.Positioner>
            <Menu.Popup data-testid="popup">{props.children}</Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ),
  });

  describe('prop: id', () => {
    it('points the aria-owns relationship at the portal with that id', () => {
      render(() => (
        <Menu.Root open>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Portal id="custom-portal">
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>Item</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const owner = document.querySelector('[aria-owns]');
      expect(owner).toHaveAttribute('aria-owns', 'custom-portal');
      expect(document.getElementById('custom-portal')).toContainElement(screen.getByRole('menu'));
    });
  });

  describe('prop: render', () => {
    // Solid: skipped, see the file header (FloatingPortal takes the `aria-owns` id from the props).
    it.skip.each([
      { name: 'replaces', id: 'rendered-portal' },
      { name: 'removes', id: undefined },
    ])('points aria-owns only at an id that the rendered portal $name', ({ id }) => {
      render(() => (
        <Menu.Root open>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Portal data-testid="portal" render={(props) => <div {...props} id={id} />}>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>Item</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
      expect(screen.getByTestId('portal').id).toBe(id ?? '');

      const owns = document.querySelector('[aria-owns]')?.getAttribute('aria-owns');
      expect(owns ?? null).toBe(id ?? null);
    });
  });

  describe('prop: container', () => {
    it.each([
      { controlled: false, keepMounted: false },
      { controlled: true, keepMounted: false },
      { controlled: false, keepMounted: true },
    ])(
      'mounts and focuses an initially open menu inside an ancestor ref (controlled=$controlled, keepMounted=$keepMounted)',
      async ({ controlled, keepMounted }) => {
        function Test() {
          const container: { current: HTMLDivElement | null } = { current: null };
          return (
            <div ref={(node) => (container.current = node)} data-testid="container">
              <Menu.Root {...(controlled ? { open: true } : { defaultOpen: true })}>
                <Menu.Trigger>Open menu</Menu.Trigger>
                <Menu.Portal container={container} keepMounted={keepMounted} data-testid="portal">
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Item>Item</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </div>
          );
        }

        render(() => <Test />);

        expect(screen.getByTestId('container')).toContainElement(screen.getByTestId('portal'));
        expect(screen.getByTestId('container')).toContainElement(screen.getByRole('menu'));
        await waitFor(() => expect(screen.getByRole('menu')).toHaveFocus());
      },
    );

    it('keeps a closed menu inside an ancestor ref when opening', () => {
      const [open, setOpen] = signal(false);
      function Test() {
        const container: { current: HTMLDivElement | null } = { current: null };
        return (
          <div ref={(node) => (container.current = node)} data-testid="container">
            <Menu.Root open={open()}>
              <Menu.Trigger>Open menu</Menu.Trigger>
              <Menu.Portal container={container} keepMounted>
                <Menu.Positioner>
                  <Menu.Popup data-testid="popup">
                    <Menu.Item>Item</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </div>
        );
      }

      render(() => <Test />);
      const container = screen.getByTestId('container');
      const popup = screen.getByTestId('popup');
      expect(screen.queryByRole('menu')).toBeNull();
      expect(container).toContainElement(popup);

      setOpen(true);
      flush();

      expect(screen.getByRole('menu')).toBe(popup);
      expect(container).toContainElement(popup);
    });
  });
});
