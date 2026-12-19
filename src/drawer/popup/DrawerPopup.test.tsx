// Port of packages/react/src/drawer/popup/DrawerPopup.test.tsx
// Solid: `setProps` becomes signals, `act` becomes `flush`. Upstream's `skipIf(isJSDOM)` cases run
// here with layout stand-ins: popup heights are defined from refs (`setHeight`,
// `setBorderBoxHeight`) in place of the stylesheet sizes, and `stubExitAnimation` stands in for the
// CSS exit animation (jsdom runs none). `dialogPopupKeyTests` (shared suite in `test/`) runs at the
// end of the top-level describe (upstream calls it first).
// Dropped:
// - 'warns without relying on React owner-stack support' (React owner stacks).
// - 'reports nested presence and frontmost height before passive effects' (React layout vs
//   passive effect timing, Strict Mode); its final assertions are kept in
//   'reports nested presence and frontmost height to the parent'.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Show } from 'solid-js';
import { flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { AlertDialog } from '../../alert-dialog';
import { Dialog } from '../../dialog';
import { Drawer } from '..';
import { useDrawerRootContext } from '../root/DrawerRootContext';
import { describeConformance } from '../../../test/describeConformance';
import { dialogPopupKeyTests } from '../../../test/dialogPopupKeyTests';

function setHeight(element: HTMLElement | null, getValue: () => number) {
  if (element) {
    Object.defineProperty(element, 'offsetHeight', { configurable: true, get: getValue });
  }
}

// jsdom has no layout: a `height: <content>px` box with `<border>px` top and bottom borders.
function setBorderBoxHeight(element: HTMLElement, contentHeight: number, border: number) {
  Object.defineProperties(element, {
    offsetHeight: { configurable: true, value: contentHeight + border * 2 },
    clientHeight: { configurable: true, value: contentHeight },
    scrollHeight: { configurable: true, value: contentHeight },
  });
}

// jsdom runs no CSS animations: stands in for a 100ms exit animation that runs while the popup
// has `data-ending-style` (upstream's `[data-ending-style] { animation: ... 100ms }`).
function stubExitAnimation(element: HTMLElement) {
  (element as any).getAnimations = () =>
    element.hasAttribute('data-ending-style')
      ? [
          {
            finished: new Promise<void>((resolve) => {
              setTimeout(resolve, 100);
            }),
          },
        ]
      : [];
}

function PopupHeightProbe() {
  const context = useDrawerRootContext();

  return (
    <>
      <output data-testid="popup-height">{context.popupHeight}</output>
      <button onClick={() => context.onNestedFrontmostHeightChange(200)}>
        Report nested height
      </button>
    </>
  );
}

describe('<Drawer.Popup />', () => {
  describeConformance((props) => <Drawer.Popup {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) =>
      render(() => (
        <Drawer.Root open>
          <Drawer.Portal>
            <Drawer.Viewport>{node()}</Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      )),
  }));

  const user = userEvent.setup();
  async function click(element: Element) {
    await user.click(element);
    flush();
  }

  it('warns in development when not rendered within a viewport', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(() => (
      <Drawer.Root open>
        <Drawer.Portal>
          <Drawer.Popup>Drawer</Drawer.Popup>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    await waitFor(() => {
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Base UI: <Drawer.Popup> expected to be rendered within <Drawer.Viewport>.',
        ),
      );
    });

    consoleErrorSpy.mockRestore();
  });

  it('defaults initial focus to the popup element', async () => {
    render(() => (
      <div>
        <input />
        <Drawer.Root modal={false}>
          <Drawer.Trigger>Open</Drawer.Trigger>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup data-testid="popup">
                <input data-testid="popup-input" />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      </div>
    ));

    screen.getByRole('button', { name: 'Open' }).click();
    flush();

    await waitFor(() => {
      expect(screen.getByTestId('popup')).toHaveFocus();
    });
    expect(screen.getByTestId('popup-input')).not.toHaveFocus();
  });

  it('leaves focus on the trigger when initial focus is disabled', async () => {
    render(() => (
      <Drawer.Root modal={false}>
        <Drawer.Trigger>Open</Drawer.Trigger>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup initialFocus={false}>Drawer</Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Open' });
    await click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeVisible();
    });
    expect(trigger).toHaveFocus();
  });

  describe('prop: id', () => {
    it('sets a custom id that the trigger controls', async () => {
      render(() => (
        <Drawer.Root>
          <Drawer.Trigger>Open</Drawer.Trigger>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup id="custom-popup" />
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      await click(trigger);

      expect(await screen.findByRole('dialog')).toHaveAttribute('id', 'custom-popup');
      expect(trigger).toHaveAttribute('aria-controls', 'custom-popup');
    });

    it('keeps the generated id when undefined', async () => {
      render(() => (
        <Drawer.Root>
          <Drawer.Trigger>Open</Drawer.Trigger>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup id={undefined} />
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      await click(trigger);

      const popup = await screen.findByRole('dialog');
      expect(popup.id).not.toBe('');
      expect(trigger).toHaveAttribute('aria-controls', popup.id);
    });
  });

  it('applies a negative snap point offset to upward drawers', async () => {
    render(() => (
      <Drawer.Root
        defaultSnapPoint="100px"
        open
        modal={false}
        snapPoints={['100px', '300px']}
        swipeDirection="up"
      >
        <Drawer.Portal>
          <Drawer.Viewport ref={(element: HTMLDivElement) => setHeight(element, () => 400)}>
            <Drawer.Popup
              data-testid="popup"
              ref={(element: HTMLDivElement) => setHeight(element, () => 300)}
            >
              Drawer
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    await waitFor(() => {
      expect(screen.getByTestId('popup').style.getPropertyValue('--drawer-snap-point-offset')).toBe(
        '-200px',
      );
    });
    expect(screen.getByTestId('popup')).toHaveAttribute('data-swipe-direction', 'up');
  });

  it('keeps the last measured popup height while nested content stretches it', async () => {
    const resizeCallbacks: ResizeObserverCallback[] = [];
    const OriginalResizeObserver = globalThis.ResizeObserver;
    let popupHeight = 100;

    globalThis.ResizeObserver = class ResizeObserverStub {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(callback);
      }

      observe() {}
      unobserve() {}
      disconnect() {}
    };

    try {
      render(() => (
        <Drawer.Root open modal={false}>
          <PopupHeightProbe />
          <Drawer.Portal>
            <Drawer.Viewport ref={(element: HTMLDivElement) => setHeight(element, () => 400)}>
              <Drawer.Popup ref={(element: HTMLDivElement) => setHeight(element, () => popupHeight)}>
                Drawer
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      ));

      await waitFor(() => {
        expect(screen.getByTestId('popup-height').textContent).toBe('100');
      });

      await click(screen.getByRole('button', { name: 'Report nested height' }));
      popupHeight = 150;
      resizeCallbacks.forEach((callback) => callback([], {} as ResizeObserver));
      flush();

      expect(screen.getByTestId('popup-height').textContent).toBe('100');
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  it('does not throw when a popup render function produces no element', () => {
    expect(() =>
      render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup render={() => null as any}>Drawer</Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      )),
    ).not.toThrow();
  });

  it('ignores a queued measurement after the popup unmounts', () => {
    const resizeCallbacks: ResizeObserverCallback[] = [];
    const OriginalResizeObserver = globalThis.ResizeObserver;

    globalThis.ResizeObserver = class ResizeObserverStub {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(callback);
      }

      observe() {}
      unobserve() {}
      disconnect() {}
    };

    try {
      const [showPopup, setShowPopup] = signal(true);
      render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Show when={showPopup()}>
                <Drawer.Popup data-testid="popup">Drawer</Drawer.Popup>
              </Show>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      ));
      expect(screen.getByTestId('popup')).toBeVisible();
      const callbacks = resizeCallbacks.slice();

      setShowPopup(false);
      flush();
      expect(screen.queryByTestId('popup')).toBe(null);

      expect(() => {
        callbacks.forEach((callback) => callback([], {} as ResizeObserver));
        flush();
      }).not.toThrow();
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  it('includes border size in frontmost height CSS variable for nested drawers', async () => {
    render(() => (
      <Drawer.Root open>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="parent-popup">
              <Drawer.Root open>
                <Drawer.Portal>
                  <Drawer.Viewport>
                    <Drawer.Popup
                      data-testid="child-popup"
                      style={{
                        height: '100px',
                        'border-top': '2px solid transparent',
                        'border-bottom': '2px solid transparent',
                      }}
                      ref={(element: HTMLDivElement) => setBorderBoxHeight(element, 100, 2)}
                    >
                      <div style={{ height: '10px' }}>Child drawer</div>
                    </Drawer.Popup>
                  </Drawer.Viewport>
                </Drawer.Portal>
              </Drawer.Root>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    const parentPopup = screen.getByTestId('parent-popup');
    const childPopup = screen.getByTestId('child-popup');

    await waitFor(() => {
      expect(parentPopup.style.getPropertyValue('--drawer-frontmost-height')).toBe(
        `${childPopup.offsetHeight}px`,
      );
    });
    expect(childPopup.offsetHeight).toBeGreaterThan(childPopup.scrollHeight);
  });

  it('reports nested presence and frontmost height to the parent', () => {
    const [childOpen, setChildOpen] = signal(false);
    render(() => (
      <Drawer.Root defaultOpen modal={false}>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="parent-popup">
              <Drawer.Root open={childOpen()} modal={false}>
                <Drawer.Portal keepMounted>
                  <Drawer.Viewport>
                    <Drawer.Popup
                      initialFocus={false}
                      ref={(element: HTMLDivElement) => setHeight(element, () => 100)}
                    >
                      Child drawer
                    </Drawer.Popup>
                  </Drawer.Viewport>
                </Drawer.Portal>
              </Drawer.Root>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    setChildOpen(true);
    flush();

    const parentPopup = screen.getByTestId('parent-popup');
    expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('1');
    expect(parentPopup).toHaveAttribute('data-nested-drawer-open', '');
    expect(parentPopup.style.getPropertyValue('--drawer-frontmost-height')).toBe('100px');
  });

  it('keeps the parent nested state when a closed handle-backed nested drawer mounts', async () => {
    const handle = Drawer.createHandle();

    render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="parent-popup">
              <Drawer.Root open modal={false}>
                <Drawer.Portal>
                  <Drawer.Viewport>
                    <Drawer.Popup>Open child</Drawer.Popup>
                  </Drawer.Viewport>
                </Drawer.Portal>
              </Drawer.Root>
              <Drawer.Root handle={handle} modal={false}>
                <Drawer.Portal>
                  <Drawer.Viewport>
                    <Drawer.Popup>Closed child</Drawer.Popup>
                  </Drawer.Viewport>
                </Drawer.Portal>
              </Drawer.Root>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    const parentPopup = screen.getByTestId('parent-popup');
    await waitFor(() => {
      expect(parentPopup).toHaveAttribute('data-nested-drawer-open');
    });
    expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('1');
  });

  it.each([
    ['dialogs', 'Open dialog'],
    ['alert dialogs', 'Open alert dialog'],
  ])('does not treat %s inside nested drawers as nested drawers', async (_kind, buttonName) => {
    render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="parent-popup">
              <Drawer.Root open modal={false}>
                <Drawer.Portal>
                  <Drawer.Viewport>
                    <Drawer.Popup data-testid="child-popup">
                      {buttonName === 'Open dialog' ? (
                        <Dialog.Root modal={false}>
                          <Dialog.Trigger>Open dialog</Dialog.Trigger>
                          <Dialog.Portal>
                            <Dialog.Popup data-testid="nested-popup">Dialog</Dialog.Popup>
                          </Dialog.Portal>
                        </Dialog.Root>
                      ) : (
                        <AlertDialog.Root>
                          <AlertDialog.Trigger>Open alert dialog</AlertDialog.Trigger>
                          <AlertDialog.Portal>
                            <AlertDialog.Popup data-testid="nested-popup">
                              Alert dialog
                              <AlertDialog.Close>Close alert dialog</AlertDialog.Close>
                            </AlertDialog.Popup>
                          </AlertDialog.Portal>
                        </AlertDialog.Root>
                      )}
                    </Drawer.Popup>
                  </Drawer.Viewport>
                </Drawer.Portal>
              </Drawer.Root>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    const parentPopup = screen.getByTestId('parent-popup');
    const childPopup = screen.getByTestId('child-popup');
    const observedNestedDrawerCounts = [parentPopup.style.getPropertyValue('--nested-drawers')];

    const observer = new MutationObserver(() => {
      observedNestedDrawerCounts.push(parentPopup.style.getPropertyValue('--nested-drawers'));
    });

    observer.observe(parentPopup, {
      attributeFilter: ['style'],
      attributes: true,
    });

    await waitFor(() => {
      expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('1');
    });
    expect(childPopup.style.getPropertyValue('--nested-drawers')).toBe('0');
    expect(childPopup).not.toHaveAttribute('data-nested-drawer-open');

    screen.getByRole('button', { name: buttonName }).click();
    flush();

    await waitFor(() => {
      expect(screen.getByTestId('nested-popup')).toBeVisible();
    });
    await waitFor(() => {
      expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('1');
    });
    expect(childPopup.style.getPropertyValue('--nested-drawers')).toBe('0');
    expect(childPopup).not.toHaveAttribute('data-nested-drawer-open');

    observer.disconnect();

    expect(observedNestedDrawerCounts).not.toContain('2');
  });

  it('clears parent nested drawer state as soon as a nested drawer closes', async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="parent-popup">
              <Drawer.Root modal={false}>
                <Drawer.Trigger>Open nested drawer</Drawer.Trigger>
                <Drawer.Portal keepMounted>
                  <Drawer.Viewport>
                    <Drawer.Popup data-testid="child-popup">
                      <Drawer.Close>Close nested drawer</Drawer.Close>
                    </Drawer.Popup>
                  </Drawer.Viewport>
                </Drawer.Portal>
              </Drawer.Root>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    ));

    const parentPopup = screen.getByTestId('parent-popup');
    const childPopup = screen.getByTestId('child-popup');

    expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('0');
    expect(parentPopup).not.toHaveAttribute('data-nested-drawer-open');

    screen.getByRole('button', { name: 'Open nested drawer' }).click();
    flush();

    await waitFor(() => {
      expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('1');
    });
    expect(parentPopup).toHaveAttribute('data-nested-drawer-open', '');

    screen.getByRole('button', { name: 'Close nested drawer' }).click();
    flush();

    expect(childPopup).toBeInTheDocument();
    expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('0');
    expect(parentPopup).not.toHaveAttribute('data-nested-drawer-open');
  });

  it('clears parent nested drawer state when a nested drawer starts closing before unmount', async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

    try {
      render(() => (
        <div>
          <Drawer.Root open modal={false}>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup data-testid="parent-popup">
                  <Drawer.Root defaultOpen modal={false}>
                    <Drawer.Portal>
                      <Drawer.Viewport>
                        <Drawer.Popup
                          data-testid="child-popup"
                          ref={stubExitAnimation}
                        >
                          <Drawer.Close>Close nested drawer</Drawer.Close>
                        </Drawer.Popup>
                      </Drawer.Viewport>
                    </Drawer.Portal>
                  </Drawer.Root>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.Root>
        </div>
      ));

      const parentPopup = screen.getByTestId('parent-popup');

      await waitFor(() => {
        expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('1');
      });
      expect(parentPopup).toHaveAttribute('data-nested-drawer-open', '');

      screen.getByRole('button', { name: 'Close nested drawer' }).click();
      flush();

      await waitFor(() => {
        expect(screen.getByTestId('child-popup')).toHaveAttribute('data-ending-style');
      });
      expect(parentPopup.style.getPropertyValue('--nested-drawers')).toBe('0');
      expect(parentPopup).not.toHaveAttribute('data-nested-drawer-open');

      await waitFor(() => {
        expect(screen.queryByTestId('child-popup')).toBeNull();
      });
    } finally {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    }
  });

  it('keeps a fixed height applied while a nested drawer closes', async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

    try {
      render(() => (
        <div>
          <Drawer.Root open modal={false}>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup
                  data-testid="parent-popup"
                  ref={(element: HTMLDivElement) => setHeight(element, () => 200)}
                >
                  <div style={{ display: 'block', height: '160px' }} />
                  <Drawer.Root modal={false}>
                    <Drawer.Trigger>Open nested drawer</Drawer.Trigger>
                    <Drawer.Portal>
                      <Drawer.Viewport>
                        <Drawer.Popup
                          data-testid="child-popup"
                          ref={(element: HTMLDivElement) => {
                            setHeight(element, () => 104);
                            stubExitAnimation(element);
                          }}
                        >
                          <div style={{ display: 'block', height: '64px' }} />
                          <Drawer.Close>Close nested drawer</Drawer.Close>
                        </Drawer.Popup>
                      </Drawer.Viewport>
                    </Drawer.Portal>
                  </Drawer.Root>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.Root>
        </div>
      ));

      const parentPopup = screen.getByTestId('parent-popup');
      screen.getByRole('button', { name: 'Open nested drawer' }).click();
      flush();

      await waitFor(() => {
        expect(parentPopup).toHaveAttribute('data-nested-drawer-open', '');
      });
      await waitFor(() => {
        expect(parentPopup.style.getPropertyValue('--drawer-height')).not.toBe('');
      });

      const mutations: Array<{ hasNested: boolean; drawerHeight: string }> = [];
      const observer = new MutationObserver(() => {
        mutations.push({
          hasNested: parentPopup.hasAttribute('data-nested-drawer-open'),
          drawerHeight: parentPopup.style.getPropertyValue('--drawer-height'),
        });
      });

      observer.observe(parentPopup, {
        attributeFilter: ['data-nested-drawer-open', 'style'],
        attributes: true,
      });

      screen.getByRole('button', { name: 'Close nested drawer' }).click();
      flush();

      await waitFor(() => {
        expect(screen.getByTestId('child-popup')).toHaveAttribute('data-ending-style');
      });
      await waitFor(() => {
        expect(parentPopup).not.toHaveAttribute('data-nested-drawer-open');
      });
      await waitFor(() => {
        expect(parentPopup.style.getPropertyValue('--drawer-height')).not.toBe('');
      });
      await waitFor(() => {
        expect(
          mutations.some((mutation) => !mutation.hasNested && mutation.drawerHeight !== ''),
        ).toBe(true);
      });

      observer.disconnect();

      await waitFor(() => {
        expect(screen.queryByTestId('child-popup')).toBeNull();
      });
    } finally {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    }
  });

  it('restores a fixed height before nested state when reopening a nested drawer', async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

    try {
      render(() => (
        <div>
          <Drawer.Root open modal={false}>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup
                  data-testid="parent-popup"
                  ref={(element: HTMLDivElement) => setHeight(element, () => 200)}
                >
                  <div style={{ display: 'block', height: '160px' }} />
                  <Drawer.Root modal={false}>
                    <Drawer.Trigger>Open nested drawer</Drawer.Trigger>
                    <Drawer.Portal>
                      <Drawer.Viewport>
                        <Drawer.Popup
                          data-testid="child-popup"
                          ref={(element: HTMLDivElement) => setHeight(element, () => 104)}
                        >
                          <div style={{ display: 'block', height: '64px' }} />
                          <Drawer.Close>Close nested drawer</Drawer.Close>
                        </Drawer.Popup>
                      </Drawer.Viewport>
                    </Drawer.Portal>
                  </Drawer.Root>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.Root>
        </div>
      ));

      const parentPopup = screen.getByTestId('parent-popup');
      screen.getByRole('button', { name: 'Open nested drawer' }).click();
      flush();

      await waitFor(() => {
        expect(parentPopup).toHaveAttribute('data-nested-drawer-open', '');
      });

      screen.getByRole('button', { name: 'Close nested drawer' }).click();
      flush();

      await waitFor(() => {
        expect(parentPopup).not.toHaveAttribute('data-nested-drawer-open');
      });
      await waitFor(() => {
        expect(screen.queryByTestId('child-popup')).toBeNull();
      });

      const mutations: Array<{ hasNested: boolean; drawerHeight: string }> = [];
      const observer = new MutationObserver(() => {
        mutations.push({
          hasNested: parentPopup.hasAttribute('data-nested-drawer-open'),
          drawerHeight: parentPopup.style.getPropertyValue('--drawer-height'),
        });
      });

      observer.observe(parentPopup, {
        attributeFilter: ['data-nested-drawer-open', 'style'],
        attributes: true,
      });

      screen.getByRole('button', { name: 'Open nested drawer' }).click();
      flush();

      await waitFor(() => {
        expect(parentPopup).toHaveAttribute('data-nested-drawer-open', '');
      });
      await waitFor(() => {
        expect(mutations.find((mutation) => mutation.hasNested)?.drawerHeight).not.toBe('');
      });
      observer.disconnect();
    } finally {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    }
  });

  dialogPopupKeyTests(Drawer);
});
