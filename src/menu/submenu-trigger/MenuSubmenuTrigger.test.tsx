// Port of packages/react/src/menu/submenu-trigger/MenuSubmenuTrigger.test.tsx
// Solid: `render(() => ...)` from `test-utils`; `act(...)` becomes `flush()`; `render={<button />}`
// becomes a render function. Cases gated on `isJSDOM` upstream keep the gate (`skipIf(isJSDOM)`
// cases run in a real browser with `VITEST_ENV=chromium`).
//
// Dropped (React-only):
// - prop: disabled > warns without an owner stack when React cannot provide one
//   (`SafeReact.captureOwnerStack`, React owner stacks)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Errored } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { DirectionProvider } from '../../direction-provider';
import { useMenuRootContext } from '../root/MenuRootContext';
import type { MenuStore } from '../store/MenuStore';
import { Menu } from '..';
import { isJSDOM } from '../../base-utils/testUtils';
import { describeConformance } from '../../../test/describeConformance';

type TextDirection = 'ltr' | 'rtl';

async function waitForAnimationFrame() {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
  flush();
}

async function settle() {
  for (let i = 0; i < 3; i += 1) {
    await Promise.resolve();
    flush();
  }
}

function renderError(element: () => any) {
  render(() => (
    <Errored
      fallback={(error) => (
        <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
      )}
    >
      {element()}
    </Errored>
  ));
  return screen.getByTestId('error');
}

