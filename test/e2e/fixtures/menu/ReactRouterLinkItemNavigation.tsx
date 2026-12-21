// Port of test/e2e/fixtures/menu/ReactRouterLinkItemNavigation.tsx
//
// Solid: `@solidjs/router` has no `Link` component; a router link is a plain anchor, and under the
// fixtures app's `explicitLinks` router it opts in with the `link` attribute. So
// `render={<Link to=… />}` becomes a render function returning `<a link>`. The file name is kept so
// the route (and test) match upstream's.
import { Menu } from 'solidjs-base-ui/menu';
import styles from './LinkItemNavigation.module.css';

export default function ReactRouterLinkItemNavigation() {
  return (
    <div class={styles.Page}>
      <h1 data-testid="page-heading" class={styles.Heading}>
        Menu with React Router Link Items
      </h1>

      <Menu.Root>
        <Menu.Trigger data-testid="menu-trigger" class={styles.Trigger}>
          Open Menu
        </Menu.Trigger>

        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup class={styles.Popup}>
              <Menu.LinkItem
                data-testid="link-one"
                href="/e2e-fixtures/menu/PageOne"
                render={(props) => <a link {...props} />}
                class={styles.LinkItem}
              >
                Page one
              </Menu.LinkItem>

              <Menu.LinkItem
                data-testid="link-two"
                href="/e2e-fixtures/menu/PageTwo"
                render={(props) => <a link {...props} />}
                class={styles.LinkItem}
              >
                Page two
              </Menu.LinkItem>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
