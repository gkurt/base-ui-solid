// Port of packages/react/src/menu/submenu-trigger/MenuSubmenuTrigger.screenReaderPress.test.tsx
// Solid: upstream skips this suite under jsdom because `isVirtualPointerEvent` returns `false`
// there (`platform.env.jsdom`). Here the platform module is mocked with `env.jsdom` off so the
// virtual press is detected, and the suite runs under jsdom. `createRenderer`'s `user` becomes
// `@testing-library/user-event` with a flush after each action; `act` becomes `flush`.
import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'solid-js';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render as baseRender, screen, waitFor } from 'test-utils';
import { pressWithScreenReader } from '../../../test/pointer';
import { Menu } from '..';

vi.mock('../../base-utils/platform', async () => {
  const actual =
    await vi.importActual<typeof import('../../base-utils/platform')>('../../base-utils/platform');

  return {
    ...actual,
    platform: {
      ...actual.platform,
      env: { ...actual.platform.env, jsdom: false },
    },
  };
});

function render(ui: () => any) {
  const userEventInstance = userEvent.setup();
  const result = baseRender(ui);
  const user = {
    async click(element: Element) {
      await userEventInstance.click(element);
      flush();
    },
  };
  return { ...result, user };
}

function Test(props: { submenuTriggerProps?: ComponentProps<typeof Menu.SubmenuTrigger> }) {
  return (
    <Menu.Root>
      <Menu.Trigger>Open menu</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner>
          <Menu.Popup data-testid="parent-menu">
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger data-testid="submenu-trigger" {...props.submenuTriggerProps}>
                More
              </Menu.SubmenuTrigger>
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

function fireScreenReaderMouseDown(element: Element) {
  fireEvent.pointerDown(element, {
    pointerType: 'mouse',
    width: 1,
    height: 1,
    pressure: 0,
    detail: 0,
    buttons: 0,
  });
  fireEvent.mouseDown(element, { detail: 0 });
}

async function waitForFrames(count = 2) {
  for (let i = 0; i < count; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
    flush();
  }
}

describe('<Menu.SubmenuTrigger /> with a screen reader press', () => {
  it('toggles the submenu on repeated screen reader activation with the default `openOnHover`', async () => {
    const { user } = render(() => <Test />);

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const submenuTrigger = await screen.findByTestId('submenu-trigger');

    pressWithScreenReader(submenuTrigger);

    // Let opening focus settle before activating again.
    await screen.findByTestId('submenu');
    await waitForFrames();

    pressWithScreenReader(submenuTrigger);

    await waitFor(() => {
      expect(screen.queryByTestId('submenu')).toBe(null);
    });
    expect(screen.getByTestId('parent-menu')).not.toBe(null);
    await waitForFrames();

    pressWithScreenReader(submenuTrigger);

    expect(await screen.findByTestId('submenu')).not.toBe(null);
    await waitForFrames();
    expect(screen.getByTestId('parent-menu')).not.toBe(null);
  });

  it('does not close the submenu on the trailing click of a screen reader press with `openOnHover={false}`', async () => {
    const { user } = render(() => <Test submenuTriggerProps={{ openOnHover: false }} />);

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const submenuTrigger = await screen.findByTestId('submenu-trigger');

    fireScreenReaderMouseDown(submenuTrigger);

    await screen.findByTestId('submenu');

    // The trailing click must not toggle the freshly opened submenu closed.
    fireEvent.click(submenuTrigger, { detail: 0 });
    await waitForFrames();

    expect(screen.queryByTestId('submenu')).not.toBe(null);
  });

  it('opens on a screen reader press without waiting a frame', async () => {
    const { user } = render(() => <Test />);

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const submenuTrigger = await screen.findByTestId('submenu-trigger');

    fireScreenReaderMouseDown(submenuTrigger);

    // The reader re-syncs focus to its cursor right after the press, so the open cannot wait.
    expect(screen.queryByTestId('submenu')).not.toBe(null);
  });

  it('reports the trigger, not a pressed descendant, as the opener', async () => {
    const onOpenChange = vi.fn();
    const { user } = render(() => (
      <Menu.Root>
        <Menu.Trigger>Open menu</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.SubmenuRoot onOpenChange={onOpenChange}>
                <Menu.SubmenuTrigger data-testid="submenu-trigger">
                  More <span data-testid="icon">▸</span>
                </Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup data-testid="submenu">
                      <Menu.Item>Alpha</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const submenuTrigger = await screen.findByTestId('submenu-trigger');

    pressWithScreenReader(screen.getByTestId('icon'));

    await screen.findByTestId('submenu');
    expect(onOpenChange).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ trigger: submenuTrigger }),
    );
  });

  it('ignores an ordinary mouse press with the default `openOnHover`', async () => {
    const { user } = render(() => <Test />);

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const submenuTrigger = await screen.findByTestId('submenu-trigger');

    // A real mouse press has a pressed button even when it reports no pressure.
    fireEvent.pointerDown(submenuTrigger, {
      pointerType: 'mouse',
      width: 1,
      height: 1,
      pressure: 0,
      detail: 0,
      buttons: 1,
    });
    fireEvent.mouseDown(submenuTrigger);
    fireEvent.click(submenuTrigger, { detail: 1 });

    await waitForFrames();

    expect(screen.queryByTestId('submenu')).toBe(null);
  });

  it('opens a filterable submenu from a filterable parent and focuses its input', async () => {
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root defaultOpen>
          <Menu.Trigger>Open menu</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter actions" />
                <Menu.List>
                  <Menu.Item>Share</Menu.Item>
                  <Menu.FilterProvider>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger data-testid="submenu-trigger">More</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup data-testid="submenu">
                            <Menu.Input aria-label="Filter more" />
                            <Menu.List>
                              <Menu.Item>Alpha</Menu.Item>
                            </Menu.List>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.FilterProvider>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    await waitFor(() => {
      expect(screen.getByRole('searchbox', { name: 'Filter actions' })).toHaveFocus();
    });
    const submenuTrigger = screen.getByTestId('submenu-trigger');

    pressWithScreenReader(submenuTrigger);

    expect(await screen.findByTestId('submenu')).not.toBe(null);
    await waitFor(() => {
      expect(screen.getByRole('searchbox', { name: 'Filter more' })).toHaveFocus();
    });
  });

  it('keeps focus in a kept-mounted filterable submenu opened by a screen reader press', async () => {
    render(() => (
      <Menu.FilterProvider>
        <Menu.Root defaultOpen>
          <Menu.Trigger>Open menu</Menu.Trigger>
          <Menu.Portal keepMounted>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Input aria-label="Filter actions" />
                <Menu.List>
                  <Menu.Item>Share</Menu.Item>
                  <Menu.FilterProvider>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger data-testid="submenu-trigger">More</Menu.SubmenuTrigger>
                      <Menu.Portal keepMounted>
                        <Menu.Positioner>
                          <Menu.Popup data-testid="submenu">
                            <Menu.Input aria-label="Filter more" />
                            <Menu.List>
                              <Menu.Item>Alpha</Menu.Item>
                            </Menu.List>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.FilterProvider>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
    ));

    await waitFor(() => {
      expect(screen.getByRole('searchbox', { name: 'Filter actions' })).toHaveFocus();
    });

    pressWithScreenReader(screen.getByTestId('submenu-trigger'));

    await waitFor(() => {
      expect(screen.getByRole('searchbox', { name: 'Filter more' })).toHaveFocus();
    });
    // The stale return-focus cleanup must not pull focus back to the parent input.
    await waitForFrames();
    expect(screen.getByRole('searchbox', { name: 'Filter more' })).toHaveFocus();
  });
});
