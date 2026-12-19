// Port of packages/react/src/menu/trigger/MenuTrigger.test.tsx
//
// Solid: rewritten against `test-utils`. `act(...)` becomes `flush()`; the `clock` cases use vi fake
// timers. Cases gated `skipIf(isJSDOM)` upstream keep the gate and run in a real browser
// (`VITEST_ENV=chromium`).
// Not ported: MenuTrigger.react17.test.tsx (React 17 `useId` fallback and SSR hydration; React-only).
// `render={<X />}` element render props become `render={(props) => <X {...props} />}`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { Menubar } from '../../menubar';
import { Popover } from '../../popover';
import { Toggle } from '../../toggle';
import { ToggleGroup } from '../../toggle-group';
import { Toolbar } from '../../toolbar';
import { PATIENT_CLICK_THRESHOLD } from '../../internals/constants';
import { isJSDOM } from '../../base-utils/testUtils';
import { describeConformance } from '../../../test/describeConformance';

async function settle() {
  for (let i = 0; i < 3; i += 1) {
    await Promise.resolve();
    flush();
  }
}

describe('<Menu.Trigger />', () => {
  describeConformance((props) => <Menu.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render: (node) => {
      return render(() => <Menu.Root open>{node()}</Menu.Root>);
    },
  }));

  it('throws without Menu.Root or a handle', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Menu.Trigger />)).toThrow(
        '<Menu.Trigger> must be either used within a <Menu.Root> component or provided with a handle.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('allows a composed menubar trigger to prevent a press without losing its tab stop', async () => {
    const onOpenChange = vi.fn();
    let ref: HTMLElement | undefined;
    let renderRef: HTMLElement | undefined;
    let prevent = true;
    const user = userEvent.setup();
    render(() => (
      <Menubar>
        <Menu.Root onOpenChange={onOpenChange}>
          <Menu.Trigger
            ref={(element: HTMLElement) => {
              ref = element;
            }}
            render={(props: any) => (
              <button
                {...props}
                ref={(element: HTMLButtonElement) => {
                  props.ref?.(element);
                  renderRef = element;
                }}
                type="button"
              />
            )}
            onMouseDown={(event: any) => {
              if (prevent) {
                event.preventBaseUIHandler();
              }
            }}
          >
            File
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>New</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menubar>
    ));

    const trigger = screen.getByRole('menuitem', { name: 'File' });
    expect(ref).toBe(trigger);
    expect(renderRef).toBe(trigger);
    expect(trigger).toHaveAttribute('tabindex', '0');

    await user.click(trigger);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    flush();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute('tabindex', '0');

    prevent = false;
    await user.click(trigger);
    const menu = await screen.findByRole('menu');
    await waitFor(() => {
      expect(menu).toBeVisible();
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(ref).toBe(trigger);
  });

  describe.skipIf(isJSDOM)('tabbing backward from the open trigger', () => {
    it.each([true, false])('focuses the preceding element when modal=%s', async (modal) => {
      const { userEvent: nativeUser } = await import('vitest/browser');
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      render(() => (
        <div>
          <button>Before</button>
          <Menu.Root modal={modal}>
            <Menu.Trigger>Toggle</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Item>Item</Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      ));

      const trigger = screen.getByRole('button', { name: 'Toggle' });
      await nativeUser.click(trigger);
      await waitFor(() => {
        expect(screen.getByRole('menu')).toHaveFocus();
      });

      // Menu normally closes on Shift+Tab from its content. Focus the trigger while it stays open.
      trigger.focus();
      flush();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');

      await nativeUser.tab({ shift: true });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
      });
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });
    });
  });

  describe('prop: disabled', () => {
    it('should render a disabled button', () => {
      render(() => (
        <Menu.Root>
          <Menu.Trigger disabled />
        </Menu.Root>
      ));

      const button = screen.getByRole('button');
      expect(button).toHaveProperty('disabled', true);
    });

    it('should not open the menu when clicked', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root>
          <Menu.Trigger disabled />
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup />
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const button = screen.getByRole('button');
      await user.click(button);
      await settle();

      expect(screen.queryByRole('menu', { hidden: false })).toBe(null);
    });
  });

  it('removes the hover mouseup listener when unmounted before mouseup', async () => {
    const addEventListenerSpy = vi.spyOn(document, 'addEventListener');
    const removeEventListenerSpy = vi.spyOn(document, 'removeEventListener');

    try {
      const user = userEvent.setup();
      const { unmount } = render(() => (
        <Menu.Root>
          <Menu.Trigger delay={0} openOnHover>
            Open
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup />
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      addEventListenerSpy.mockClear();
      await user.hover(trigger);
      await screen.findByRole('menu', { hidden: false });

      // Solid: a shared press-tracking listener is also added on `mouseup` before the trigger's, so
      // every `mouseup` listener added while hovering must be removed on unmount.
      const mouseUpListeners = addEventListenerSpy.mock.calls
        .filter((call) => call[0] === 'mouseup')
        .map((call) => call[1]);
      expect(mouseUpListeners.length).toBeGreaterThan(0);

      unmount();
      const removed = removeEventListenerSpy.mock.calls
        .filter((call) => call[0] === 'mouseup')
        .map((call) => call[1]);
      for (const listener of mouseUpListeners) {
        expect(removed).toContain(listener);
      }
    } finally {
      addEventListenerSpy.mockRestore();
      removeEventListenerSpy.mockRestore();
    }
  });

  it.each([
    { name: 'stays open when the mouseup lands inside the popup', insidePopup: true },
    { name: 'closes when the mouseup lands outside the popup', insidePopup: false },
  ])('a hover-opened menu in a shadow root $name', async ({ insidePopup }) => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadowRoot = host.attachShadow({ mode: 'open' });

    try {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root>
          <Menu.Trigger delay={0} openOnHover>
            Open
          </Menu.Trigger>
          <Menu.Portal container={shadowRoot as any}>
            <Menu.Positioner>
              <Menu.Popup />
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      await user.hover(trigger);
      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
      });

      const popup = shadowRoot.querySelector('[role="menu"]');
      expect(popup).not.toBe(null);

      fireEvent.mouseUp(insidePopup ? popup! : document.body, { clientX: 500, clientY: 500 });
      await settle();

      expect(trigger).toHaveAttribute('aria-expanded', String(insidePopup));
    } finally {
      host.remove();
    }
  });

  describe('keyboard navigation', () => {
    const cases = [
      { buttonType: 'native', key: 'ArrowUp' },
      { buttonType: 'native', key: 'ArrowDown' },
      { buttonType: 'non-native', key: 'ArrowUp' },
      { buttonType: 'non-native', key: 'ArrowDown' },
      { buttonType: 'non-native', key: 'Enter' },
      { buttonType: 'non-native', key: 'Space' },
    ] as const;

    it.each(cases)(
      'opens the menu when pressing $key on a $buttonType button',
      async ({ buttonType, key }) => {
        const user = userEvent.setup();
        render(() => (
          <Menu.Root>
            {buttonType === 'native' ? (
              <Menu.Trigger>Open</Menu.Trigger>
            ) : (
              <Menu.Trigger render="span" nativeButton={false}>
                Open
              </Menu.Trigger>
            )}
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Item>1</Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ));

        const button = screen.getByRole('button', { name: 'Open' });
        expect(button.tagName).toBe(buttonType === 'native' ? 'BUTTON' : 'SPAN');
        button.focus();
        flush();

        await user.keyboard(`[${key}]`);
        await settle();

        expect(screen.getByRole('menu', { hidden: false })).toBeInTheDocument();
      },
    );
  });

  describe('style hooks', () => {
    it('should have the data-popup-open and data-pressed attributes when open', () => {
      render(() => (
        <Menu.Root>
          <Menu.Trigger />
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button');

      trigger.click();
      flush();

      expect(trigger).toHaveAttribute('data-popup-open');
      expect(trigger).toHaveAttribute('data-pressed');
    });

    it('keeps the data-popup-open attribute and handle.isOpen when a controlled close is vetoed', async () => {
      const handle = Menu.createHandle();

      function TestCase() {
        const [open, setOpen] = createSignal(false);

        return (
          <>
            <Menu.Root
              handle={handle}
              open={open()}
              onOpenChange={(nextOpen) => {
                if (nextOpen) {
                  setOpen(true);
                }
              }}
            >
              <Menu.Trigger>Actions</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Item>Item</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
            <button type="button">Outside</button>
          </>
        );
      }

      const user = userEvent.setup();
      render(() => <TestCase />);

      const trigger = screen.getByRole('button', { name: 'Actions' });
      await user.click(trigger);

      await screen.findByRole('menu');
      expect(trigger).toHaveAttribute('data-popup-open');
      expect(handle.isOpen).toBe(true);

      await user.click(screen.getByRole('button', { name: 'Outside' }));
      await settle();

      expect(screen.getByRole('menu')).toHaveAttribute('data-open');
      expect(trigger).toHaveAttribute('data-popup-open');
      expect(handle.isOpen).toBe(true);
    });
  });

  describe('impatient clicks with `openOnHover=true`', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('does not close the menu if the user clicks too quickly', () => {
      vi.useFakeTimers();
      render(() => (
        <Menu.Root>
          <Menu.Trigger delay={0} openOnHover />
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseMove(trigger);

      vi.advanceTimersByTime(PATIENT_CLICK_THRESHOLD - 1);
      flush();

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('data-popup-open');
    });

    it('closes the menu if the user clicks patiently', () => {
      vi.useFakeTimers();
      render(() => (
        <Menu.Root>
          <Menu.Trigger delay={0} openOnHover />
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup />
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);

      vi.advanceTimersByTime(PATIENT_CLICK_THRESHOLD);
      flush();

      fireEvent.click(trigger);

      expect(trigger).not.toHaveAttribute('data-popup-open');

      // Leaving the trigger afterwards doesn't reopen it.
      fireEvent.mouseLeave(trigger);

      expect(trigger).not.toHaveAttribute('data-popup-open');
    });

    it('sticks if the user clicks impatiently', () => {
      vi.useFakeTimers();
      render(() => (
        <Menu.Root>
          <Menu.Trigger delay={0} openOnHover />
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);

      vi.advanceTimersByTime(PATIENT_CLICK_THRESHOLD - 1);
      flush();

      fireEvent.click(trigger);
      fireEvent.mouseLeave(trigger);

      expect(trigger).toHaveAttribute('data-popup-open');

      vi.advanceTimersByTime(1);
      flush();

      expect(trigger).toHaveAttribute('data-popup-open');
    });

    it('sticks when clicked before the hover delay completes', () => {
      vi.useFakeTimers();
      render(() => (
        <Menu.Root>
          <Menu.Trigger openOnHover delay={300}>
            Open
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>Content</Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      vi.advanceTimersByTime(100);
      flush();

      // User clicks impatiently to open
      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('data-popup-open');

      fireEvent.mouseLeave(trigger);

      expect(trigger).toHaveAttribute('data-popup-open');
    });

    it('should keep the menu open when re-hovered and clicked within the patient threshold', async () => {
      vi.useFakeTimers();
      render(() => (
        <Menu.Root>
          <Menu.Trigger openOnHover delay={100}>
            Open
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>Content</Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button');

      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      vi.advanceTimersByTime(100);
      await settle();

      expect(screen.getByText('Content')).not.toBe(null);

      vi.advanceTimersByTime(PATIENT_CLICK_THRESHOLD);
      flush();

      fireEvent.mouseLeave(trigger);
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);

      fireEvent.click(trigger);
      expect(screen.getByText('Content')).not.toBe(null);
    });
  });

  it.skipIf(isJSDOM)(
    'keeps a hover-opened menu open when mouseup lands outside the trigger DOM but within its bounds',
    async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root>
          <Menu.Trigger
            openOnHover
            delay={0}
            style={{ width: '120px', height: '40px', display: 'block' }}
          >
            Open
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup />
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      await user.hover(trigger);
      flush();
      expect(screen.queryByRole('menu')).not.toBe(null);

      const rect = trigger.getBoundingClientRect();
      fireEvent.mouseUp(document.body, {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      });
      flush();

      expect(screen.queryByRole('menu')).not.toBe(null);
    },
  );

  // A portal container inside the toolbar puts the menu in the toolbar's DOM.
  it.each([
    { name: 'portaled outside the toolbar', portalInsideToolbar: false },
    { name: 'portaled inside the toolbar', portalInsideToolbar: true },
  ])(
    'does not move toolbar focus with arrow keys pressed inside the menu but lets other keys through when $name',
    async ({ portalInsideToolbar }) => {
      const onParentKeyDown = vi.fn();

      function Test() {
        let container: HTMLDivElement | undefined;
        const containerRef = {
          get current() {
            return container ?? null;
          },
        };
        return (
          <div onKeyDown={onParentKeyDown}>
            <Toolbar.Root>
              <Toolbar.Button>First</Toolbar.Button>
              <Menu.Root modal={false}>
                <Toolbar.Button render={(props) => <Menu.Trigger {...(props as any)} />}>
                  Open
                </Toolbar.Button>
                <Menu.Portal container={portalInsideToolbar ? (containerRef as any) : undefined}>
                  <Menu.Positioner>
                    <Menu.Popup>
                      <Menu.Item>Item</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
              <Toolbar.Button>Last</Toolbar.Button>
              <div ref={(el) => (container = el)} />
            </Toolbar.Root>
          </div>
        );
      }

      const user = userEvent.setup();
      render(() => <Test />);

      // The toolbar navigates with ArrowRight itself, so the final assertion can't come from an
      // inert toolbar.
      await user.keyboard('[Tab]');
      expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
      await user.keyboard('[ArrowRight]');
      const trigger = screen.getByRole('button', { name: 'Open' });
      await waitFor(() => {
        expect(trigger).toHaveFocus();
      });

      await user.keyboard('[Enter]');
      const item = await screen.findByRole('menuitem', { name: 'Item' });
      await waitFor(() => {
        expect(item).toHaveFocus();
      });

      onParentKeyDown.mockClear();
      await user.keyboard('[ArrowRight]');
      await settle();

      expect(item).toHaveFocus();
      expect(screen.getByRole('button', { name: 'Last' })).not.toHaveFocus();

      await user.keyboard('{F1}');

      const parentKeys = onParentKeyDown.mock.calls.map(([event]) => event.key);
      expect(parentKeys).toContain('F1');
      expect(parentKeys).not.toContain('ArrowRight');
    },
  );

  // Unlike a Toolbar, a ToggleGroup doesn't stop keys at the popup, so only the Menubar-only relay
  // keeps them out of the group.
  it('does not move toggle group focus with arrow keys pressed inside the menu', async () => {
    const user = userEvent.setup();
    render(() => (
      <ToggleGroup>
        <Toggle value="first">First</Toggle>
        <Menu.Root modal={false}>
          <Toggle value="open" render={(props) => <Menu.Trigger nativeButton {...(props as any)} />}>
            Open
          </Toggle>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item>Item</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <Toggle value="last">Last</Toggle>
      </ToggleGroup>
    ));

    // The toggle group navigates with ArrowRight itself, so the final assertion can't come from
    // an inert group.
    await user.keyboard('[Tab]');
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    await user.keyboard('[ArrowRight]');
    const trigger = screen.getByRole('button', { name: 'Open' });
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });

    await user.keyboard('[Enter]');
    const item = await screen.findByRole('menuitem', { name: 'Item' });
    await waitFor(() => {
      expect(item).toHaveFocus();
    });

    await user.keyboard('[ArrowRight]');
    await settle();

    expect(item).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Last' })).not.toHaveFocus();
  });

  describe('preventBaseUIHandler', () => {
    it('prevents opening the menu with a mouse when `preventBaseUIHandler` is called in onMouseDown', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root>
          <Menu.Trigger onMouseDown={(event: any) => event.preventBaseUIHandler()} />
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup />
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const button = screen.getByRole('button');
      await user.click(button);
      await settle();

      expect(screen.queryByRole('menu', { hidden: false })).toBe(null);
    });

    it('prevents opening the menu with keyboard when `preventBaseUIHandler` is called in onClick', async () => {
      const user = userEvent.setup();
      render(() => (
        <Menu.Root>
          <Menu.Trigger onClick={(event: any) => event.preventBaseUIHandler()} />
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup />
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      const button = screen.getByRole('button');
      button.focus();
      flush();

      await user.keyboard('[Enter]');
      await settle();

      expect(screen.queryByRole('menu', { hidden: false })).toBe(null);
    });
  });

  it('does not have role prop inside a Popover', () => {
    render(() => (
      <Popover.Root open>
        <Popover.Trigger>Open</Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup>
              <Menu.Root>
                <Menu.Trigger data-testid="menu-trigger" />
              </Menu.Root>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    const button = screen.getByTestId('menu-trigger');
    expect(button).not.toHaveAttribute('role');
  });

  it('has a role prop inside a Popover when not a native button', () => {
    render(() => (
      <Popover.Root open>
        <Popover.Trigger>Open</Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner>
            <Popover.Popup>
              <Menu.Root>
                <Menu.Trigger data-testid="menu-trigger" render="span" nativeButton={false} />
              </Menu.Root>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ));

    const button = screen.getByTestId('menu-trigger');
    expect(button).toHaveAttribute('role', 'button');
  });
});