describe('<Menu.SubmenuTrigger />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  afterEach(waitForAnimationFrame);

  it.skipIf(isJSDOM).each(['Enter', 'Space'])(
    'keeps a hover-opened submenu open when pressing %s',
    async (key) => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root>
          <Menu.Trigger>Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup data-testid="parent-menu">
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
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

      await user.click(screen.getByRole('button', { name: 'Actions' }));
      const trigger = await screen.findByRole('menuitem', { name: 'More' });
      await user.hover(trigger);
      await screen.findByTestId('submenu');
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });

      await user.keyboard(`[${key}]`);
      await waitForAnimationFrame();

      expect(screen.getByTestId('submenu')).not.toBe(null);
      expect(screen.getByTestId('parent-menu')).not.toBe(null);
    },
  );

  it.skipIf(isJSDOM)('closes a touch-opened submenu on a second tap', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root defaultOpen>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup data-testid="parent-menu">
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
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

    const trigger = screen.getByRole('menuitem', { name: 'More' });
    await user.pointer({ target: trigger, keys: '[TouchA]' });
    await screen.findByTestId('submenu');
    await waitForAnimationFrame();

    await user.pointer({ target: trigger, keys: '[TouchA]' });

    await waitFor(() => {
      expect(screen.queryByTestId('submenu')).toBe(null);
    });
    expect(screen.getByTestId('parent-menu')).not.toBe(null);
  });

  it('keeps a submenu open on direct trigger focus but closes it on guard return', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup data-testid="parent-menu">
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup data-testid="submenu">
                      <Menu.Item>Alpha</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
              <Menu.Item>Play Next</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    await user.keyboard('[Tab][Enter]');
    const trigger = await screen.findByRole('menuitem', { name: 'More' });
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
    await user.keyboard('[ArrowRight]');
    const item = await screen.findByRole('menuitem', { name: 'Alpha' });
    await waitFor(() => {
      expect(item).toHaveFocus();
    });

    trigger.focus();
    await settle();
    expect(screen.getByTestId('submenu')).not.toBe(null);

    item.focus();
    flush();

    const submenu = screen.getByTestId('submenu');
    const guard = submenu.parentElement?.querySelector<HTMLElement>(
      '[data-base-ui-focus-guard][data-type="inside"]',
    );
    expect(guard).toBeTruthy();

    guard?.focus();
    flush();
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submenu')).toBe(null);
    });
    expect(screen.getByTestId('parent-menu')).not.toBe(null);

    await user.keyboard('[ArrowDown]');
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: 'Play Next' })).toHaveFocus();
    });
  });

  it.skipIf(isJSDOM)(
    'closes a submenu when its focus guard is in a shadow-root portal',
    async () => {
      const host = document.createElement('div');
      document.body.append(host);
      const shadowRoot = host.attachShadow({ mode: 'open' });

      try {
        const user = userEvent.setup();
        render(() => (
          <Menu.Root>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup data-testid="parent-menu">
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
                    <Menu.Portal container={shadowRoot}>
                      <Menu.Positioner>
                        <Menu.Popup data-testid="submenu">
                          <Menu.Item>Alpha</Menu.Item>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.SubmenuRoot>
                  <Menu.Item>Play Next</Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ));

        await user.keyboard('[Tab][Enter]');
        const trigger = await screen.findByRole('menuitem', { name: 'More' });
        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });
        await user.keyboard('[ArrowRight]');
        await waitFor(() => {
          expect(shadowRoot.activeElement?.textContent).toBe('Alpha');
        });

        const submenu = shadowRoot.querySelector<HTMLElement>('[data-testid="submenu"]');
        const guard = submenu?.parentElement?.querySelector<HTMLElement>(
          '[data-base-ui-focus-guard][data-type="inside"]',
        );
        expect(guard).toBeTruthy();

        const item = shadowRoot.querySelector<HTMLElement>('[role="menuitem"]');
        trigger.focus();
        flush();
        await settle();
        expect(shadowRoot.querySelector('[data-testid="submenu"]')).not.toBe(null);

        item?.focus();
        flush();
        guard?.focus();
        flush();
        await waitFor(() => {
          expect(trigger).toHaveFocus();
        });
        await waitFor(() => {
          expect(shadowRoot.querySelector('[data-testid="submenu"]')).toBe(null);
        });
        expect(screen.getByTestId('parent-menu')).not.toBe(null);

        await user.keyboard('[ArrowDown]');
        await waitFor(() => {
          expect(screen.getByRole('menuitem', { name: 'Play Next' })).toHaveFocus();
        });
      } finally {
        host.remove();
      }
    },
  );

  describeConformance((props) => <Menu.SubmenuTrigger {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    button: true,
    render(node) {
      return render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.SubmenuRoot>{node()}</Menu.SubmenuRoot>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
    },
  }));

  it('follows a submenu trigger id change', () => {
    const storeRef: { current: MenuStore<unknown> | null } = { current: null };
    const [id, setId] = signal('first');

    function StoreProbe() {
      storeRef.current = useMenuRootContext().store;
      return null;
    }

    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.SubmenuRoot>
                <StoreProbe />
                <Menu.SubmenuTrigger id={id()}>More</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Item>Monthly</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const submenuTrigger = screen.getByText('More');
    expect(storeRef.current!.context.triggerElements.getById('first')).toBe(submenuTrigger);

    setId('second');
    flush();

    expect(storeRef.current!.context.triggerElements.getById('first')).toBeUndefined();
    expect(storeRef.current!.context.triggerElements.getById('second')).toBe(submenuTrigger);
    expect(storeRef.current!.context.triggerElements.size).toBe(1);
  });

  it('throws when rendered outside Menu.SubmenuRoot', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(renderError(() => <Menu.SubmenuTrigger />)).toHaveTextContent(
        '<Menu.SubmenuTrigger> must be placed in <Menu.SubmenuRoot>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('throws when Menu.SubmenuRoot is rendered outside a menu', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(
        renderError(() => (
          <Menu.SubmenuRoot>
            <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger>
          </Menu.SubmenuRoot>
        )),
      ).toHaveTextContent('MenuRootContext is missing.');
    } finally {
      errorSpy.mockRestore();
    }
  });

  function TestComponent(props: { direction: TextDirection }) {
    return (
      <DirectionProvider direction={props.direction}>
        <Menu.Root open>
          <Menu.Trigger>Open menu</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>1</Menu.Item>
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger>2</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup>
                        <Menu.Item>2.1</Menu.Item>
                        <Menu.Item>2.2</Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </DirectionProvider>
    );
  }

  // Solid: an initially open menu focuses its popup a frame after mounting. A submenu opened before
  // that lands loses its own initial item focus, so the tests below wait for it first (upstream's
  // `act` render flushes it).
  async function waitForInitialFocus() {
    await waitFor(() => {
      expect(screen.getAllByRole('menu')[0]).toHaveFocus();
    });
  }

  it.each([
    { direction: 'ltr', openKey: 'ArrowRight' },
    { direction: 'rtl', openKey: 'ArrowLeft' },
  ] as const)(
    'opens the submenu with $openKey and highlights a single item in $direction direction',
    async ({ direction, openKey }) => {
      render(() => <TestComponent direction={direction} />);
      await waitForInitialFocus();
      const submenuTrigger = screen.getByText('2');

      fireEvent.focus(submenuTrigger);
      fireEvent.keyDown(submenuTrigger, { key: openKey });

      const submenuItem1 = await screen.findByText('2.1');

      await waitFor(() => {
        expect(submenuItem1).toHaveFocus();
      });

      // Only the first submenu item is highlighted; no other submenu or parent menu item is.
      const highlightedItems = screen
        .getAllByRole('menuitem')
        .filter((item) => item.hasAttribute('data-highlighted'));
      expect(highlightedItems).toEqual([submenuItem1]);
    },
  );

  it('sets tabIndex to 0 on the submenu trigger after opening the submenu with a keydown event', async () => {
    render(() => <TestComponent direction="ltr" />);
    await waitForInitialFocus();
    const submenuTrigger = screen.getByText('2');

    fireEvent.focus(submenuTrigger);
    fireEvent.keyDown(submenuTrigger, { key: 'ArrowRight' });

    await waitFor(() => {
      expect(submenuTrigger).toHaveAttribute('tabindex', '0');
    });
  });

  it('uses the label prop for text navigation', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Item>Alpha</Menu.Item>
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger data-testid="submenu-trigger" label="Reports">
                  More
                </Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Item>Monthly</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    fireEvent.focus(screen.getByText('Alpha'));
    await user.keyboard('r');

    await waitFor(() => {
      expect(screen.getByTestId('submenu-trigger')).toHaveFocus();
    });
  });

  it('does not open under a pointer resting over it after a keyboard open, until the pointer moves', async () => {
    render(() => (
      <Menu.Root>
        <Menu.Trigger>Open</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger delay={10}>More</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup data-testid="submenu">
                      <Menu.Item>Nested</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));
    const trigger = screen.getByRole('button', { name: 'Open' });
    trigger.focus();
    flush();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger, { detail: 0 });
    const submenuTrigger = await screen.findByRole('menuitem', { name: 'More' });

    // The popup appears under the resting pointer, which enters without moving.
    fireEvent.mouseEnter(submenuTrigger);
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    flush();
    expect(screen.queryByTestId('submenu')).toBe(null);

    fireEvent.mouseMove(submenuTrigger);
    await waitFor(() => {
      expect(screen.queryByTestId('submenu')).not.toBe(null);
    });
  });

  describe('prop: disabled', () => {
    it('should render with disabled attributes when disabled prop is set', () => {
      render(() => (
        <Menu.Root open>
          <Menu.Trigger>Open menu</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>1</Menu.Item>
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger disabled>Open submenu</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup data-testid="submenu-popup">
                        <Menu.Item>2.1</Menu.Item>
                        <Menu.Item>2.2</Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const submenuTrigger = screen.getByRole('menuitem', { name: 'Open submenu' });

      expect(submenuTrigger).toHaveAttribute('data-disabled');
      expect(submenuTrigger).toHaveAttribute('aria-disabled', 'true');
    });

    it('does not open on hover when disabled', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root open>
          <Menu.Trigger>Open menu</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>1</Menu.Item>
                <Menu.SubmenuRoot>
                  <Menu.SubmenuTrigger disabled delay={0}>
                    Open submenu
                  </Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner>
                      <Menu.Popup data-testid="submenu-popup">
                        <Menu.Item>2.1</Menu.Item>
                        <Menu.Item>2.2</Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const submenuTrigger = screen.getByRole('menuitem', { name: 'Open submenu' });

      await user.hover(submenuTrigger);
      await settle();

      expect(screen.queryByTestId('submenu-popup')).toBe(null);
    });

    it('should warn when a disabled element is detected via render prop with JSX element', () => {
      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockName('console.warn')
        .mockImplementation(() => {});
      try {
        render(() => (
          <Menu.Root open>
            <Menu.Trigger>Open menu</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Item>1</Menu.Item>
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger
                      nativeButton
                      render={(props) => <button {...props} type="button" disabled />}
                    >
                      Open submenu
                    </Menu.SubmenuTrigger>
                  </Menu.SubmenuRoot>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ));

        const baseUiWarnings = warnSpy.mock.calls.filter((args) =>
          String(args[0]).includes('Base UI:'),
        );
        expect(baseUiWarnings).toHaveLength(1);
        expect(baseUiWarnings[0][0]).toEqual(
          expect.stringContaining(
            'Base UI: A disabled element was detected on <Menu.SubmenuTrigger>. To properly disable the trigger, use the `disabled` prop on the component instead of setting it on the rendered element.',
          ),
        );
        expect(baseUiWarnings[0][0]).not.toContain('undefined');
      } finally {
        warnSpy.mockRestore();
      }
    });

    it.skipIf(!isJSDOM)('does not inspect rendered disabled elements in production', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const originalNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      try {
        render(() => (
          <Menu.Root open>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger
                      nativeButton
                      render={(props) => <button {...props} type="button" disabled />}
                    >
                      Open submenu
                    </Menu.SubmenuTrigger>
                  </Menu.SubmenuRoot>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ));

        expect(warnSpy).not.toHaveBeenCalled();
      } finally {
        process.env.NODE_ENV = originalNodeEnv;
        warnSpy.mockRestore();
      }
    });
  });

  // Solid-only: React calls the trigger's ref with `null` on unmount, which resets the submenu
  // store's `activeTriggerElement`.
  it('resets activeTriggerElement when the trigger unmounts', () => {
    let submenuStore!: MenuStore<unknown>;
    function Probe() {
      submenuStore = useMenuRootContext().store;
      return null;
    }
    const [show, setShow] = signal(true);
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.SubmenuRoot>
                <Probe />
                {show() ? <Menu.SubmenuTrigger>More</Menu.SubmenuTrigger> : null}
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));
    expect(submenuStore.state.activeTriggerElement).toBeInstanceOf(HTMLElement);

    setShow(false);
    flush();
    expect(submenuStore.state.activeTriggerElement).toBe(null);
  });
});
