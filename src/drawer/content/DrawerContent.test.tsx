// Port of packages/react/src/drawer/content/DrawerContent.test.tsx
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Drawer } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Drawer.Content />', () => {
  describeConformance((props) => <Drawer.Content {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) =>
      render(() => (
        <Drawer.Root open>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>{node()}</Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      )),
  }));

  it('does not add public swipe-ignore attributes', () => {
    render(() => (
      <Drawer.Root open>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup>
              <Drawer.Content data-testid="content">Content</Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    expect(screen.getByTestId('content')).toHaveAttribute('data-drawer-content', '');
    expect(screen.getByTestId('content')).not.toHaveAttribute('data-swipe-ignore');
    expect(screen.getByTestId('content')).not.toHaveAttribute('data-base-ui-swipe-ignore');
  });
});
