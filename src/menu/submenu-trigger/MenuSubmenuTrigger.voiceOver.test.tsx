// Port of packages/react/src/menu/submenu-trigger/MenuSubmenuTrigger.voiceOver.test.tsx
// Solid: `createRenderer`'s `user` becomes `@testing-library/user-event` with a flush after each
// action.
import { vi, describe, it, expect } from 'vitest';
import userEvent from '@testing-library/user-event';
import { flush, render as baseRender, screen, waitFor } from 'test-utils';
import { Menu } from '..';

// Kept in a separate file so the module mock doesn't leak into `MenuSubmenuTrigger.test.tsx`.
vi.mock('../../base-utils/platform', async () => {
  const actual =
    await vi.importActual<typeof import('../../base-utils/platform')>('../../base-utils/platform');

  return {
    ...actual,
    platform: {
      ...actual.platform,
      screenReader: { ...actual.platform.screenReader, voiceOver: true },
    },
  };
});

function Test() {
  return (
    <Menu.Root>
      <Menu.Trigger>Open menu</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner>
          <Menu.Popup>
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup data-testid="submenu">
                    <Menu.Item>Alpha</Menu.Item>
                    <Menu.Item>Beta</Menu.Item>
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

function render(ui: () => any) {
  const userEventInstance = userEvent.setup();
  const result = baseRender(ui);
  const user = {
    async click(element: Element) {
      await userEventInstance.click(element);
      flush();
    },
    async keyboard(keys: string) {
      await userEventInstance.keyboard(keys);
      flush();
    },
  };
  return { ...result, user };
}

describe('<Menu.SubmenuTrigger /> with VoiceOver', () => {
  it('omits the expanded state when the submenu is opened with ArrowRight', async () => {
    const { user } = render(() => <Test />);

    await user.keyboard('[Tab]');
    await user.keyboard('[Enter]');

    const submenuTrigger = await screen.findByRole('menuitem', { name: 'More' });
    await waitFor(() => {
      expect(submenuTrigger).toHaveFocus();
    });
    expect(submenuTrigger).toHaveAttribute('aria-expanded', 'false');

    await user.keyboard('[ArrowRight]');

    await screen.findByTestId('submenu');
    // Focus moves into the submenu; this is the announcement VoiceOver must not talk over.
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
    });

    expect(submenuTrigger).not.toHaveAttribute('aria-expanded');
    // The submenu is still discoverable through `aria-haspopup`.
    expect(submenuTrigger).toHaveAttribute('aria-haspopup', 'menu');
  });

  it('omits the expanded state when the submenu is opened with Enter', async () => {
    const { user } = render(() => <Test />);

    await user.keyboard('[Tab]');
    await user.keyboard('[Enter]');

    const submenuTrigger = await screen.findByRole('menuitem', { name: 'More' });
    await waitFor(() => {
      expect(submenuTrigger).toHaveFocus();
    });

    await user.keyboard('[Enter]');

    await screen.findByTestId('submenu');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
    });

    expect(submenuTrigger).not.toHaveAttribute('aria-expanded');
  });

  it('keeps the expanded state when the submenu is opened with a pointer', async () => {
    const { user } = render(() => <Test />);

    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    const submenuTrigger = await screen.findByRole('menuitem', { name: 'More' });
    await user.click(submenuTrigger);

    await screen.findByTestId('submenu');

    // Focus stays on the trigger, so there is no item announcement to talk over.
    expect(submenuTrigger).toHaveAttribute('aria-expanded', 'true');
  });
});
