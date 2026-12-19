// Port of packages/react/src/menu/popup/MenuPopup.test.tsx
// `popupFocusConformanceTests` (shared suite in `test/`) runs at the end of the top-level describe.
// The direct ref check stays alongside `describeConformance`.
// Dropped:
// - "uses aria-labelledby from a render element": `render` takes no React element in Solid; the
//   label comes from the `aria-labelledby` prop instead (kept in that form).
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Errored, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Dialog } from '../../dialog';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { popupFocusConformanceTests } from '../../../test/popupFocusConformanceTests';

async function settle() {
  for (let i = 0; i < 3; i += 1) {
    await Promise.resolve();
    flush();
  }
}

describe('<Menu.Popup />', () => {
  describeConformance((props) => <Menu.Popup {...props} />, () => ({
    render: (node) => {
      return render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>{node()}</Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
    },
    refInstanceof: window.HTMLDivElement,
  }));

  it('renders a div and forwards its ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup ref={(node: HTMLDivElement) => (element = node)} />
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    expect(element).toBeInstanceOf(HTMLDivElement);
    expect(element).toBe(screen.getByRole('menu'));
  });

  it('throws when rendered outside Menu.Positioner', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Menu.Root open>
            <Menu.Popup />
          </Menu.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'MenuPositionerContext is missing. MenuPositioner parts must be placed within <Menu.Positioner>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('uses an aria-label instead of the trigger label', () => {
    render(() => (
      <Menu.Root open>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup aria-label="Commands" />
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const popup = screen.getByRole('menu', { name: 'Commands' });
    expect(popup).not.toHaveAttribute('aria-labelledby');
  });

  it('uses an aria-labelledby prop instead of the trigger label', () => {
    render(() => (
      <Menu.Root open>
        <span id="commands-label">Commands</span>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup render="section" aria-labelledby="commands-label" />
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    expect(screen.getByRole('menu', { name: 'Commands' })).toHaveAttribute(
      'aria-labelledby',
      'commands-label',
    );
  });

  it('enters the items at the list boundary when an arrow key leaves custom popup content', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root>
        <Menu.Trigger>Open</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <button type="button">Custom</button>
              <Menu.Item>One</Menu.Item>
              <Menu.Item>Two</Menu.Item>
              <Menu.Item>Three</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    await user.click(screen.getByRole('button', { name: 'Open' }));
    const one = await screen.findByRole('menuitem', { name: 'One' });
    one.focus();
    flush();
    await user.keyboard('[ArrowDown]');
    // Mid-list, so continuing from the highlight would reach Three instead.
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Two' })).toHaveFocus());

    screen.getByRole('button', { name: 'Custom' }).focus();
    flush();
    await user.keyboard('[ArrowDown]');

    await waitFor(() => expect(one).toHaveFocus());
  });

  it('moves focus into the items when the boundary item is already highlighted', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root>
        <Menu.Trigger>Open</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <a href="#profile">Profile</a>
              <Menu.Item>One</Menu.Item>
              <Menu.Item>Two</Menu.Item>
              <Menu.Item>Three</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    screen.getByRole('button', { name: 'Open' }).focus();
    flush();
    await user.keyboard('[Enter]');

    const one = await screen.findByRole('menuitem', { name: 'One' });
    await waitFor(() => expect(one).toHaveAttribute('data-highlighted'));
    screen.getByRole('link', { name: 'Profile' }).focus();
    flush();
    expect(one).toHaveAttribute('data-highlighted');

    await user.keyboard('[ArrowDown]');
    await waitFor(() => expect(one).toHaveFocus());

    await user.keyboard('[ArrowDown]');
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Two' })).toHaveFocus());
  });

  it('moves focus into the items when the last item is already highlighted', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root>
        <Menu.Trigger>Open</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <a href="#profile">Profile</a>
              <Menu.Item>One</Menu.Item>
              <Menu.Item>Two</Menu.Item>
              <Menu.Item>Three</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    screen.getByRole('button', { name: 'Open' }).focus();
    flush();
    await user.keyboard('[ArrowUp]');

    const three = await screen.findByRole('menuitem', { name: 'Three' });
    await waitFor(() => expect(three).toHaveAttribute('data-highlighted'));
    screen.getByRole('link', { name: 'Profile' }).focus();
    flush();
    expect(three).toHaveAttribute('data-highlighted');

    await user.keyboard('[ArrowUp]');
    await waitFor(() => expect(three).toHaveFocus());

    await user.keyboard('[ArrowUp]');
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Two' })).toHaveFocus());
  });

  it.each([
    { name: 'its trigger', live: false },
    // Live regions outside a modal stay exposed to assistive tech.
    { name: 'its trigger in a live region', live: true },
  ])(
    'does not move focus behind a modal dialog to $name when an item hides the menu trigger',
    async ({ live }) => {
      const user = userEvent.setup();
      function App() {
        const [step, setStep] = signal(1);
        const dialogTrigger = () => <Dialog.Trigger>Create</Dialog.Trigger>;
        return (
          <Dialog.Root>
            {live ? <div aria-live="polite">{dialogTrigger()}</div> : dialogTrigger()}
            <Dialog.Portal>
              <Dialog.Popup>
                <div hidden={step() !== 1}>
                  <Menu.Root>
                    <Menu.Trigger>Template</Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Positioner>
                        <Menu.Popup>
                          <Menu.Item onClick={() => setStep(2)}>Blank</Menu.Item>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.Root>
                </div>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        );
      }

      render(() => <App />);
      const dialogTrigger = screen.getByRole('button', { name: 'Create' });
      await user.click(dialogTrigger);
      await user.click(await screen.findByRole('button', { name: 'Template' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Blank' }));

      await waitFor(() => {
        expect(screen.queryByRole('menuitem', { name: 'Blank' })).toBe(null);
      });
      await settle();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(dialogTrigger).not.toHaveFocus();
    },
  );

  it('keeps focus on an input that autofocuses when the trigger is hidden as the menu closes', async () => {
    const user = userEvent.setup();
    function App() {
      const [renaming, setRenaming] = signal(false);
      const renameRequested = { current: false };
      return (
        <div>
          <Menu.Root>
            <Menu.Trigger>Other</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Item>Item</Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
          <Show when={renaming()}>
            <input aria-label="Name" autofocus />
          </Show>
          <Menu.Root
            onOpenChangeComplete={(open) => {
              if (!open && renameRequested.current) {
                renameRequested.current = false;
                setRenaming(true);
              }
            }}
          >
            <Menu.Trigger hidden={renaming()}>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Item
                    onClick={() => {
                      renameRequested.current = true;
                    }}
                  >
                    Rename
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      );
    }

    render(() => <App />);
    // Leaves the other trigger in the return-focus history.
    await user.click(screen.getByRole('button', { name: 'Other' }));
    await screen.findByRole('menuitem', { name: 'Item' });
    await user.keyboard('[Escape]');
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Item' })).toBe(null);
    });

    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));

    const input = await screen.findByRole('textbox', { name: 'Name' });
    // Solid: jsdom does not implement `autofocus`; focus it as the browser would on insertion.
    input.focus();
    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBe(null);
    });
    await settle();
    expect(input).toHaveFocus();
  });

  describe('prop: finalFocus', () => {
    it('receives the interaction type of the item press that closed the menu', async () => {
      const user = userEvent.setup();
      const finalFocus = vi.fn(() => true);

      render(() => (
        <Menu.Root>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup finalFocus={finalFocus}>
                <Menu.Item>Close</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByText('Open');

      await user.click(trigger);
      const item = await screen.findByText('Close');
      fireEvent.pointerDown(item, { pointerType: 'mouse' });
      fireEvent.click(item, { detail: 1 });
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(finalFocus).toHaveBeenLastCalledWith('mouse');

      await user.keyboard('{Enter}');
      await screen.findByText('Close');
      await user.keyboard('{Enter}');
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });
      expect(finalFocus).toHaveBeenLastCalledWith('keyboard');
    });

    it('receives the mouse interaction type after a drag-release item selection', async () => {
      const finalFocus = vi.fn(() => true);

      render(() => (
        <Menu.Root>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup finalFocus={finalFocus}>
                <Menu.Item>Close</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByText('Open');
      fireEvent.mouseDown(trigger);
      const item = await screen.findByText('Close');

      // Drag-release selection is only armed 200ms after the trigger press.
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
      flush();
      fireEvent.mouseUp(item);

      await waitFor(() => {
        expect(screen.queryByText('Close')).toBe(null);
      });
      expect(finalFocus).toHaveBeenLastCalledWith('mouse');
    });
  });

  describe('data-instant', () => {
    function NestedMenu(props: { keepSubmenuMounted?: boolean }) {
      return (
        <Menu.Root>
          <Menu.Trigger>Open</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup data-testid="popup">
                <Menu.Item>Item</Menu.Item>
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger data-testid="submenu-trigger">More</Menu.SubmenuTrigger>
                  <Menu.Portal keepMounted={props.keepSubmenuMounted}>
                    <Menu.Positioner>
                      <Menu.Popup data-testid="submenu-popup">
                        <Menu.Item>Sub item</Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      );
    }

    it('is absent when the menu is opened with a mouse click', async () => {
      const user = userEvent.setup();
      render(() => <NestedMenu />);

      await user.click(screen.getByRole('button', { name: 'Open' }));

      const popup = await screen.findByTestId('popup');
      expect(popup).not.toHaveAttribute('data-instant');
    });

    it('is "click" when the menu is opened with an arrow key', async () => {
      const user = userEvent.setup();
      render(() => <NestedMenu />);

      const trigger = screen.getByRole('button', { name: 'Open' });
      trigger.focus();
      flush();
      await user.keyboard('[ArrowDown]');

      const popup = await screen.findByTestId('popup');
      expect(popup).toHaveAttribute('data-instant', 'click');
    });

    it('is "click" when a submenu is opened with an arrow key', async () => {
      const user = userEvent.setup();
      render(() => <NestedMenu />);

      await user.click(screen.getByRole('button', { name: 'Open' }));
      const submenuTrigger = await screen.findByTestId('submenu-trigger');
      await user.keyboard('[ArrowDown]');
      // Solid: wait for the first item's (frame-deferred) focus before moving on.
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Item' })).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(submenuTrigger).toHaveFocus();
      });

      await user.keyboard('[ArrowRight]');

      const submenuPopup = await screen.findByTestId('submenu-popup');
      expect(submenuPopup).toHaveAttribute('data-instant', 'click');
    });

    it('is "dismiss" when a submenu is closed with an arrow key', async () => {
      const user = userEvent.setup();
      render(() => <NestedMenu keepSubmenuMounted />);

      await user.click(screen.getByRole('button', { name: 'Open' }));
      const submenuTrigger = await screen.findByTestId('submenu-trigger');
      await user.keyboard('[ArrowDown]');
      // Solid: wait for the first item's (frame-deferred) focus before moving on.
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Item' })).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(submenuTrigger).toHaveFocus();
      });

      // Open with Enter so the starting instant value differs from the close value.
      await user.keyboard('[Enter]');
      const submenuPopup = screen.getByTestId('submenu-popup');
      await waitFor(() => {
        expect(submenuPopup).toHaveAttribute('data-open');
      });
      expect(submenuPopup).toHaveAttribute('data-instant', 'click');
      // Solid: wait for the submenu's (frame-deferred) first-item focus, as upstream's `act` does.
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Sub item' })).toHaveFocus();
      });

      await user.keyboard('[ArrowLeft]');

      await waitFor(() => {
        expect(submenuPopup).toHaveAttribute('data-closed');
      });
      expect(submenuPopup).toHaveAttribute('data-instant', 'dismiss');
    });
  });
  popupFocusConformanceTests({
    initialFocus: false,
    restoreFocus: 'tabbable',
    createComponent: (props) => (
      <Menu.Root open={props.open} onOpenChange={(open) => props.onOpenChange?.(open)}>
        <Menu.Trigger>Open</Menu.Trigger>
        <Menu.Portal keepMounted={props.keepMounted}>
          <Menu.Positioner>
            <Menu.Popup data-testid={props['data-testid']} finalFocus={props.finalFocus}>
              {props.children}
              <Menu.Item>Close</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ),
  });
});
