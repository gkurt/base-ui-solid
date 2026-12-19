// Port of packages/react/src/menu/viewport/MenuViewport.test.tsx
// Dropped: `viewportConformanceTests` (React conformance suite; the shared viewport logic is
// covered by `usePopupViewport`'s own tests). A smoke test of the part stays alongside
// `describeConformance`.
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.Viewport />', () => {
  describeConformance((props) => <Menu.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Menu.Root open>
          <Menu.Trigger>Trigger</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>{node()}</Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
    },
  }));

  it('renders a div inside the popup and forwards its ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Menu.Root open>
        <Menu.Trigger>Trigger</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Viewport
                data-testid="viewport"
                ref={(node: HTMLDivElement) => (element = node)}
              >
                <Menu.Item>Item</Menu.Item>
              </Menu.Viewport>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const viewport = screen.getByTestId('viewport');
    expect(element).toBeInstanceOf(HTMLDivElement);
    expect(screen.getByRole('menu')).toContainElement(viewport);
    expect(viewport).toContainElement(screen.getByRole('menuitem'));
  });

  it('renders the payload of the active detached trigger', async () => {
    const user = userEvent.setup();
    const handle = new Menu.Handle<string>();
    render(() => (
      <div>
        <Menu.Trigger handle={handle} payload="one">
          One
        </Menu.Trigger>
        <Menu.Trigger handle={handle} payload="two">
          Two
        </Menu.Trigger>
        <Menu.Root handle={handle}>
          {(arg: { payload: string | undefined }) => (
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Viewport data-testid="viewport">
                    <span data-testid="content">{arg.payload}</span>
                  </Menu.Viewport>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          )}
        </Menu.Root>
      </div>
    ));

    await user.click(screen.getByRole('button', { name: 'One' }));
    await waitFor(() => {
      expect(screen.getByTestId('content')).toHaveTextContent('one');
    });

    await user.click(screen.getByRole('button', { name: 'Two' }));
    await waitFor(() => {
      expect(screen.getByTestId('content')).toHaveTextContent('two');
    });
  });
});
