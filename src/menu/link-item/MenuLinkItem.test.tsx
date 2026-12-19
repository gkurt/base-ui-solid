// Port of packages/react/src/menu/link-item/MenuLinkItem.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()`. Upstream's cases are
// browser-only (`it.skipIf(isJSDOM)`) and use react-router. They run here in JSDOM with plain links
// whose click handler records the navigation instead of a router.
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.LinkItem />', () => {
  describeConformance((props) => <Menu.LinkItem {...props} />, () => ({
    refInstanceof: window.HTMLAnchorElement,
    render: (node) => {
      return render(() => <Menu.Root open>{node()}</Menu.Root>);
    },
  }));

  it('renders an anchor with the `menuitem` role', () => {
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.LinkItem href="/one">link</Menu.LinkItem>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const link = screen.getByRole('menuitem');
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/one');
  });

  describe('rendering links', () => {
    function renderLinks(labels: [string, string]) {
      const [location, setLocation] = createSignal('/');
      const navigate = (to: string) => (event: MouseEvent) => {
        event.preventDefault();
        setLocation(to);
      };
      render(() => (
        <>
          <div data-testid="location">{location()}</div>
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.LinkItem href="/" onClick={navigate('/')}>
                    {labels[0]}
                  </Menu.LinkItem>
                  <Menu.LinkItem href="/two" onClick={navigate('/two')}>
                    {labels[1]}
                  </Menu.LinkItem>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </>
      ));
      return screen.getByTestId('location');
    }

    async function focus(element: HTMLElement) {
      element.focus();
      flush();
      await waitFor(() => {
        expect(element).toHaveFocus();
      });
    }

    it('activates with Enter and Space', async () => {
      const user = userEvent.setup();
      const locationDisplay = renderLinks(['link 1', 'link 2']);
      const [link1, link2] = screen.getAllByRole('menuitem');

      expect(locationDisplay).toHaveTextContent('/');

      await focus(link2);
      await user.keyboard('[Enter]');
      flush();
      expect(locationDisplay).toHaveTextContent('/two');

      await focus(link1);
      await user.keyboard('[Enter]');
      flush();
      expect(locationDisplay).toHaveTextContent(/^\/$/);

      await focus(link2);
      await user.keyboard('[Space]');
      flush();
      expect(locationDisplay).toHaveTextContent('/two');

      await focus(link1);
      await user.keyboard('[Space]');
      flush();
      expect(locationDisplay).toHaveTextContent(/^\/$/);
    });

    it('does not navigate when Space is pressed during an active typeahead session', async () => {
      const user = userEvent.setup();
      const locationDisplay = renderLinks(['Item One', 'Item Two']);
      const [link1, link2] = screen.getAllByRole('menuitem');

      await focus(link1);

      await user.keyboard('Item T');

      await waitFor(() => {
        expect(link2).toHaveFocus();
      });

      expect(locationDisplay).toHaveTextContent(/^\/$/);

      await user.keyboard('[Space]');
      flush();
      expect(locationDisplay).toHaveTextContent(/^\/$/);
    });
  });
});
