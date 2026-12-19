// Port of packages/react/src/menu/link-item/MenuLinkItem.test.tsx
//
// Solid: `render(() => ...)` from `test-utils`; `act(...)` becomes `flush()`; `render={<Link />}`
// becomes a render function. Cases gated `skipIf(isJSDOM)` upstream keep the gate and run in a real
// browser (`VITEST_ENV=chromium`).
//
// Upstream renders the links with react-router's `MemoryRouter`/`Routes`/`Link`. No Solid router is
// installed here, so `MemoryRouter`, `Routes`, `Route`, `Link` and `useLocation` below are minimal
// in-memory stand-ins with the same contract: `Link` renders an `<a href>` whose primary click
// (after the element's own `onClick`) is `preventDefault`ed and pushes the path to the in-memory
// location, so the test frame is never navigated.
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createContext, createSignal, omit, Show, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { isJSDOM } from '../../base-utils/testUtils';
import { describeConformance } from '../../../test/describeConformance';

const RouterContext = createContext<{ pathname: () => string; navigate: (to: string) => void }>();

function MemoryRouter(props: { initialEntries: string[]; children: JSX.Element }) {
  const [pathname, setPathname] = createSignal(props.initialEntries[0]);
  return (
    <RouterContext value={{ pathname, navigate: setPathname }}>{props.children}</RouterContext>
  );
}

function useLocation() {
  const router = useContext(RouterContext)!;
  return {
    get pathname() {
      return router.pathname();
    },
  };
}

function Routes(props: { children: JSX.Element }) {
  return <>{props.children}</>;
}

function Route(props: { path: string; element: () => JSX.Element }) {
  const location = useLocation();
  return <Show when={location.pathname === props.path}>{props.element()}</Show>;
}

function Link(props: JSX.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const router = useContext(RouterContext)!;
  const anchorProps = omit(props, 'to', 'onClick');
  return (
    <a
      {...anchorProps}
      href={props.to}
      onClick={(event: MouseEvent) => {
        (props.onClick as ((event: MouseEvent) => void) | undefined)?.(event);
        if (
          !event.defaultPrevented &&
          event.button === 0 &&
          !(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)
        ) {
          event.preventDefault();
          router.navigate(props.to);
        }
      }}
    />
  );
}

describe('<Menu.LinkItem />', () => {
  describeConformance((props) => <Menu.LinkItem {...props} />, () => ({
    refInstanceof: window.HTMLAnchorElement,
    render: (node) => {
      return render(() => <Menu.Root open>{node()}</Menu.Root>);
    },
  }));

  describe('rendering links', () => {
    function One() {
      return <div>page one</div>;
    }
    function Two() {
      return <div>page two</div>;
    }
    function LocationDisplay() {
      const location = useLocation();
      return <div data-testid="location">{location.pathname}</div>;
    }

    it.skipIf(isJSDOM)('react-router <Link> activates with Enter and Space', async () => {
      const user = userEvent.setup();
      render(() => (
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={() => <One />} />
            <Route path="/two" element={() => <Two />} />
          </Routes>

          <LocationDisplay />

          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.LinkItem render={(props) => <Link to="/" {...props} />}>link 1</Menu.LinkItem>
                  <Menu.LinkItem render={(props) => <Link to="/two" {...props} />}>
                    link 2
                  </Menu.LinkItem>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </MemoryRouter>
      ));

      const [link1, link2] = screen.getAllByRole('menuitem');

      const locationDisplay = screen.getByTestId('location');

      expect(screen.getByText(/page one/i)).not.toBe(null);

      expect(locationDisplay).toHaveTextContent('/');

      link2.focus();
      flush();

      await waitFor(() => {
        expect(link2).toHaveFocus();
      });

      await user.keyboard('[Enter]');
      flush();

      expect(locationDisplay).toHaveTextContent('/two');

      expect(screen.getByText(/page two/i)).not.toBe(null);

      link1.focus();
      flush();

      await waitFor(() => {
        expect(link1).toHaveFocus();
      });

      await user.keyboard('[Enter]');
      flush();

      expect(screen.getByText(/page one/i)).not.toBe(null);

      expect(locationDisplay).toHaveTextContent('/');

      link2.focus();
      flush();

      await waitFor(() => {
        expect(link2).toHaveFocus();
      });

      await user.keyboard('[Space]');
      flush();

      expect(locationDisplay).toHaveTextContent('/two');

      expect(screen.getByText(/page two/i)).not.toBe(null);

      link1.focus();
      flush();

      await waitFor(() => {
        expect(link1).toHaveFocus();
      });

      await user.keyboard('[Space]');
      flush();

      expect(screen.getByText(/page one/i)).not.toBe(null);

      expect(locationDisplay).toHaveTextContent('/');
    });

    it.skipIf(isJSDOM)(
      'does not navigate when Space is pressed during an active typeahead session',
      async () => {
        const user = userEvent.setup();
        render(() => (
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route path="/" element={() => <One />} />
              <Route path="/two" element={() => <Two />} />
            </Routes>

            <LocationDisplay />

            <Menu.Root open>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.LinkItem render={(props) => <Link to="/" {...props} />}>
                      Item One
                    </Menu.LinkItem>
                    <Menu.LinkItem render={(props) => <Link to="/two" {...props} />}>
                      Item Two
                    </Menu.LinkItem>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </MemoryRouter>
        ));

        const [link1, link2] = screen.getAllByRole('menuitem');
        const locationDisplay = screen.getByTestId('location');

        link1.focus();
        flush();

        await waitFor(() => {
          expect(link1).toHaveFocus();
        });

        await user.keyboard('Item T');

        await waitFor(() => {
          expect(link2).toHaveFocus();
        });

        expect(locationDisplay).toHaveTextContent('/');

        await user.keyboard('[Space]');
        flush();
        expect(locationDisplay).toHaveTextContent('/');
      },
    );
  });
});
