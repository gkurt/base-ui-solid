// Port of packages/react/src/drawer/virtual-keyboard-provider/DrawerVirtualKeyboardProvider.test.tsx
// Solid: `setProps` becomes signals; `act` flushes after its callback. Upstream runs every case
// only in real browsers (`skipIf(isJSDOM)`); here all of them run in jsdom with the geometry stubs
// upstream already uses (`getBoundingClientRect`, `clientHeight`/`scrollHeight`, a mocked
// `visualViewport`, `innerHeight`, `scrollTo` and `elementFromPoint`), plus stand-ins for what
// jsdom lacks:
// - an `offsetHeight` stub for the provider's `100svh` probe. A browser lays the probe out at the
//   real small viewport height, which the mocked `innerHeight` does not move; jsdom has no layout,
//   so the probe would read 0 and look like a layout viewport that follows the keyboard.
// - `Element#scrollTo` (an instant jump) and `isContentEditable`.
// - `PointerEvent` (and, where a case removes it, `MouseEvent`) without `view`: jsdom rejects
//   vitest's global `window` (see PORTING.md).
// - scroller `clientHeight`/`scrollHeight` where upstream relies on real layout, and a laid-out
//   rect plus hit test for 'activates an item on the first tap while the keyboard is open'.
// - `autoFocus` becomes an input that focuses itself once settled, as React does on mount.
// `render` is synchronous, so the local `render` lets the popup's mount-time initial focus frame
// run before a test moves focus, as upstream's async `render` does.
//
// Every upstream case is ported; none are dropped.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  flush,
  fireEvent,
  render as baseRender,
  screen,
  waitFor,
} from 'test-utils';
import { firePointer } from '../../../test/pointer';
import { signal } from '../../base-utils/signal';
import { Drawer } from '..';
import { useDrawerVirtualKeyboardContext } from './DrawerVirtualKeyboardContext';

const platformMock = vi.hoisted(() => ({ android: false }));

vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );
  return {
    ...actual,
    platform: {
      ...actual.platform,
      os: {
        ...actual.platform.os,
        get android() {
          return platformMock.android;
        },
      },
    },
  };
});

// The small viewport height a browser reports for the provider's `100svh` probe.
const SMALL_VIEWPORT_HEIGHT = 800;

describe('<Drawer.VirtualKeyboardProvider />', () => {
  /**
   * Solid: `render` is synchronous, so the popup's mount-time initial focus frame (which
   * upstream's async `render` lets run first) is still pending. Let it run before a test moves
   * focus. Under fake timers the frame is advanced instead.
   */
  async function render(ui: () => JSX.Element) {
    const result = baseRender(ui);
    if (vi.isFakeTimers()) {
      await vi.advanceTimersByTimeAsync(32);
    } else {
      for (let i = 0; i < 2; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => {
          requestAnimationFrame(resolve);
        });
      }
    }
    flush();
    return result;
  }

  async function act(callback: () => unknown) {
    await callback();
    flush();
  }

  async function flushMicrotasks() {
    await Promise.resolve();
  }

  // jsdom rejects the provider's `view: window` (vitest's global `window` is not jsdom's own
  // Window object), so every replacement tap click in this file is built without it.
  const OriginalPointerEvent = window.PointerEvent;
  const offsetHeightDescriptor = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'offsetHeight',
  )!;

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    window.PointerEvent = class extends OriginalPointerEvent {
      constructor(type: string, init?: PointerEventInit) {
        const { view: _view, ...rest } = init ?? {};
        super(type, rest);
      }
    } as typeof PointerEvent;
    // jsdom has no `Element#scrollTo`; a browser applies it (an instant jump stands in for the
    // smooth scroll).
    HTMLElement.prototype.scrollTo = function scrollTo(
      this: HTMLElement,
      options?: ScrollToOptions | number,
    ) {
      if (typeof options === 'object' && options !== null && options.top !== undefined) {
        this.scrollTop = options.top;
      }
    } as typeof HTMLElement.prototype.scrollTo;
    Object.defineProperty(HTMLElement.prototype, 'isContentEditable', {
      configurable: true,
      get: isContentEditable,
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.style.height === '100svh') {
          return SMALL_VIEWPORT_HEIGHT;
        }
        return offsetHeightDescriptor.get!.call(this);
      },
    });
  });

  afterEach(() => {
    window.PointerEvent = OriginalPointerEvent;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeightDescriptor);
    delete (HTMLElement.prototype as { isContentEditable?: boolean }).isContentEditable;
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
  });

  function createTouch(target: EventTarget, point: { clientX: number; clientY: number }) {
    if (typeof Touch === 'function') {
      return new Touch({
        identifier: 1,
        target,
        ...point,
      });
    }

    return point;
  }

  function createNativeTouchEnd(target: EventTarget, point: { clientX: number; clientY: number }) {
    const touchEnd = new Event('touchend', { bubbles: true, cancelable: true });
    Object.defineProperty(touchEnd, 'changedTouches', {
      value: [createTouch(target, point)],
      configurable: true,
    });
    Object.defineProperty(touchEnd, 'touches', {
      value: [],
      configurable: true,
    });
    return touchEnd;
  }

  function createNativeTouchCancel(
    target: EventTarget,
    point: { clientX: number; clientY: number },
  ) {
    const touchCancel = new Event('touchcancel', { bubbles: true, cancelable: true });
    Object.defineProperty(touchCancel, 'changedTouches', {
      value: [createTouch(target, point)],
      configurable: true,
    });
    Object.defineProperty(touchCancel, 'touches', {
      value: [],
      configurable: true,
    });
    return touchCancel;
  }

  // Solid: React focuses an `autoFocus` element when it mounts; Solid only sets the attribute.
  function AutoFocusInput() {
    let element!: HTMLInputElement;
    onSettled(() => {
      element.focus();
    });
    return <input autofocus data-testid="input" type="text" ref={element} />;
  }

  // jsdom has no `isContentEditable`.
  function isContentEditable(this: HTMLElement) {
    const host = this.closest('[contenteditable]');
    return host != null && host.getAttribute('contenteditable') !== 'false';
  }

  function DirectVirtualKeyboardTouchTarget() {
    const virtualKeyboard = useDrawerVirtualKeyboardContext();

    return (
      <input
        data-testid="input"
        type="text"
        onTouchStart={(event) => virtualKeyboard?.onTouchStart(event)}
        onTouchEnd={(event) => virtualKeyboard?.onTouchEnd(event)}
      />
    );
  }

  function mockVisualViewport(height: number) {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    const listeners = new Map<string, Set<EventListener>>();

    const visualViewport: Pick<VisualViewport, 'addEventListener' | 'removeEventListener'> & {
      height: number;
      scale: number;
      offsetTop: number;
    } = {
      height,
      offsetTop: 0,
      scale: 1,
      addEventListener(type: string, listener: EventListener) {
        if (!listeners.has(type)) {
          listeners.set(type, new Set());
        }

        listeners.get(type)?.add(listener);
      },
      removeEventListener(type: string, listener: EventListener) {
        listeners.get(type)?.delete(listener);
      },
    };

    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: visualViewport as VisualViewport,
    });

    function emit(type: string) {
      listeners.get(type)?.forEach((listener) => listener(new Event(type)));
    }

    return {
      restore() {
        if (originalDescriptor) {
          Object.defineProperty(window, 'visualViewport', originalDescriptor);
        } else {
          Object.defineProperty(window, 'visualViewport', {
            configurable: true,
            value: undefined,
          });
        }
      },
      resize(nextHeight: number) {
        visualViewport.height = nextHeight;
        emit('resize');
      },
      setScale(nextScale: number) {
        visualViewport.scale = nextScale;
        emit('resize');
      },
      scroll(nextOffsetTop: number, nextHeight?: number) {
        visualViewport.offsetTop = nextOffsetTop;
        if (nextHeight !== undefined) {
          visualViewport.height = nextHeight;
        }
        emit('scroll');
      },
    };
  }

  function mockWindowInnerHeight(innerHeight: number) {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight');

    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: innerHeight,
    });

    return () => {
      if (originalDescriptor) {
        Object.defineProperty(window, 'innerHeight', originalDescriptor);
      }
    };
  }

  function mockResizableInnerHeight(initialHeight: number) {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    let innerHeight = initialHeight;

    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      get: () => innerHeight,
    });

    return {
      resize(nextHeight: number) {
        innerHeight = nextHeight;
        window.dispatchEvent(new Event('resize'));
      },
      restore() {
        if (originalDescriptor) {
          Object.defineProperty(window, 'innerHeight', originalDescriptor);
        }
      },
    };
  }

  async function flushAnimationFrames(count: number) {
    for (let i = 0; i < count; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
      });
    }
  }

  it(
    'compensates for keyboard overlap without adding extra spacing and centers the focused input',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{
                        height: '420px',
                        'overflow-y': 'auto',
                        'overflow-anchor': 'auto',
                        'padding-bottom': '20px',
                      }}
                    >
                      <div style={{ height: '900px' }} />
                      <input data-testid="input" type="text" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const input = screen.getByTestId('input');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: 720,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;
        input.getBoundingClientRect = () => {
          const top = 650 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };

        // Apply the provider's scroll synchronously so the centering assertion below is fast
        // and deterministic instead of waiting on an animated (smooth) scroll.
        scroll.scrollTo = ((options?: ScrollToOptions | number) => {
          if (typeof options === 'object' && options !== null && options.top !== undefined) {
            scroll.scrollTop = options.top;
          }
        }) as typeof scroll.scrollTo;

        const keyboardViewportHeight = 500;
        await act(async () => {
          input.focus();
          scroll.scrollTop = 0;
          visualViewport.resize(keyboardViewportHeight);
        });

        await waitFor(() => {
          expect(scroll.style.paddingBottom).toBe('240px');
        });
        await waitFor(() => {
          expect(scroll.style.scrollPaddingBottom).not.toBe('');
        });
        await waitFor(() => {
          expect(scroll.style.overflowAnchor).toBe('none');
        });
        await waitFor(() => {
          const scrollRect = scroll.getBoundingClientRect();
          const inputRect = input.getBoundingClientRect();
          const inputCenter = (inputRect.top + inputRect.bottom) / 2;
          const visibleCenter = (scrollRect.top + keyboardViewportHeight) / 2;
          expect(inputCenter).toBeCloseTo(visibleCenter, 0);
        });

        await act(async () => {
          input.blur();
        });

        await waitFor(() => {
          expect(scroll.style.paddingBottom).toBe('20px');
        });
        await waitFor(() => {
          expect(scroll.style.scrollPaddingBottom).toBe('');
        });
        await waitFor(() => {
          expect(scroll.style.overflowAnchor).toBe('auto');
        });
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'tops the scroll container padding up to the visibility margin below the overlap',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '0px' }}
                    >
                      <div style={{ height: '900px' }} />
                      <input data-testid="input" type="text" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const input = screen.getByTestId('input');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: 720,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;

        await act(async () => {
          input.focus();
          visualViewport.resize(500);
        });

        // 220px of overlap plus the 16px margin the container's own padding does not cover.
        await waitFor(() => {
          expect(scroll.style.paddingBottom).toBe('236px');
        });

        await act(async () => {
          input.blur();
        });

        await waitFor(() => {
          expect(scroll.style.paddingBottom).toBe('0px');
        });
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'adds scroll slack to a light-DOM scroller for an input inside a shadow root',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{
                        height: '420px',
                        'overflow-y': 'auto',
                        'overflow-anchor': 'auto',
                        'padding-bottom': '20px',
                      }}
                    >
                      <div style={{ height: '900px' }} />
                      <div data-testid="host" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const host = screen.getByTestId('host');
        const shadowRoot = host.attachShadow({ mode: 'open' });
        const input = document.createElement('input');
        input.type = 'text';
        shadowRoot.append(input);

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: 720,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;
        input.getBoundingClientRect = () => {
          const top = 650 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        scroll.scrollTo = ((options?: ScrollToOptions | number) => {
          if (typeof options === 'object' && options !== null && options.top !== undefined) {
            scroll.scrollTop = options.top;
          }
        }) as typeof scroll.scrollTo;

        const keyboardViewportHeight = 500;
        await act(async () => {
          input.focus();
          scroll.scrollTop = 0;
          visualViewport.resize(keyboardViewportHeight);
        });

        // Slack reaches the light-DOM scroller even though the input lives in a shadow root.
        await waitFor(() => {
          expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(20);
        });
        await waitFor(() => {
          expect(scroll.style.overflowAnchor).toBe('none');
        });
        await waitFor(() => {
          const scrollRect = scroll.getBoundingClientRect();
          const inputRect = input.getBoundingClientRect();
          const inputCenter = (inputRect.top + inputRect.bottom) / 2;
          const visibleCenter = (scrollRect.top + keyboardViewportHeight) / 2;
          expect(inputCenter).toBeCloseTo(visibleCenter, 0);
        });
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'adds keyboard scroll slack to a potential scroll ancestor for textareas',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <div
                      data-testid="scroll"
                      style={{
                        height: '420px',
                        'overflow-y': 'auto',
                        'padding-bottom': '20px',
                      }}
                    >
                      <div style={{ height: '300px' }} />
                      <textarea data-testid="textarea" />
                    </div>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const textarea = screen.getByTestId('textarea');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 420 },
        });
        Object.defineProperties(textarea, {
          clientHeight: { configurable: true, value: 88 },
          scrollHeight: { configurable: true, value: 88 },
        });
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: 720,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;
        textarea.getBoundingClientRect = () =>
          ({
            top: 650,
            bottom: 690,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 650,
            toJSON: () => {},
          }) as DOMRect;

        await act(async () => {
          textarea.focus();
          visualViewport.resize(500);
        });

        await waitFor(() => {
          expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(20);
        });
        await waitFor(() => {
          expect(textarea.style.paddingBottom).toBe('');
        });
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'adds keyboard scroll slack to the scroll container, not an overflowing textarea',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <div
                      data-testid="scroll"
                      style={{
                        height: '420px',
                        'overflow-y': 'auto',
                        'padding-bottom': '20px',
                      }}
                    >
                      <div style={{ height: '300px' }} />
                      <textarea data-testid="textarea" value={'line\n'.repeat(40)} />
                    </div>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const textarea = screen.getByTestId('textarea');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 800 },
        });
        // The textarea's own content overflows, making it scrollable itself. Scrolling
        // it cannot move its box above the keyboard, so slack must go to the ancestor.
        Object.defineProperties(textarea, {
          clientHeight: { configurable: true, value: 88 },
          scrollHeight: { configurable: true, value: 600 },
        });
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: 720,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;
        textarea.getBoundingClientRect = () =>
          ({
            top: 650,
            bottom: 690,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 650,
            toJSON: () => {},
          }) as DOMRect;

        await act(async () => {
          textarea.focus();
          visualViewport.resize(500);
        });

        await waitFor(() => {
          expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(20);
        });
        expect(textarea.style.paddingBottom).toBe('');
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'sets the keyboard inset CSS variable for a focused input without a scroll target',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport data-testid="viewport">
                  <Drawer.Popup data-testid="popup">
                    <div>
                      <input data-testid="input" type="text" />
                    </div>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const viewport = screen.getByTestId('viewport');
        const popup = screen.getByTestId('popup');
        const input = screen.getByTestId('input');

        await act(async () => {
          input.focus();
          visualViewport.resize(500);
        });

        await waitFor(() => {
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('300px');
        });
        await waitFor(() => {
          expect(getComputedStyle(popup).getPropertyValue('--drawer-keyboard-inset')).toBe('300px');
        });

        await act(async () => {
          input.blur();
        });

        await waitFor(() => {
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
        });
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it('captures focusin targets through a shadow root', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(800);

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport data-testid="viewport">
                <Drawer.Popup>
                  <div data-testid="host" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const viewport = screen.getByTestId('viewport');
      const host = screen.getByTestId('host');
      const shadowRoot = host.attachShadow({ mode: 'open' });
      const input = document.createElement('input');
      input.type = 'text';
      shadowRoot.append(input);

      await act(async () => {
        input.focus();
        visualViewport.resize(500);
      });

      await waitFor(() => {
        expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('300px');
      });
    } finally {
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it(
    'keeps the keyboard inset when focus moves directly to another keyboard input',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport data-testid="viewport">
                  <Drawer.Popup>
                    <div>
                      <input data-testid="input-a" type="text" />
                      <input data-testid="input-b" type="text" />
                    </div>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const viewport = screen.getByTestId('viewport');
        const inputA = screen.getByTestId('input-a');
        const inputB = screen.getByTestId('input-b');

        await act(async () => {
          inputA.focus();
          visualViewport.resize(500);
        });

        await waitFor(() => {
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('300px');
        });

        // Focus moving straight to another keyboard input must re-align to the new
        // target, not clear the inset — otherwise it flickers to 0px between fields.
        // Dispatch the focusout in isolation (no following focusin) so a regression
        // that cleared on every focusout would leave nothing to restore the inset.
        await act(async () => {
          inputA.dispatchEvent(
            new FocusEvent('focusout', { bubbles: true, relatedTarget: inputB }),
          );
        });

        await waitFor(() => {
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('300px');
        });
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it('does not add keyboard scroll slack by default', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(800);

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>
                <Drawer.Content
                  data-testid="scroll"
                  style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                >
                  <div style={{ height: '900px' }} />
                  <input data-testid="input" type="text" />
                </Drawer.Content>
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      ));

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');

      await act(async () => {
        input.focus();
        scroll.scrollTop = 0;
        visualViewport.resize(500);
      });

      await waitFor(() => {
        expect(scroll.style.paddingBottom).toBe('20px');
      });
      await waitFor(() => {
        expect(scroll.style.scrollPaddingBottom).toBe('');
      });
      await waitFor(() => {
        expect(scroll.scrollTop).toBe(0);
      });
    } finally {
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it('restores keyboard scroll slack when the drawer closes', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(800);

    const [open, setOpen] = signal(true);

    function TestCase(props: { open: boolean }) {
      return (
        <Drawer.Root open={props.open} modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <Drawer.Content
                    data-testid="scroll"
                    style={{
                      height: '420px',
                      'overflow-y': 'auto',
                      'overflow-anchor': 'auto',
                      'padding-bottom': '20px',
                    }}
                  >
                    <div style={{ height: '900px' }} />
                    <input data-testid="input" type="text" />
                  </Drawer.Content>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      );
    }

    try {
      await render(() => <TestCase open={open()} />);

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');

      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 420 },
        scrollHeight: { configurable: true, value: 1200 },
      });
      scroll.getBoundingClientRect = () =>
        ({
          top: 300,
          bottom: 720,
          height: 420,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: 300,
          toJSON: () => {},
        }) as DOMRect;
      input.getBoundingClientRect = () =>
        ({
          top: 650,
          bottom: 690,
          height: 40,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: 650,
          toJSON: () => {},
        }) as DOMRect;

      await act(async () => {
        input.focus();
        visualViewport.resize(500);
      });

      await waitFor(() => {
        expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(20);
      });
      await waitFor(() => {
        expect(scroll.style.overflowAnchor).toBe('none');
      });

      setOpen(false);
      flush();

      await waitFor(() => {
        expect(scroll.style.paddingBottom).toBe('20px');
      });
      await waitFor(() => {
        expect(scroll.style.scrollPaddingBottom).toBe('');
      });
      await waitFor(() => {
        expect(scroll.style.overflowAnchor).toBe('auto');
      });
    } finally {
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it.each([false, true])(
    'releases keyboard inset and scroll slack after focus leaves the field (pointerdown: %s)',
    async (pointerDown) => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport data-testid="viewport">
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                    >
                      <input data-testid="input" type="text" />
                      <div style={{ height: '900px' }} />
                      <button data-testid="item" type="button" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const viewport = screen.getByTestId('viewport');
        const scroll = screen.getByTestId('scroll');
        const input = screen.getByTestId('input');
        const item = screen.getByTestId('item');

        scroll.getBoundingClientRect = () => new DOMRect(0, 300, 320, 420);
        // jsdom: the layout a browser gives the 900px spacer.
        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });

        await act(async () => {
          input.focus();
          visualViewport.resize(500);
        });

        await waitFor(() => {
          expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(20);
        });

        // Scroll into the slack, where removing it would clamp the scroll position.
        scroll.scrollTop = scroll.scrollHeight;
        const scrollTop = scroll.scrollTop;
        const paddingBottom = scroll.style.paddingBottom;
        const inset = viewport.style.getPropertyValue('--drawer-keyboard-inset');

        // A tap's `mousedown` moves focus, and its `mouseup` and `click` are hit-tested at the
        // same point in the same task, so nothing under the finger may move synchronously.
        if (pointerDown) {
          // A consumer can move focus before pointerdown reaches the provider.
          window.addEventListener('pointerdown', () => item.focus(), { capture: true, once: true });
          firePointer.down(item, { timeStamp: 1 });
        } else {
          item.focus();
        }

        expect(scroll.style.paddingBottom).toBe(paddingBottom);
        expect(scroll.scrollTop).toBe(scrollTop);
        expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe(inset);

        await act(async () => {
          await flushAnimationFrames(1);
        });

        expect(scroll.style.paddingBottom).toBe('20px');
        expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it('activates an item on the first tap while the keyboard is open', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(800);
    const onClick = vi.fn();
    const originalElementFromPoint = document.elementFromPoint;

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport data-testid="viewport">
                <Drawer.Popup
                  style={{
                    position: 'fixed',
                    left: '0px',
                    top: 'calc(360px - var(--drawer-keyboard-inset, 0px))',
                  }}
                >
                  <input data-testid="input" type="text" />
                  <button
                    data-testid="item"
                    type="button"
                    onClick={onClick}
                    style={{ display: 'block', width: '200px', height: '40px' }}
                  >
                    Select item
                  </button>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const viewport = screen.getByTestId('viewport');
      await act(async () => {
        screen.getByTestId('input').focus();
        visualViewport.resize(500);
      });
      await waitFor(() => {
        expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('300px');
      });

      const item = screen.getByTestId('item');
      // jsdom has no layout: lay the item out as the popup's `top` places it (below the 40px
      // input, lifted by the keyboard inset), and hit-test against that layout.
      item.getBoundingClientRect = () => {
        const inset = Number.parseFloat(
          viewport.style.getPropertyValue('--drawer-keyboard-inset') || '0',
        );
        return new DOMRect(0, 360 - inset + 40, 200, 40);
      };
      document.elementFromPoint = (pointX: number, pointY: number) => {
        const rect = item.getBoundingClientRect();
        return pointX >= rect.left &&
          pointX <= rect.right &&
          pointY >= rect.top &&
          pointY <= rect.bottom
          ? item
          : document.body;
      };
      const itemRect = item.getBoundingClientRect();
      const x = itemRect.left + itemRect.width / 2;
      const y = itemRect.top + itemRect.height / 2;

      // A tap's compatibility mousedown moves focus, then mouseup and click are hit-tested at
      // the tap point in the same task. A synchronous inset reset on focus loss would move
      // the item away before they land.
      fireEvent.mouseDown(item);
      item.focus();
      const target = document.elementFromPoint(x, y)!;
      fireEvent.mouseUp(target);
      fireEvent.click(target);

      expect(onClick).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
      });
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it('does not add keyboard scroll slack while pinch-zoomed', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(800);

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <Drawer.Content
                    data-testid="scroll"
                    style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                  >
                    <div style={{ height: '900px' }} />
                    <input data-testid="input" type="text" />
                  </Drawer.Content>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');

      await act(async () => {
        input.focus();
        scroll.scrollTop = 0;
        visualViewport.setScale(1.5);
        visualViewport.resize(500);
      });

      await waitFor(() => {
        expect(scroll.style.paddingBottom).toBe('20px');
      });
      await waitFor(() => {
        expect(scroll.style.scrollPaddingBottom).toBe('');
      });
      await waitFor(() => {
        expect(scroll.scrollTop).toBe(0);
      });
    } finally {
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it(
    'focuses an unfocused keyboard input on touchend without page scroll',
    async () => {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Backdrop data-testid="backdrop" />
              <Drawer.Viewport>
                <Drawer.Popup>
                  <input
                    data-testid="input"
                    style={{
                      opacity: '0.5',
                      transform: 'scale(1)',
                      transition: 'opacity 1s',
                    }}
                    type="text"
                  />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const backdrop = screen.getByTestId('backdrop');
      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      const clickEvents: MouseEvent[] = [];
      input.addEventListener('click', (clickEvent) => {
        clickEvents.push(clickEvent);
      });
      const originalElementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => input;

      try {
        fireEvent.touchStart(input, {
          touches: [
            createTouch(input, {
              clientX: 12,
              clientY: 34,
            }),
          ],
        });

        await waitFor(() => {
          expect(backdrop).toHaveAttribute('data-swiping', '');
        });

        const touchEnd = createNativeTouchEnd(input, {
          clientX: 12,
          clientY: 34,
        });

        await act(async () => {
          input.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(true);
        expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
        // Preventing the touchend default suppresses the native compatibility
        // click, so the provider redispatches it.
        expect(clickEvents).toHaveLength(1);
        expect(clickEvents[0].clientX).toBe(12);
        expect(clickEvents[0].clientY).toBe(34);
        expect(clickEvents[0].detail).toBe(1);
        expect(input.style.opacity).toBe('0.5');
        expect(input.style.transform).toBe('scale(1)');
        expect(input.style.transition).toBe('opacity 1s');

        await waitFor(() => {
          expect(backdrop).not.toHaveAttribute('data-swiping');
        });
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    },
  );

  it('preserves native taps on picker inputs', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>
                <input data-testid="input" type="date" />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    const focusSpy = vi.spyOn(input, 'focus');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => input;

    try {
      fireEvent.touchStart(input, {
        touches: [
          createTouch(input, {
            clientX: 0,
            clientY: 0,
          }),
        ],
      });

      const touchEnd = createNativeTouchEnd(input, {
        clientX: 0,
        clientY: 0,
      });

      await act(async () => {
        input.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(touchEnd.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it(
    'preserves native taps that lift over a neighboring interactive element',
    async () => {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <input data-testid="input" type="text" />
                  <button data-testid="button" type="button">
                    Action
                  </button>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const input = screen.getByTestId('input');
      const button = screen.getByTestId('button');
      const focusSpy = vi.spyOn(input, 'focus');
      const inputClickEvents: MouseEvent[] = [];
      input.addEventListener('click', (clickEvent) => {
        inputClickEvents.push(clickEvent as MouseEvent);
      });
      const originalElementFromPoint = document.elementFromPoint;
      // The finger lifts over the button, but `touchend.target` stays on the
      // touchstart input on mobile, so the lift point must win over the fallback.
      document.elementFromPoint = () => button;

      try {
        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 0, clientY: 0 })],
        });

        // The native touchend is still dispatched on the touchstart input.
        const touchEnd = createNativeTouchEnd(input, { clientX: 5, clientY: 5 });

        await act(async () => {
          input.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(false);
        expect(focusSpy).not.toHaveBeenCalled();
        expect(inputClickEvents).toHaveLength(0);
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    },
  );

  it(
    'resolves the lift point through the shadow root when the drawer renders in one',
    async () => {
      const host = document.body.appendChild(document.createElement('div'));
      const shadowRoot = host.attachShadow({ mode: 'open' });
      const originalDocumentElementFromPoint = document.elementFromPoint;
      const originalShadowElementFromPoint = shadowRoot.elementFromPoint;
      let focusSpy: ReturnType<typeof vi.spyOn> | undefined;

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal container={shadowRoot}>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <input data-testid="input" type="text" />
                    <button data-testid="button" type="button">
                      Action
                    </button>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const input = shadowRoot.querySelector<HTMLInputElement>('[data-testid="input"]');
        const button = shadowRoot.querySelector<HTMLButtonElement>('[data-testid="button"]');
        expect(input).not.toBeNull();
        expect(button).not.toBeNull();
        if (!input || !button) {
          return;
        }

        focusSpy = vi.spyOn(input, 'focus');
        // A real document hit test retargets shadow content to the host, so only the shadow
        // root sees the button under the lift point. Resolving against the document would miss
        // it and fall back to focusing the touchstart input.
        document.elementFromPoint = () => host;
        shadowRoot.elementFromPoint = () => button;

        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 0, clientY: 0 })],
        });

        const touchEnd = createNativeTouchEnd(input, { clientX: 5, clientY: 5 });

        await act(async () => {
          input.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(false);
        expect(focusSpy).not.toHaveBeenCalled();
      } finally {
        document.elementFromPoint = originalDocumentElementFromPoint;
        shadowRoot.elementFromPoint = originalShadowElementFromPoint;
        host.remove();
        focusSpy?.mockRestore();
      }
    },
  );

  it('preserves native taps on disabled inputs', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>
                <input data-testid="input" type="text" disabled />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    const focusSpy = vi.spyOn(input, 'focus');
    const clickEvents: MouseEvent[] = [];
    input.addEventListener('click', (clickEvent) => {
      clickEvents.push(clickEvent);
    });
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => input;

    try {
      fireEvent.touchStart(input, {
        touches: [createTouch(input, { clientX: 0, clientY: 0 })],
      });

      const touchEnd = createNativeTouchEnd(input, { clientX: 0, clientY: 0 });

      await act(async () => {
        input.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(touchEnd.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
      expect(clickEvents).toHaveLength(0);
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it('preserves native taps on disabled textareas', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>
                <textarea data-testid="input" disabled />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    const focusSpy = vi.spyOn(input, 'focus');
    const clickEvents: MouseEvent[] = [];
    input.addEventListener('click', (clickEvent) => {
      clickEvents.push(clickEvent);
    });
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => input;

    try {
      fireEvent.touchStart(input, {
        touches: [createTouch(input, { clientX: 0, clientY: 0 })],
      });

      const touchEnd = createNativeTouchEnd(input, { clientX: 0, clientY: 0 });

      await act(async () => {
        input.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(touchEnd.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
      expect(clickEvents).toHaveLength(0);
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it('preserves native taps on a disabled labelled control', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>
                <label data-testid="label" for="note">
                  Note
                </label>
                <input data-testid="input" id="note" type="text" disabled />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const label = screen.getByTestId('label');
    const input = screen.getByTestId('input');
    const focusSpy = vi.spyOn(input, 'focus');
    const labelClickEvents: MouseEvent[] = [];
    label.addEventListener('click', (clickEvent) => {
      labelClickEvents.push(clickEvent);
    });
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => label;

    try {
      fireEvent.touchStart(label, {
        touches: [createTouch(label, { clientX: 24, clientY: 48 })],
      });

      const touchEnd = createNativeTouchEnd(label, { clientX: 24, clientY: 48 });

      await act(async () => {
        label.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(touchEnd.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
      expect(labelClickEvents).toHaveLength(0);
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it(
    'focuses a keyboard input with data-base-ui-swipe-ignore without starting drawer swipe',
    async () => {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Backdrop data-testid="backdrop" />
              <Drawer.Viewport>
                <Drawer.Popup>
                  <input data-testid="input" data-base-ui-swipe-ignore type="text" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const backdrop = screen.getByTestId('backdrop');
      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      const originalElementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => input;

      try {
        fireEvent.touchStart(input, {
          touches: [
            createTouch(input, {
              clientX: 0,
              clientY: 0,
            }),
          ],
        });

        await flushMicrotasks();

        expect(backdrop).not.toHaveAttribute('data-swiping');

        const touchEnd = createNativeTouchEnd(input, {
          clientX: 0,
          clientY: 0,
        });

        await act(async () => {
          input.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(true);
        expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
        expect(backdrop).not.toHaveAttribute('data-swiping');
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    },
  );

  it('does not focus a keyboard input on touchend without touchstart', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>
                <input data-testid="input" type="text" />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    const focusSpy = vi.spyOn(input, 'focus');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => input;

    try {
      const touchEnd = createNativeTouchEnd(input, {
        clientX: 0,
        clientY: 0,
      });

      await act(async () => {
        input.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(touchEnd.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it('does not focus a keyboard input after touchcancel', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>
                <input data-testid="input" type="text" />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    const focusSpy = vi.spyOn(input, 'focus');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => input;

    try {
      fireEvent.touchStart(input, {
        touches: [
          createTouch(input, {
            clientX: 0,
            clientY: 0,
          }),
        ],
      });

      const touchCancel = createNativeTouchCancel(input, {
        clientX: 0,
        clientY: 0,
      });

      await act(async () => {
        input.dispatchEvent(touchCancel);
        await flushMicrotasks();
      });

      const touchEnd = createNativeTouchEnd(input, {
        clientX: 0,
        clientY: 0,
      });

      await act(async () => {
        input.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(touchEnd.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it('does not focus a keyboard input while a nested drawer is open', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup data-testid="parent-popup">
                <input data-testid="input" type="text" />
                <Drawer.Root open modal={false}>
                  <Drawer.Portal>
                    <Drawer.Viewport>
                      <Drawer.Popup>
                        <button type="button">Nested action</button>
                      </Drawer.Popup>
                    </Drawer.Viewport>
                  </Drawer.Portal>
                </Drawer.Root>
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    const parentPopup = screen.getByTestId('parent-popup');
    const focusSpy = vi.spyOn(input, 'focus');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => input;

    try {
      await waitFor(() => {
        expect(parentPopup).toHaveAttribute('data-nested-drawer-open', '');
      });

      fireEvent.touchStart(input, {
        touches: [
          createTouch(input, {
            clientX: 0,
            clientY: 0,
          }),
        ],
      });

      const touchEnd = createNativeTouchEnd(input, {
        clientX: 0,
        clientY: 0,
      });

      await act(async () => {
        input.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(touchEnd.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it('preserves native taps on an already-focused keyboard input', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(500);

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <input data-testid="input" type="text" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const input = screen.getByTestId('input');

      await act(async () => {
        input.focus();
      });

      const focusSpy = vi.spyOn(input, 'focus');
      const originalElementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => input;

      try {
        fireEvent.touchStart(input, {
          touches: [
            createTouch(input, {
              clientX: 0,
              clientY: 0,
            }),
          ],
        });

        const touchEnd = createNativeTouchEnd(input, {
          clientX: 0,
          clientY: 0,
        });

        await act(async () => {
          input.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(false);
        expect(focusSpy).not.toHaveBeenCalled();
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    } finally {
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it(
    'refocuses an already-focused keyboard input when the keyboard viewport is closed',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <input data-testid="input" type="text" />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const input = screen.getByTestId('input');

        await act(async () => {
          input.focus();
        });

        const focusSpy = vi.spyOn(input, 'focus');
        const blurSpy = vi.spyOn(input, 'blur');
        const originalElementFromPoint = document.elementFromPoint;
        document.elementFromPoint = () => input;

        try {
          fireEvent.touchStart(input, {
            touches: [createTouch(input, { clientX: 0, clientY: 0 })],
          });

          const touchEnd = createNativeTouchEnd(input, {
            clientX: 0,
            clientY: 0,
          });

          await act(async () => {
            input.dispatchEvent(touchEnd);
            await flushMicrotasks();
          });

          expect(touchEnd.defaultPrevented).toBe(true);
          expect(blurSpy).toHaveBeenCalledTimes(1);
          // iOS 27 only re-presents a natively dismissed keyboard for a refocus of the
          // already-focused input, so the blur/focus transition is followed by one.
          expect(focusSpy).toHaveBeenCalledTimes(2);
          expect(focusSpy).toHaveBeenLastCalledWith({ preventScroll: true });
          expect(input).toHaveFocus();
        } finally {
          document.elementFromPoint = originalElementFromPoint;
          blurSpy.mockRestore();
          focusSpy.mockRestore();
        }
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'preserves native taps on an already-focused keyboard input on Android when no keyboard is detected',
    async () => {
      // A keyboard that resizes the layout viewport (`interactive-widget=resizes-content`)
      // shrinks `innerHeight` with the visual viewport, so it is never detected.
      platformMock.android = true;
      const restoreInnerHeight = mockWindowInnerHeight(500);
      const visualViewport = mockVisualViewport(500);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <input data-testid="input" type="text" />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const input = screen.getByTestId('input');

        await act(async () => {
          input.focus();
        });

        const focusSpy = vi.spyOn(input, 'focus');
        const blurSpy = vi.spyOn(input, 'blur');
        const originalElementFromPoint = document.elementFromPoint;
        document.elementFromPoint = () => input;

        try {
          fireEvent.touchStart(input, {
            touches: [createTouch(input, { clientX: 0, clientY: 0 })],
          });

          const touchEnd = createNativeTouchEnd(input, {
            clientX: 0,
            clientY: 0,
          });

          await act(async () => {
            input.dispatchEvent(touchEnd);
            await flushMicrotasks();
          });

          expect(touchEnd.defaultPrevented).toBe(false);
          expect(blurSpy).not.toHaveBeenCalled();
          expect(focusSpy).not.toHaveBeenCalled();
          expect(input).toHaveFocus();
        } finally {
          document.elementFromPoint = originalElementFromPoint;
          blurSpy.mockRestore();
          focusSpy.mockRestore();
        }
      } finally {
        platformMock.android = false;
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'refocuses a tapped input after focus moves from another input while the keyboard is closed',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <input data-testid="first" type="text" />
                    <input data-testid="second" type="text" />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const first = screen.getByTestId('first');
        const second = screen.getByTestId('second');

        // The keyboard was dismissed natively, leaving the first field focused.
        await act(async () => {
          first.focus();
        });

        const focusSpy = vi.spyOn(second, 'focus');
        const onFocus = vi.fn();
        second.addEventListener('focus', onFocus);
        const focusedDuringCall: boolean[] = [];
        focusSpy.mockImplementation(function focus(this: HTMLElement, options?: FocusOptions) {
          focusedDuringCall.push(document.activeElement === second);
          HTMLElement.prototype.focus.call(this, options);
        });
        const originalElementFromPoint = document.elementFromPoint;
        document.elementFromPoint = () => second;

        try {
          fireEvent.touchStart(second, {
            touches: [createTouch(second, { clientX: 0, clientY: 0 })],
          });

          const touchEnd = createNativeTouchEnd(second, { clientX: 0, clientY: 0 });

          await act(async () => {
            second.dispatchEvent(touchEnd);
            await flushMicrotasks();
          });

          expect(touchEnd.defaultPrevented).toBe(true);
          expect(focusedDuringCall).toEqual([false, true]);
          expect(focusSpy).toHaveBeenLastCalledWith({ preventScroll: true });
          expect(onFocus).toHaveBeenCalledTimes(1);
          expect(second).toHaveFocus();
        } finally {
          document.elementFromPoint = originalElementFromPoint;
          focusSpy.mockRestore();
        }
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'overrides the incoming field geometry when focus moves without a tap while the keyboard is open',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <input data-testid="first" type="text" />
                    <input data-testid="second" type="text" />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const first = screen.getByTestId('first');
        const second = screen.getByTestId('second');

        await act(async () => {
          first.focus();
          visualViewport.resize(500);
        });

        // The provider's capture-phase focusout listener runs before this bubble-phase one,
        // so the geometry override must already be applied when it fires.
        let transformDuringFocusChange: string | null = null;
        const onFocusOut = () => {
          transformDuringFocusChange = second.style.transform;
        };
        document.addEventListener('focusout', onFocusOut);
        const blurSpy = vi.spyOn(second, 'blur');
        const focusSpy = vi.spyOn(second, 'focus');
        const onFocus = vi.fn();
        second.addEventListener('focus', onFocus);
        let optionsDuringFocusIn: FocusOptions | undefined;
        second.addEventListener('focusin', () => {
          optionsDuringFocusIn = focusSpy.mock.lastCall?.[0];
        });

        try {
          // Simulates the iOS keyboard's next-field arrow: focus moves with no touch events.
          await act(async () => {
            second.focus();
          });

          expect(transformDuringFocusChange).toContain('translateY');
          expect(second.style.transform).toBe('');
          expect(second.style.opacity).toBe('');
          expect(blurSpy).not.toHaveBeenCalled();
          // The iOS 27 native focus request is recorded between focus and focusin.
          // Protect it during focus without emitting another focus/blur cycle.
          expect(optionsDuringFocusIn).toEqual({ preventScroll: true });
          expect(focusSpy).toHaveBeenCalledTimes(2);
          expect(onFocus).toHaveBeenCalledTimes(1);
          expect(second).toHaveFocus();
        } finally {
          document.removeEventListener('focusout', onFocusOut);
          blurSpy.mockRestore();
          focusSpy.mockRestore();
        }
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'centers a field focused without a tap inside the scrollable body',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                    >
                      <input data-testid="first" type="text" />
                      <div style={{ height: '900px' }} />
                      <input data-testid="second" type="text" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const first = screen.getByTestId('first');
        const second = screen.getByTestId('second');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: 720,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;
        // `first` sits at the center of the visible band above the keyboard, so the
        // initial alignment leaves the scroll position at 0.
        first.getBoundingClientRect = () => {
          const top = 380 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        second.getBoundingClientRect = () => {
          const top = 650 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        scroll.scrollTo = ((options?: ScrollToOptions | number) => {
          if (typeof options === 'object' && options !== null && options.top !== undefined) {
            scroll.scrollTop = options.top;
          }
        }) as typeof scroll.scrollTo;

        const keyboardViewportHeight = 500;
        await act(async () => {
          first.focus();
          scroll.scrollTop = 0;
          visualViewport.resize(keyboardViewportHeight);
        });

        // Simulates the iOS keyboard's next-field arrow: focus moves with no touch events.
        await act(async () => {
          second.focus();
        });

        await waitFor(() => {
          const scrollRect = scroll.getBoundingClientRect();
          const secondRect = second.getBoundingClientRect();
          const secondCenter = (secondRect.top + secondRect.bottom) / 2;
          const visibleCenter = (scrollRect.top + keyboardViewportHeight) / 2;
          expect(secondCenter).toBeCloseTo(visibleCenter, 0);
        });
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'does not restart a progressing or settled reduced-motion alignment scroll',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);
      const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockImplementation(
        (query) =>
          ({
            matches: query === '(prefers-reduced-motion: reduce)',
          }) as MediaQueryList,
      );
      vi.useFakeTimers();

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                    >
                      <input data-testid="first" type="text" />
                      <div style={{ height: '900px' }} />
                      <input data-testid="second" type="text" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const first = screen.getByTestId('first');
        const second = screen.getByTestId('second');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: 720,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;
        first.getBoundingClientRect = () => {
          const top = 380 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        second.getBoundingClientRect = () => {
          const top = 650 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        const scrollToSpy = vi.fn();
        scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;

        await act(async () => {
          first.focus();
          visualViewport.resize(500);
        });

        scrollToSpy.mockClear();

        await act(async () => {
          second.focus();
          vi.advanceTimersToNextFrame();
          vi.advanceTimersToNextFrame();
        });

        expect(scrollToSpy).toHaveBeenCalledWith({ top: 270, behavior: 'auto' });

        scroll.scrollTop = 100;
        await act(async () => {
          await vi.advanceTimersByTimeAsync(150);
        });
        expect(scrollToSpy).toHaveBeenCalledTimes(1);

        scroll.scrollTop = 270;
        await act(async () => {
          await vi.runAllTimersAsync();
        });

        expect(scroll.scrollTop).toBe(270);
        expect(scrollToSpy).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
        matchMediaSpy.mockRestore();
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    're-issues the alignment scroll when a delayed realign pass finds it stalled',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                    >
                      <input data-testid="first" type="text" />
                      <div style={{ height: '900px' }} />
                      <input data-testid="second" type="text" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const first = screen.getByTestId('first');
        const second = screen.getByTestId('second');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: 720,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;
        first.getBoundingClientRect = () => {
          const top = 380 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        second.getBoundingClientRect = () => {
          const top = 650 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        // The mock never moves, standing in for a smooth scroll canceled by WebKit's
        // native reveal resolution: a later realign pass must re-issue it.
        const scrollToSpy = vi.fn();
        scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;

        await act(async () => {
          first.focus();
          visualViewport.resize(500);
        });

        scrollToSpy.mockClear();

        await act(async () => {
          second.focus();
        });

        await waitFor(() => {
          expect(scrollToSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
        });
        expect(scrollToSpy).toHaveBeenLastCalledWith(expect.objectContaining({ top: 270 }));
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'stops pending realignment once the user starts scrolling while geometry is changing',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);
      vi.useFakeTimers();

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                    >
                      <input data-testid="first" type="text" />
                      <div style={{ height: '900px' }} />
                      <input data-testid="second" type="text" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const first = screen.getByTestId('first');
        const second = screen.getByTestId('second');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });
        let scrollBottom = 380;
        scroll.getBoundingClientRect = () =>
          ({
            top: 300,
            bottom: scrollBottom,
            height: scrollBottom - 300,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 300,
            toJSON: () => {},
          }) as DOMRect;
        first.getBoundingClientRect = () => {
          const top = 380 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        second.getBoundingClientRect = () => {
          const top = 650 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        // The mock never moves, standing in for a smooth scroll canceled by WebKit's native
        // reveal resolution — the exact stall a delayed pass would re-issue. A user scroll
        // stops at a stationary position the same way, so a pointer going down must cancel the
        // passes rather than let one mistake the manual scroll for a canceled reveal and yank
        // the drawer back to center.
        const scrollToSpy = vi.fn();
        scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;

        await act(async () => {
          first.focus();
          visualViewport.resize(500);
        });

        scrollToSpy.mockClear();

        await act(async () => {
          second.focus();
          // Let the first settle check observe the squeezed body before the user takes over.
          vi.advanceTimersToNextFrame();
          scroll.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

          // The body continues expanding after pointer-down, then the destination settles.
          // A live frame loop would eventually center the field against the final geometry.
          for (const bottom of [400, 440, 480, 480]) {
            scrollBottom = bottom;
            vi.advanceTimersToNextFrame();
          }

          await vi.runAllTimersAsync();
        });

        // Pointer-down cancels both the pending frame alignment and delayed passes.
        expect(scrollToSpy).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it('clears keyboard state when a tapped input redirects focus away', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(500);
    vi.useFakeTimers();

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport data-testid="viewport">
                <Drawer.Popup>
                  <input data-testid="input" type="text" />
                  <button data-testid="other" type="button" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const viewport = screen.getByTestId('viewport');
      const input = screen.getByTestId('input');
      const other = screen.getByTestId('other');

      // A consumer redirects focus off the field the moment it focuses (validation,
      // auto-advance, composite focus). Listening on `focusin` at the target matches React's
      // `onFocus`: it runs after the provider's capture-phase `focusin` has already recorded
      // the input, so the provider must reconcile when focus lands on a non-keyboard element.
      input.addEventListener('focusin', () => {
        other.focus();
      });

      const originalElementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => input;

      try {
        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 12, clientY: 34 })],
        });

        const touchEnd = createNativeTouchEnd(input, { clientX: 12, clientY: 34 });
        await act(async () => {
          input.dispatchEvent(touchEnd);
          await flushMicrotasks();
          await vi.runAllTimersAsync();
        });

        // Focus stays on the redirected element and the drawer left no keyboard inset
        // behind for the abandoned input.
        expect(other).toHaveFocus();
        expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
      } finally {
        document.elementFromPoint = originalElementFromPoint;
      }
    } finally {
      vi.useRealTimers();
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it('clears keyboard state when a tapped input blurs itself', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(500);

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport data-testid="viewport">
                <Drawer.Popup>
                  <Drawer.Content
                    data-testid="scroll"
                    style={{
                      height: '420px',
                      'overflow-y': 'auto',
                      'overflow-anchor': 'auto',
                      'padding-bottom': '20px',
                    }}
                  >
                    <div style={{ height: '900px' }} />
                    <input data-testid="input" type="text" />
                  </Drawer.Content>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const viewport = screen.getByTestId('viewport');
      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');

      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 420 },
        scrollHeight: { configurable: true, value: 1200 },
      });
      scroll.getBoundingClientRect = () =>
        ({
          top: 300,
          bottom: 720,
          height: 420,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: 300,
          toJSON: () => {},
        }) as DOMRect;
      input.getBoundingClientRect = () =>
        ({
          top: 650,
          bottom: 690,
          height: 40,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: 650,
          toJSON: () => {},
        }) as DOMRect;

      // A consumer that opens its own picker instead of the software keyboard blurs the field
      // from `onFocus`. The `focusout` arrives before `.focus()` returns, and focus ends on the
      // body, so no `focusin` follows to reconcile from: that `focusout` is the provider's only
      // chance to drop the field. Focus does eventually return to the popup, but only on a
      // later task, so a retained target keeps aligning against the blurred field until then.
      input.addEventListener('focusin', () => {
        input.blur();
      });

      const originalElementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => input;

      try {
        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 12, clientY: 34 })],
        });

        const touchEnd = createNativeTouchEnd(input, { clientX: 12, clientY: 34 });
        await act(async () => {
          input.dispatchEvent(touchEnd);
          // Let the frame-scheduled alignment run: it is what applies the inset and slack to a
          // target the `focusout` failed to clear.
          await flushAnimationFrames(3);
        });

        expect(input).not.toHaveFocus();
        expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
        expect(scroll.style.paddingBottom).toBe('20px');
        expect(scroll.style.scrollPaddingBottom).toBe('');
      } finally {
        document.elementFromPoint = originalElementFromPoint;
      }
    } finally {
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it('defers the alignment scroll until the destination stops moving', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(800);
    vi.useFakeTimers();

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <Drawer.Content data-testid="scroll" style={{ height: '420px', 'overflow-y': 'auto' }}>
                    <div style={{ height: '900px' }} />
                    <input data-testid="input" type="text" />
                  </Drawer.Content>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');

      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 420 },
        scrollHeight: { configurable: true, value: 1200 },
      });
      // The scroller's bottom edge moves after focus (like a footer resizing over a
      // CSS transition): squeezed at first, settled a frame later.
      let scrollBottom = 380;
      scroll.getBoundingClientRect = () =>
        ({
          top: 300,
          bottom: scrollBottom,
          height: scrollBottom - 300,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: 300,
          toJSON: () => {},
        }) as DOMRect;
      input.getBoundingClientRect = () => {
        const top = 650 - scroll.scrollTop;
        return {
          top,
          bottom: top + 40,
          height: 40,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: top,
          toJSON: () => {},
        } as DOMRect;
      };
      const scrollToSpy = vi.fn((options?: ScrollToOptions | number) => {
        if (typeof options === 'object' && options !== null && options.top !== undefined) {
          scroll.scrollTop = options.top;
        }
      });
      scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;

      await act(async () => {
        visualViewport.resize(500);
      });

      await act(async () => {
        input.focus();
      });

      // Let the first alignment check measure the squeezed geometry, then settle it.
      await act(async () => {
        vi.advanceTimersToNextFrame();
        scrollBottom = 480;
        await vi.runAllTimersAsync();
      });

      // Squeezed destination: visible band [316, 364] → center 340, input center 670
      // → scrollTop 330. Settled: band [316, 464] → center 390 → scrollTop 280. The
      // squeezed destination must never be scrolled to.
      expect(scroll.scrollTop).toBe(280);
      expect(scrollToSpy).toHaveBeenCalledTimes(1);
      expect(scrollToSpy).not.toHaveBeenCalledWith(expect.objectContaining({ top: 330 }));
    } finally {
      vi.useRealTimers();
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it('eventually aligns when geometry never settles', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(500);
    vi.useFakeTimers();

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup initialFocus={false}>
                  <div data-testid="scroll" style={{ height: '420px', 'overflow-y': 'auto' }}>
                    <input data-testid="input" type="text" />
                  </div>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');
      let geometryTick = 0;
      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 420 },
        scrollHeight: { configurable: true, value: 1200 },
      });
      scroll.getBoundingClientRect = () => {
        geometryTick += 1;
        const top = geometryTick % 2 === 0 ? 100 : 200;
        return {
          top,
          bottom: top + 300,
          height: 300,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: top,
          toJSON: () => {},
        } as DOMRect;
      };
      input.getBoundingClientRect = () =>
        ({
          top: 650,
          bottom: 690,
          height: 40,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: 650,
          toJSON: () => {},
        }) as DOMRect;
      const scrollToSpy = vi.fn();
      scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;

      await act(async () => {
        input.focus();
        for (let index = 0; index < 65; index += 1) {
          vi.advanceTimersToNextFrame();
        }
      });

      expect(scrollToSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it(
    'realigns a tapped field in the scrollable body when the keyboard is already open for a field outside it',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <Drawer.Content data-testid="scroll" style={{ height: '420px', 'overflow-y': 'auto' }}>
                      <div style={{ height: '900px' }} />
                      <textarea data-testid="textarea" />
                    </Drawer.Content>
                    <div>
                      <input data-testid="footer-input" type="text" />
                    </div>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll = screen.getByTestId('scroll');
        const textarea = screen.getByTestId('textarea');
        const footerInput = screen.getByTestId('footer-input');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });
        // The scroller is squeezed while the footer field holds focus (the demo footer
        // grows by the keyboard inset via `:focus-within`); it expands back over a CSS
        // transition once focus moves into the body.
        let scrollBottom = 380;
        scroll.getBoundingClientRect = () =>
          ({
            top: 100,
            bottom: scrollBottom,
            height: scrollBottom - 100,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: 100,
            toJSON: () => {},
          }) as DOMRect;
        textarea.getBoundingClientRect = () => {
          const top = 650 - scroll.scrollTop;
          return {
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          } as DOMRect;
        };
        scroll.scrollTo = ((options?: ScrollToOptions | number) => {
          if (typeof options === 'object' && options !== null && options.top !== undefined) {
            scroll.scrollTop = options.top;
          }
        }) as typeof scroll.scrollTo;

        const keyboardViewportHeight = 500;
        await act(async () => {
          footerInput.focus();
          visualViewport.resize(keyboardViewportHeight);
        });

        const originalElementFromPoint = document.elementFromPoint;
        document.elementFromPoint = () => textarea;

        try {
          fireEvent.touchStart(textarea, {
            touches: [createTouch(textarea, { clientX: 24, clientY: 300 })],
          });

          await act(async () => {
            textarea.dispatchEvent(createNativeTouchEnd(textarea, { clientX: 24, clientY: 300 }));
            await flushMicrotasks();
          });

          expect(textarea).toHaveFocus();

          // The frame-scheduled pass centers against the squeezed geometry:
          // visible band [116, 364] → center 240, textarea center 670 → scrollTop 430.
          await waitFor(() => {
            expect(scroll.scrollTop).toBe(430);
          });

          // The footer's shrink transition settles; only the delayed realign passes see
          // the expanded scroller (the keyboard stays open, so no viewport events fire).
          scrollBottom = 480;

          await waitFor(() => {
            const scrollRect = scroll.getBoundingClientRect();
            const textareaRect = textarea.getBoundingClientRect();
            const textareaCenter = (textareaRect.top + textareaRect.bottom) / 2;
            const visibleCenter =
              (scrollRect.top + Math.min(scrollRect.bottom, keyboardViewportHeight)) / 2;
            expect(textareaCenter).toBeCloseTo(visibleCenter, 0);
          });
        } finally {
          document.elementFromPoint = originalElementFromPoint;
        }
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'does not blur and re-focus for focus changes while the keyboard is closed',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <input data-testid="first" type="text" />
                    <input data-testid="second" type="text" />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const first = screen.getByTestId('first');
        const second = screen.getByTestId('second');

        await act(async () => {
          first.focus();
        });

        const blurSpy = vi.spyOn(second, 'blur');
        const focusSpy = vi.spyOn(second, 'focus');

        try {
          await act(async () => {
            second.focus();
          });

          expect(blurSpy).not.toHaveBeenCalled();
          expect(focusSpy).toHaveBeenCalledTimes(1);
          expect(second).toHaveFocus();
        } finally {
          blurSpy.mockRestore();
          focusSpy.mockRestore();
        }
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'restores the page scroll position when a modal drawer page scrolls while the keyboard is open',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);
      const originalScrollYDescriptor = Object.getOwnPropertyDescriptor(window, 'scrollY');

      try {
        await render(() => (
          <Drawer.Root open>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <input data-testid="input" type="text" />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const input = screen.getByTestId('input');

        await act(async () => {
          input.focus();
          visualViewport.resize(500);
        });

        const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

        try {
          // Simulates WebKit's native reveal scroll escaping the scroll lock.
          Object.defineProperty(window, 'scrollY', { configurable: true, value: 120 });
          window.dispatchEvent(new Event('scroll'));

          // Must restore instantly so the following measurements read the resting page; the
          // two-argument form would obey a global `scroll-behavior: smooth` and animate.
          expect(scrollToSpy).toHaveBeenCalledWith({ left: 0, top: 0, behavior: 'instant' });
        } finally {
          scrollToSpy.mockRestore();
          if (originalScrollYDescriptor) {
            Object.defineProperty(window, 'scrollY', originalScrollYDescriptor);
          }
        }
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'does not restore the page scroll position for a non-modal drawer',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);
      const originalScrollYDescriptor = Object.getOwnPropertyDescriptor(window, 'scrollY');

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <input data-testid="input" type="text" />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const input = screen.getByTestId('input');

        await act(async () => {
          input.focus();
          visualViewport.resize(500);
        });

        const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

        try {
          Object.defineProperty(window, 'scrollY', { configurable: true, value: 120 });
          window.dispatchEvent(new Event('scroll'));

          expect(scrollToSpy).not.toHaveBeenCalled();
        } finally {
          scrollToSpy.mockRestore();
          if (originalScrollYDescriptor) {
            Object.defineProperty(window, 'scrollY', originalScrollYDescriptor);
          }
        }
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'does not treat a small visual viewport reduction as the software keyboard',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport data-testid="viewport">
                  <Drawer.Popup>
                    <Drawer.Content
                      data-testid="scroll"
                      style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                    >
                      <div style={{ height: '900px' }} />
                      <input data-testid="input" type="text" />
                    </Drawer.Content>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const viewport = screen.getByTestId('viewport');
        const scroll = screen.getByTestId('scroll');
        const input = screen.getByTestId('input');

        Object.defineProperties(scroll, {
          clientHeight: { configurable: true, value: 420 },
          scrollHeight: { configurable: true, value: 1200 },
        });

        // A reduction of 50px is below KEYBOARD_RESIZE_THRESHOLD (60px), so it is treated as
        // browser chrome movement rather than the software keyboard: no inset, no scroll slack.
        await act(async () => {
          input.focus();
          visualViewport.resize(750);
        });

        await waitFor(() => {
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
        });
        expect(scroll.style.paddingBottom).toBe('20px');
        expect(scroll.style.overflowAnchor).toBe('');
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'computes the keyboard inset from a non-zero visual viewport offset',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport data-testid="viewport">
                  <Drawer.Popup>
                    <input data-testid="input" type="text" />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const viewport = screen.getByTestId('viewport');
        const input = screen.getByTestId('input');

        await act(async () => {
          input.focus();
          // The visual viewport shrinks to 500 and is offset 40px down within the layout viewport.
          visualViewport.scroll(40, 500);
        });

        await waitFor(() => {
          // inset = innerHeight - min(innerHeight, offsetTop + height) = 800 - (40 + 500) = 260.
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('260px');
        });
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it.each(['explicit', 'implicit'])(
    'preserves preventScroll after activating an %s label with no input focused',
    async (association) => {
      const field = <input data-testid="input" id="note" type="text" />;
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup initialFocus={false}>
                  <label
                    data-testid="label"
                    for={association === 'explicit' ? 'note' : undefined}
                  >
                    <span data-testid="label-text">Note</span>
                    {association === 'implicit' && field}
                  </label>
                  {association === 'explicit' && field}
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const label = screen.getByTestId('label');
      const input = screen.getByTestId('input');
      const labelText = screen.getByTestId('label-text');
      expect(input).not.toHaveFocus();
      const focusSpy = vi.spyOn(input, 'focus');
      const onFocus = vi.fn();
      const onBlur = vi.fn();
      input.addEventListener('focus', onFocus);
      input.addEventListener('blur', onBlur);
      const inputClickEvents: MouseEvent[] = [];
      let focusCallsDuringActivation = 0;
      input.addEventListener('click', (clickEvent) => {
        inputClickEvents.push(clickEvent);
        focusCallsDuringActivation = focusSpy.mock.calls.length;
      });
      const labelClickEvents: MouseEvent[] = [];
      label.addEventListener('click', (clickEvent) => {
        if (clickEvent.target === labelText) {
          labelClickEvents.push(clickEvent);
        }
      });
      const originalElementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => labelText;

      try {
        fireEvent.touchStart(labelText, {
          touches: [createTouch(labelText, { clientX: 24, clientY: 48 })],
        });

        const touchEnd = createNativeTouchEnd(labelText, { clientX: 24, clientY: 48 });

        await act(async () => {
          labelText.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(true);
        expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
        expect(labelClickEvents).toHaveLength(1);
        expect(labelClickEvents[0].clientX).toBe(24);
        expect(labelClickEvents[0].clientY).toBe(48);
        expect(labelClickEvents[0].detail).toBe(1);
        expect(labelClickEvents[0].defaultPrevented).toBe(false);
        expect(inputClickEvents).toHaveLength(1);
        // WebKit's label default action refocuses without preventScroll after forwarding
        // the click. Reapply it after activation without emitting a new focus/blur cycle.
        expect(focusCallsDuringActivation).toBe(1);
        expect(focusSpy).toHaveBeenCalledTimes(2);
        expect(focusSpy).toHaveBeenLastCalledWith({ preventScroll: true });
        expect(onFocus).toHaveBeenCalledTimes(1);
        expect(onBlur).not.toHaveBeenCalled();
        expect(input).toHaveFocus();
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    },
  );

  it('preserves a focus change from a label click handler', async () => {
    const otherRef: { current: HTMLButtonElement | null } = { current: null };
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup initialFocus={false}>
                <label data-testid="label" for="note">
                  Note
                </label>
                <input data-testid="input" id="note" />
                <button
                  ref={(element) => {
                    otherRef.current = element;
                  }}
                  type="button"
                >
                  Other
                </button>
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const label = screen.getByTestId('label');
    const input = screen.getByTestId('input');
    label.addEventListener('click', (event) => {
      event.preventDefault();
      otherRef.current?.focus();
    });
    const focusSpy = vi.spyOn(input, 'focus');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => label;

    try {
      fireEvent.touchStart(label, {
        touches: [createTouch(label, { clientX: 24, clientY: 48 })],
      });
      const touchEnd = createNativeTouchEnd(label, { clientX: 24, clientY: 48 });
      await act(async () => {
        label.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(otherRef.current).toHaveFocus();
      expect(focusSpy).toHaveBeenCalledTimes(1);
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it('focuses a contentEditable element on touchend', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup>
                <div data-testid="editor" contenteditable="true">
                  Edit me
                </div>
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const editor = screen.getByTestId('editor');
    const focusSpy = vi.spyOn(editor, 'focus');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => editor;

    try {
      fireEvent.touchStart(editor, {
        touches: [createTouch(editor, { clientX: 0, clientY: 0 })],
      });

      const touchEnd = createNativeTouchEnd(editor, { clientX: 0, clientY: 0 });

      await act(async () => {
        editor.dispatchEvent(touchEnd);
        await flushMicrotasks();
      });

      expect(touchEnd.defaultPrevented).toBe(true);
      expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    } finally {
      document.elementFromPoint = originalElementFromPoint;
      focusSpy.mockRestore();
    }
  });

  it(
    'focuses the editing host when tapping a nested element inside a contentEditable',
    async () => {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <div data-testid="editor" contenteditable="true">
                    <span data-testid="inner">Edit me</span>
                  </div>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const editor = screen.getByTestId('editor');
      const inner = screen.getByTestId('inner');
      const originalElementFromPoint = document.elementFromPoint;
      // Taps on rich-text content land on inherited-editable descendants, which are
      // not focusable themselves; the editing host must receive focus instead.
      document.elementFromPoint = () => inner;

      try {
        fireEvent.touchStart(inner, {
          touches: [createTouch(inner, { clientX: 0, clientY: 0 })],
        });

        const touchEnd = createNativeTouchEnd(inner, { clientX: 0, clientY: 0 });

        await act(async () => {
          inner.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(true);
        expect(editor).toHaveFocus();
      } finally {
        document.elementFromPoint = originalElementFromPoint;
      }
    },
  );

  it(
    'probes nearby points to resolve a keyboard input retargeted on touchend',
    async () => {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <div data-testid="wrapper" style={{ padding: '20px' }}>
                    <input data-testid="input" type="text" />
                  </div>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const wrapper = screen.getByTestId('wrapper');
      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      const originalElementFromPoint = document.elementFromPoint;
      // The tap point resolves to the wrapper; only a point 16px below resolves to the input,
      // so the input can only be found via the hit-slop probe (not the native event target).
      document.elementFromPoint = ((x: number, y: number) =>
        y === 16 ? input : wrapper) as typeof document.elementFromPoint;

      try {
        fireEvent.touchStart(wrapper, {
          touches: [createTouch(wrapper, { clientX: 0, clientY: 0 })],
        });

        const touchEnd = createNativeTouchEnd(wrapper, { clientX: 0, clientY: 0 });

        await act(async () => {
          wrapper.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(true);
        expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    },
  );

  it(
    'does not focus a keyboard input when the touch moves past the tap threshold',
    async () => {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <input data-testid="input" type="text" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      const originalElementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => input;

      try {
        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 0, clientY: 0 })],
        });

        // Moving past INPUT_TAP_MOVE_THRESHOLD (10px) marks the gesture as a scroll, not a tap.
        fireEvent.touchMove(input, {
          touches: [createTouch(input, { clientX: 0, clientY: 80 })],
        });

        const touchEnd = createNativeTouchEnd(input, { clientX: 0, clientY: 80 });

        await act(async () => {
          input.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(false);
        expect(focusSpy).not.toHaveBeenCalled();

        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 0, clientY: 0 })],
        });
        fireEvent.touchMove(input, {
          touches: [createTouch(input, { clientX: 0, clientY: 5 })],
        });
        const shortMoveTouchEnd = createNativeTouchEnd(input, { clientX: 0, clientY: 5 });
        await act(async () => {
          input.dispatchEvent(shortMoveTouchEnd);
          await flushMicrotasks();
        });

        expect(shortMoveTouchEnd.defaultPrevented).toBe(true);
        expect(input).toHaveFocus();
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    },
  );

  it(
    'restores the previous scroll slack when focus moves to a different scroll container',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup>
                    <div
                      data-testid="scroll1"
                      style={{ height: '200px', 'overflow-y': 'auto', 'padding-bottom': '10px' }}
                    >
                      <div style={{ height: '600px' }} />
                      <input data-testid="input1" type="text" />
                    </div>
                    <div
                      data-testid="scroll2"
                      style={{ height: '200px', 'overflow-y': 'auto', 'padding-bottom': '10px' }}
                    >
                      <div style={{ height: '600px' }} />
                      <input data-testid="input2" type="text" />
                    </div>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll1 = screen.getByTestId('scroll1');
        const scroll2 = screen.getByTestId('scroll2');
        const input1 = screen.getByTestId('input1');
        const input2 = screen.getByTestId('input2');

        const rectFor = (top: number) => () =>
          ({
            top,
            bottom: top + 40,
            height: 40,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          }) as DOMRect;

        for (const scroll of [scroll1, scroll2]) {
          Object.defineProperties(scroll, {
            clientHeight: { configurable: true, value: 200 },
            scrollHeight: { configurable: true, value: 800 },
          });
        }
        // Both containers extend below the reduced viewport bottom (500), so each needs slack.
        scroll1.getBoundingClientRect = rectFor(520);
        scroll2.getBoundingClientRect = rectFor(560);
        input1.getBoundingClientRect = rectFor(540);
        input2.getBoundingClientRect = rectFor(580);

        await act(async () => {
          input1.focus();
          visualViewport.resize(500);
        });

        await waitFor(() => {
          expect(Number.parseFloat(scroll1.style.paddingBottom)).toBeGreaterThan(10);
        });

        await act(async () => {
          input2.focus();
        });

        await waitFor(() => {
          expect(Number.parseFloat(scroll2.style.paddingBottom)).toBeGreaterThan(10);
        });
        expect(scroll1.style.paddingBottom).toBe('10px');
        expect(scroll1.style.overflowAnchor).toBe('');
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'does not steal a tap that lands on an interactive element near a keyboard input',
    async () => {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <input data-testid="input" type="text" />
                  <button data-testid="clear" type="button">
                    Clear
                  </button>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const input = screen.getByTestId('input');
      const clear = screen.getByTestId('clear');
      const focusSpy = vi.spyOn(input, 'focus');
      const originalElementFromPoint = document.elementFromPoint;
      // The tap lands exactly on the button; only the hit-slop probe points
      // resolve to the input. The probe must not steal the button's tap.
      document.elementFromPoint = ((x: number, y: number) =>
        x === 0 && y === 0 ? clear : input) as typeof document.elementFromPoint;

      try {
        fireEvent.touchStart(clear, {
          touches: [createTouch(clear, { clientX: 0, clientY: 0 })],
        });

        const touchEnd = createNativeTouchEnd(clear, { clientX: 0, clientY: 0 });

        await act(async () => {
          clear.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(false);
        expect(focusSpy).not.toHaveBeenCalled();
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    },
  );

  it('preserves native taps on keyboard inputs while pinch-zoomed', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(800);

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <input data-testid="input" type="text" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      const originalElementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => input;

      await act(async () => {
        visualViewport.setScale(1.5);
      });

      try {
        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 0, clientY: 0 })],
        });

        const touchEnd = createNativeTouchEnd(input, { clientX: 0, clientY: 0 });

        await act(async () => {
          input.dispatchEvent(touchEnd);
          await flushMicrotasks();
        });

        expect(touchEnd.defaultPrevented).toBe(false);
        expect(focusSpy).not.toHaveBeenCalled();
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        focusSpy.mockRestore();
      }
    } finally {
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it(
    'restores slack from a removed scroll container before adjusting a new one',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(500);

      try {
        await render(() => (
          <Drawer.Root open modal={false}>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup initialFocus={false}>
                    <div data-testid="scroll1" style={{ 'overflow-y': 'auto', 'padding-bottom': '10px' }}>
                      <input data-testid="input1" type="text" />
                    </div>
                    <div data-testid="scroll2" style={{ 'overflow-y': 'auto' }}>
                      <input data-testid="input2" type="text" />
                    </div>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const scroll1 = screen.getByTestId('scroll1');
        const scroll2 = screen.getByTestId('scroll2');
        const input1 = screen.getByTestId('input1');
        const input2 = screen.getByTestId('input2');
        const rect = (top: number, bottom: number) =>
          ({
            top,
            bottom,
            height: bottom - top,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: top,
            toJSON: () => {},
          }) as DOMRect;

        for (const scroll of [scroll1, scroll2]) {
          Object.defineProperties(scroll, {
            clientHeight: { configurable: true, value: 200 },
            scrollHeight: { configurable: true, value: 800 },
          });
          scroll.getBoundingClientRect = () => rect(300, 700);
        }
        input1.getBoundingClientRect = () => rect(620, 660);
        input2.getBoundingClientRect = () => rect(620, 660);

        await act(async () => {
          input1.focus();
          visualViewport.resize(500);
        });
        await waitFor(() => {
          expect(Number.parseFloat(scroll1.style.paddingBottom)).toBeGreaterThan(10);
        });

        Object.defineProperty(scroll1, 'isConnected', { configurable: true, value: false });
        await act(async () => {
          input2.focus();
        });

        await waitFor(() => {
          expect(Number.parseFloat(scroll2.style.paddingBottom)).toBeGreaterThan(0);
        });
        expect(scroll1.style.paddingBottom).toBe('10px');
        expect(scroll1.style.overflowAnchor).toBe('');
      } finally {
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it('clears inset and slack when the focused field is removed', async () => {
    const restoreInnerHeight = mockWindowInnerHeight(800);
    const visualViewport = mockVisualViewport(500);

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport data-testid="viewport">
                <Drawer.Popup initialFocus={false}>
                  <div data-testid="scroll" style={{ 'overflow-y': 'auto', 'padding-bottom': '10px' }}>
                    <input data-testid="input" type="text" />
                  </div>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const viewport = screen.getByTestId('viewport');
      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');
      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 200 },
        scrollHeight: { configurable: true, value: 800 },
      });
      scroll.getBoundingClientRect = () =>
        ({ top: 300, bottom: 700, left: 0, right: 320, width: 320, height: 400 }) as DOMRect;
      input.getBoundingClientRect = () =>
        ({ top: 620, bottom: 660, left: 0, right: 320, width: 320, height: 40 }) as DOMRect;

      await act(async () => {
        input.focus();
        visualViewport.resize(500);
      });
      await waitFor(() => {
        expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(10);
      });

      const nativeContains = viewport.contains.bind(viewport);
      viewport.contains = (candidate) => (candidate === input ? false : nativeContains(candidate));
      await act(async () => {
        visualViewport.resize(490);
        await flushAnimationFrames(2);
      });

      expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
      expect(scroll.style.paddingBottom).toBe('10px');
    } finally {
      visualViewport.restore();
      restoreInnerHeight();
    }
  });

  it(
    'captures an initially focused input without attempting an unnecessary page restore',
    async () => {
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(500);
      const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

      try {
        await render(() => (
          <Drawer.Root open>
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport data-testid="viewport">
                  <Drawer.Popup initialFocus={false}>
                    <AutoFocusInput />
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        expect(screen.getByTestId('input')).toHaveFocus();
        await waitFor(() => {
          expect(
            screen.getByTestId('viewport').style.getPropertyValue('--drawer-keyboard-inset'),
          ).toBe('300px');
        });
        expect(scrollToSpy).not.toHaveBeenCalled();
      } finally {
        scrollToSpy.mockRestore();
        visualViewport.restore();
        restoreInnerHeight();
      }
    },
  );

  it(
    'ignores a directly captured touch target while a closed drawer remains mounted',
    async () => {
      const originalElementFromPoint = document.elementFromPoint;

      try {
        await render(() => (
          <Drawer.Root
            defaultOpen
            modal={false}
            onOpenChange={(nextOpen, eventDetails) => {
              if (!nextOpen) {
                eventDetails.preventUnmountOnClose();
              }
            }}
          >
            <Drawer.VirtualKeyboardProvider>
              <Drawer.Portal>
                <Drawer.Viewport>
                  <Drawer.Popup initialFocus={false} data-testid="popup">
                    <DirectVirtualKeyboardTouchTarget />
                    <Drawer.Close>Close</Drawer.Close>
                  </Drawer.Popup>
                </Drawer.Viewport>
              </Drawer.Portal>
            </Drawer.VirtualKeyboardProvider>
          </Drawer.Root>
        ));

        const input = screen.getByTestId('input');
        document.elementFromPoint = () => input;

        await act(async () => {
          screen.getByRole('button', { name: 'Close' }).click();
        });
        await waitFor(() => {
          expect(screen.getByTestId('popup')).toHaveAttribute('data-closed', '');
        });

        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 0, clientY: 0 })],
        });
        fireEvent.touchMove(input, { touches: [] });
        input.dispatchEvent(createNativeTouchEnd(input, { clientX: 0, clientY: 0 }));

        expect(input).not.toHaveFocus();
      } finally {
        document.elementFromPoint = originalElementFromPoint;
      }
    },
  );

  it('does not focus a lift-point target outside the drawer', async () => {
    await render(() => (
      <div>
        <input data-testid="outside" type="text" />
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup initialFocus={false}>
                  <input data-testid="inside" type="text" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      </div>
    ));

    const inside = screen.getByTestId('inside');
    const outside = screen.getByTestId('outside');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => outside;

    try {
      fireEvent.touchStart(inside, {
        touches: [createTouch(inside, { clientX: 0, clientY: 0 })],
      });
      inside.dispatchEvent(createNativeTouchEnd(inside, { clientX: 0, clientY: 0 }));

      expect(inside).not.toHaveFocus();
      expect(outside).not.toHaveFocus();
    } finally {
      document.elementFromPoint = originalElementFromPoint;
    }
  });

  it('falls back to the touch target when point lookup misses', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup initialFocus={false}>
                <input data-testid="input" type="text" />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => null;

    try {
      fireEvent.touchStart(input, {
        touches: [createTouch(input, { clientX: 0, clientY: 0 })],
      });
      const touchEnd = createNativeTouchEnd(input, { clientX: 0, clientY: 0 });
      input.dispatchEvent(touchEnd);

      expect(touchEnd.defaultPrevented).toBe(true);
      expect(input).toHaveFocus();
    } finally {
      document.elementFromPoint = originalElementFromPoint;
    }
  });

  it(
    'uses the remaining touch and MouseEvent fallback for keyboard taps',
    async () => {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup initialFocus={false}>
                  <input data-testid="input" type="text" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const input = screen.getByTestId('input');
      const originalElementFromPoint = document.elementFromPoint;
      const pointerEventDescriptor = Object.getOwnPropertyDescriptor(window, 'PointerEvent');
      document.elementFromPoint = () => null;
      Object.defineProperty(window, 'PointerEvent', { configurable: true, value: undefined });
      // jsdom rejects `view: window` here too (see the file-level `PointerEvent` shim).
      const OriginalMouseEvent = window.MouseEvent;
      window.MouseEvent = class extends OriginalMouseEvent {
        constructor(type: string, init?: MouseEventInit) {
          const { view: _view, ...rest } = init ?? {};
          super(type, rest);
        }
      } as typeof MouseEvent;

      try {
        fireEvent.touchStart(input, {
          touches: [createTouch(input, { clientX: 10, clientY: 20 })],
        });
        const touchEnd = new Event('touchend', { bubbles: true, cancelable: true });
        Object.defineProperties(touchEnd, {
          changedTouches: { configurable: true, value: [] },
          touches: {
            configurable: true,
            value: [createTouch(input, { clientX: 10, clientY: 20 })],
          },
        });
        input.dispatchEvent(touchEnd);

        expect(touchEnd.defaultPrevented).toBe(true);
        expect(input).toHaveFocus();
      } finally {
        document.elementFromPoint = originalElementFromPoint;
        window.MouseEvent = OriginalMouseEvent;
        if (pointerEventDescriptor) {
          Object.defineProperty(window, 'PointerEvent', pointerEventDescriptor);
        }
      }
    },
  );

  it('ignores a keyboard tap whose native target is not an element', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup initialFocus={false}>
                <input data-testid="input" type="text" />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => null;

    try {
      fireEvent.touchStart(input, {
        touches: [createTouch(input, { clientX: 10, clientY: 20 })],
      });
      const touchEnd = createNativeTouchEnd(input, { clientX: 10, clientY: 20 });
      touchEnd.composedPath = () => [window];
      input.dispatchEvent(touchEnd);

      expect(touchEnd.defaultPrevented).toBe(false);
      expect(input).not.toHaveFocus();
    } finally {
      document.elementFromPoint = originalElementFromPoint;
    }
  });

  it('ignores touchend without a lift coordinate', async () => {
    await render(() => (
      <Drawer.Root open modal={false}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Viewport>
              <Drawer.Popup initialFocus={false}>
                <input data-testid="input" type="text" />
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    ));

    const input = screen.getByTestId('input');
    fireEvent.touchStart(input, {
      touches: [createTouch(input, { clientX: 10, clientY: 20 })],
    });
    await act(async () => {
      const touchEnd = new Event('touchend', { bubbles: true, cancelable: true });
      Object.defineProperties(touchEnd, {
        changedTouches: { configurable: true, value: [] },
        touches: { configurable: true, value: [] },
      });
      input.dispatchEvent(touchEnd);
      await flushMicrotasks();
    });

    expect(input).not.toHaveFocus();
  });

  it('does not align inputs when visualViewport is unavailable', async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: undefined });

    try {
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport data-testid="viewport">
                <Drawer.Popup initialFocus={false}>
                  <input data-testid="input" type="text" />
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      await act(async () => {
        screen.getByTestId('input').focus();
        await flushAnimationFrames(2);
      });

      expect(screen.getByTestId('viewport').style.getPropertyValue('--drawer-keyboard-inset')).toBe(
        '0px',
      );
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'visualViewport', originalDescriptor);
      }
    }
  });

  describe('layout viewport resized for the keyboard (Chrome on iOS)', () => {
    function renderKeyboardDrawer() {
      return render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport data-testid="viewport">
                <Drawer.Popup>
                  <Drawer.Content
                    data-testid="scroll"
                    style={{ height: '420px', 'overflow-y': 'auto', 'padding-bottom': '20px' }}
                  >
                    <div style={{ height: '900px' }} />
                    <input data-testid="input" type="text" />
                  </Drawer.Content>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));
    }

    // New Chrome on iOS shrinks `svh` for the keyboard before resizing the layout viewport.
    function mockSmallViewportHeight(initialHeight: number) {
      const originalDescriptor = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        'offsetHeight',
      )!;
      let smallViewportHeight = initialHeight;

      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
        configurable: true,
        get(this: HTMLElement) {
          return this.style.height === '100svh'
            ? smallViewportHeight
            : originalDescriptor.get!.call(this);
        },
      });

      return {
        set(nextHeight: number) {
          smallViewportHeight = nextHeight;
        },
        restore() {
          Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalDescriptor);
        },
      };
    }

    function mockScrollGeometry(scroll: HTMLElement, input: HTMLElement) {
      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 380 },
        scrollHeight: { configurable: true, value: 1200 },
      });
      // The shrunken viewport keeps the scroller above the keyboard.
      scroll.getBoundingClientRect = () => new DOMRect(0, 100, 320, 380);
      input.getBoundingClientRect = () => new DOMRect(0, 650 - scroll.scrollTop, 320, 40);
    }

    it(
      'applies no keyboard inset or slack when the small viewport follows the keyboard',
      async () => {
        const innerHeight = mockResizableInnerHeight(800);
        const visualViewport = mockVisualViewport(800);
        const smallViewport = mockSmallViewportHeight(800);
        vi.useFakeTimers();

        try {
          await renderKeyboardDrawer();

          const viewport = screen.getByTestId('viewport');
          const scroll = screen.getByTestId('scroll');
          const input = screen.getByTestId('input');

          // The scroller lays out inside the layout viewport; against the full-height one, the
          // keyboard would overlap its bottom 220px.
          scroll.getBoundingClientRect = () => new DOMRect(0, window.innerHeight - 500, 320, 420);

          await act(async () => {
            input.focus();
            smallViewport.set(500);
            visualViewport.resize(500);
            vi.advanceTimersToNextFrame();
          });
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
          expect(scroll.style.paddingBottom).toBe('20px');

          await act(async () => {
            innerHeight.resize(650);
            vi.advanceTimersToNextFrame();
          });
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
          expect(scroll.style.paddingBottom).toBe('20px');
        } finally {
          vi.useRealTimers();
          smallViewport.restore();
          visualViewport.restore();
          innerHeight.restore();
        }
      },
    );

    it(
      'aligns the focused field once the layout viewport has shrunk to the visual viewport',
      async () => {
        const innerHeight = mockResizableInnerHeight(800);
        const visualViewport = mockVisualViewport(800);
        vi.useFakeTimers();

        try {
          await renderKeyboardDrawer();

          const viewport = screen.getByTestId('viewport');
          const scroll = screen.getByTestId('scroll');
          const input = screen.getByTestId('input');

          mockScrollGeometry(scroll, input);
          scroll.scrollTo = (options?: ScrollToOptions | number) => {
            if (typeof options === 'object' && options !== null && options.top !== undefined) {
              scroll.scrollTop = options.top;
            }
          };

          // The visual viewport shrinks first; the layout viewport follows a frame later.
          await act(async () => {
            input.focus();
            scroll.scrollTop = 0;
            visualViewport.resize(500);
            vi.advanceTimersToNextFrame();
          });
          await act(async () => {
            innerHeight.resize(500);
            await vi.advanceTimersByTimeAsync(200);
          });

          const inputRect = input.getBoundingClientRect();
          expect((inputRect.top + inputRect.bottom) / 2).toBeCloseTo((100 + 480) / 2, 0);
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
          expect(scroll.style.paddingBottom).toBe('20px');
        } finally {
          vi.useRealTimers();
          visualViewport.restore();
          innerHeight.restore();
        }
      },
    );

    it(
      'scrolls the focused field once the layout viewport reaches the visual viewport',
      async () => {
        const innerHeight = mockResizableInnerHeight(800);
        const visualViewport = mockVisualViewport(800);
        const smallViewport = mockSmallViewportHeight(800);
        vi.useFakeTimers();

        try {
          await renderKeyboardDrawer();

          const scroll = screen.getByTestId('scroll');
          const input = screen.getByTestId('input');

          mockScrollGeometry(scroll, input);
          const scrollToSpy = vi.spyOn(scroll, 'scrollTo').mockImplementation(() => {});

          await act(async () => {
            input.focus();
            smallViewport.set(500);
            visualViewport.resize(500);
            vi.advanceTimersToNextFrame();
          });
          // The layout viewport can pause on its way down.
          await act(async () => {
            innerHeight.resize(700);
            vi.advanceTimersToNextFrame();
          });
          await act(async () => {
            innerHeight.resize(600);
            vi.advanceTimersToNextFrame();
            vi.advanceTimersToNextFrame();
            vi.advanceTimersToNextFrame();
          });
          expect(scrollToSpy).not.toHaveBeenCalled();

          await act(async () => {
            innerHeight.resize(500);
            vi.advanceTimersToNextFrame();
            vi.advanceTimersToNextFrame();
          });
          expect(scrollToSpy).toHaveBeenCalledTimes(1);
        } finally {
          vi.useRealTimers();
          smallViewport.restore();
          visualViewport.restore();
          innerHeight.restore();
        }
      },
    );

    it(
      'waits for the layout viewport to grow to a shorter keyboard before scrolling',
      async () => {
        const innerHeight = mockResizableInnerHeight(800);
        const visualViewport = mockVisualViewport(800);
        const smallViewport = mockSmallViewportHeight(800);
        vi.useFakeTimers();

        try {
          await renderKeyboardDrawer();

          const scroll = screen.getByTestId('scroll');
          const input = screen.getByTestId('input');

          mockScrollGeometry(scroll, input);
          const scrollToSpy = vi.spyOn(scroll, 'scrollTo').mockImplementation(() => {});

          await act(async () => {
            input.focus();
            smallViewport.set(500);
            visualViewport.resize(500);
            vi.advanceTimersToNextFrame();
          });
          await act(async () => {
            innerHeight.resize(500);
            await vi.advanceTimersByTimeAsync(2000);
          });
          expect(scrollToSpy).toHaveBeenCalledTimes(1);
          scrollToSpy.mockClear();

          // The keyboard gets shorter while staying open; the layout viewport follows later.
          await act(async () => {
            smallViewport.set(540);
            visualViewport.resize(540);
            vi.advanceTimersToNextFrame();
            vi.advanceTimersToNextFrame();
            vi.advanceTimersToNextFrame();
          });
          expect(scrollToSpy).not.toHaveBeenCalled();

          await act(async () => {
            innerHeight.resize(540);
            vi.advanceTimersToNextFrame();
            vi.advanceTimersToNextFrame();
          });
          expect(scrollToSpy).toHaveBeenCalledTimes(1);
        } finally {
          vi.useRealTimers();
          smallViewport.restore();
          visualViewport.restore();
          innerHeight.restore();
        }
      },
    );

    it(
      'does not treat a plain resize of both viewports as the software keyboard',
      async () => {
        const innerHeight = mockResizableInnerHeight(800);
        const visualViewport = mockVisualViewport(800);
        vi.useFakeTimers();

        try {
          await renderKeyboardDrawer();

          const viewport = screen.getByTestId('viewport');
          const scroll = screen.getByTestId('scroll');
          const input = screen.getByTestId('input');

          mockScrollGeometry(scroll, input);
          const scrollToSpy = vi.spyOn(scroll, 'scrollTo').mockImplementation(() => {});

          await act(async () => {
            input.focus();
            await vi.advanceTimersByTimeAsync(100);
          });

          // A window resize (or rotation) moves both viewports together.
          await act(async () => {
            visualViewport.resize(500);
            innerHeight.resize(500);
            await vi.advanceTimersByTimeAsync(200);
          });

          expect(scrollToSpy).not.toHaveBeenCalled();
          expect(['', '0px']).toContain(viewport.style.getPropertyValue('--drawer-keyboard-inset'));
          expect(scroll.style.paddingBottom).toBe('20px');
        } finally {
          vi.useRealTimers();
          visualViewport.restore();
          innerHeight.restore();
        }
      },
    );

    it(
      'clears the keyboard inset and slack once the layout viewport catches up with the visual viewport',
      async () => {
        const innerHeight = mockResizableInnerHeight(800);
        const visualViewport = mockVisualViewport(800);
        vi.useFakeTimers();

        try {
          await renderKeyboardDrawer();

          const viewport = screen.getByTestId('viewport');
          const scroll = screen.getByTestId('scroll');
          const input = screen.getByTestId('input');

          // jsdom: the layout a browser gives the scroller and its 900px spacer.
          Object.defineProperties(scroll, {
            clientHeight: { configurable: true, value: 420 },
            scrollHeight: { configurable: true, value: 1200 },
          });
          // Place the scroller so the keyboard overlaps its bottom 220px.
          let scrollBottom = 720;
          scroll.getBoundingClientRect = () => new DOMRect(0, scrollBottom - 420, 320, 420);

          // Let the alignment passes finish so only the resize can re-measure.
          await act(async () => {
            input.focus();
            visualViewport.resize(500);
            await vi.advanceTimersByTimeAsync(2000);
          });
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('300px');
          expect(scroll.style.paddingBottom).toBe('240px');

          // The layout viewport catches up and the fixed drawer lays out inside it.
          scrollBottom = 480;
          await act(async () => {
            innerHeight.resize(500);
            vi.advanceTimersToNextFrame();
          });
          expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
          expect(scroll.style.paddingBottom).toBe('20px');
        } finally {
          vi.useRealTimers();
          visualViewport.restore();
          innerHeight.restore();
        }
      },
    );

    it(
      'preserves native taps while the keyboard is open and refocuses once it closes',
      async () => {
        const innerHeight = mockResizableInnerHeight(800);
        const visualViewport = mockVisualViewport(800);
        vi.useFakeTimers();

        try {
          await renderKeyboardDrawer();

          const input = screen.getByTestId('input');

          const tap = async () => {
            fireEvent.touchStart(input, {
              touches: [createTouch(input, { clientX: 0, clientY: 0 })],
            });
            const touchEnd = createNativeTouchEnd(input, { clientX: 0, clientY: 0 });
            await act(async () => {
              input.dispatchEvent(touchEnd);
            });
            return touchEnd;
          };

          await act(async () => {
            input.focus();
            visualViewport.resize(500);
            vi.advanceTimersToNextFrame();
          });
          await act(async () => {
            innerHeight.resize(500);
            await vi.advanceTimersByTimeAsync(200);
          });

          const focusSpy = vi.spyOn(input, 'focus');
          const originalElementFromPoint = document.elementFromPoint;
          document.elementFromPoint = () => input;

          try {
            // The overlap is gone, but the keyboard is still open.
            expect((await tap()).defaultPrevented).toBe(false);
            expect(focusSpy).not.toHaveBeenCalled();

            await act(async () => {
              visualViewport.resize(800);
              innerHeight.resize(800);
              await vi.advanceTimersByTimeAsync(200);
            });

            expect((await tap()).defaultPrevented).toBe(true);
            expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
          } finally {
            document.elementFromPoint = originalElementFromPoint;
            focusSpy.mockRestore();
          }
        } finally {
          vi.useRealTimers();
          visualViewport.restore();
          innerHeight.restore();
        }
      },
    );
  });

  describe('alignment on Android', () => {
    // Visible band above a 500px keyboard: [300, 500].
    async function renderAlignmentDrawer(inputTop: number, textareaHeight?: number) {
      const inputHeight = textareaHeight ?? 40;
      await render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <Drawer.Content data-testid="scroll" style={{ height: '420px', 'overflow-y': 'auto' }}>
                    <div style={{ height: '900px' }} />
                    {textareaHeight === undefined ? (
                      <input data-testid="input" type="text" />
                    ) : (
                      <textarea data-testid="input" />
                    )}
                  </Drawer.Content>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ));

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');

      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 420 },
        scrollHeight: { configurable: true, value: 1200 },
      });
      scroll.getBoundingClientRect = () =>
        ({
          top: 300,
          bottom: 720,
          height: 420,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: 300,
          toJSON: () => {},
        }) as DOMRect;
      input.getBoundingClientRect = () => {
        const top = inputTop - scroll.scrollTop;
        return {
          top,
          bottom: top + inputHeight,
          height: inputHeight,
          left: 0,
          right: 320,
          width: 320,
          x: 0,
          y: top,
          toJSON: () => {},
        } as DOMRect;
      };

      return { scroll, input };
    }

    it.each([
      { name: 'leaves a visible field in place on Android', android: true, expected: [] },
      { name: 'centers a visible field elsewhere', android: false, expected: [50] },
      {
        name: 'reveals a covered field by the minimum distance on Android',
        android: true,
        inputTop: 650,
        expected: [206],
      },
      { name: 'centers a covered field elsewhere', android: false, inputTop: 650, expected: [270] },
      {
        name: 'leaves a tall textarea that fits the visible band in place on Android',
        android: true,
        inputTop: 320,
        textareaHeight: 175,
        expected: [],
      },
      {
        name: 'reveals a covered tall textarea without hiding its bottom on Android',
        android: true,
        inputTop: 350,
        textareaHeight: 190,
        expected: [45],
      },
      {
        name: 'aligns the top of a textarea taller than the visible band on Android',
        android: true,
        inputTop: 350,
        textareaHeight: 300,
        expected: [50],
      },
    ])('$name', async ({ android, inputTop = 430, textareaHeight, expected }) => {
      platformMock.android = android;
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        const { scroll, input } = await renderAlignmentDrawer(inputTop, textareaHeight);
        const scrollToSpy = vi.fn((options?: ScrollToOptions | number) => {
          if (typeof options === 'object' && options !== null && options.top !== undefined) {
            scroll.scrollTop = options.top;
          }
        });
        scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;
        expect(scroll.scrollTop).toBe(0);

        await act(async () => {
          input.focus({ preventScroll: true });
          visualViewport.resize(500);
        });
        await act(async () => {
          await flushAnimationFrames(10);
        });

        expect(scrollToSpy.mock.calls.map(([options]) => (options as ScrollToOptions).top)).toEqual(
          expected,
        );
      } finally {
        platformMock.android = false;
        visualViewport.restore();
        restoreInnerHeight();
      }
    });

    it('re-issues a canceled alignment scroll within a few frames', async () => {
      platformMock.android = true;
      const restoreInnerHeight = mockWindowInnerHeight(800);
      const visualViewport = mockVisualViewport(800);
      vi.useFakeTimers();

      try {
        const { scroll, input } = await renderAlignmentDrawer(650);
        // The mock never moves, standing in for a smooth scroll canceled by Chrome's
        // focused-editable reveal.
        const scrollToSpy = vi.fn();
        scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;
        expect(scroll.scrollTop).toBe(0);

        await act(async () => {
          input.focus({ preventScroll: true });
          visualViewport.resize(500);
          vi.advanceTimersToNextFrame();
          vi.advanceTimersToNextFrame();
        });
        expect(scrollToSpy).toHaveBeenCalledTimes(1);

        await act(async () => {
          for (let i = 0; i < 4; i += 1) {
            vi.advanceTimersToNextFrame();
          }
        });
        expect(scrollToSpy).toHaveBeenCalledTimes(2);
        expect(scrollToSpy).toHaveBeenLastCalledWith(expect.objectContaining({ top: 206 }));
      } finally {
        vi.useRealTimers();
        platformMock.android = false;
        visualViewport.restore();
        restoreInnerHeight();
      }
    });

    it.each([
      {
        name: 'reveals a covered field when the keyboard shrinks the layout viewport on Android',
        android: true,
        expected: [206],
      },
      {
        name: 'does not treat a shrinking layout viewport as the keyboard elsewhere',
        android: false,
        expected: [],
      },
    ])('$name', async ({ android, expected }) => {
      platformMock.android = android;
      const innerHeight = mockResizableInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        const { scroll, input } = await renderAlignmentDrawer(650);
        const scrollToSpy = vi.fn((options?: ScrollToOptions | number) => {
          if (typeof options === 'object' && options !== null && options.top !== undefined) {
            scroll.scrollTop = options.top;
          }
        });
        scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;
        expect(scroll.scrollTop).toBe(0);

        await act(async () => {
          input.focus({ preventScroll: true });
          // `interactive-widget=resizes-content`: both viewports shrink together.
          innerHeight.resize(500);
          visualViewport.resize(500);
        });
        await act(async () => {
          await flushAnimationFrames(10);
        });

        expect(scrollToSpy.mock.calls.map(([options]) => (options as ScrollToOptions).top)).toEqual(
          expected,
        );
      } finally {
        platformMock.android = false;
        visualViewport.restore();
        innerHeight.restore();
      }
    });

    it.each([
      { name: 'adds no scroll slack for a sub-pixel overlap', bottom: 500.4, expected: '' },
      { name: 'adds scroll slack for an overlap above a pixel', bottom: 502, expected: '18px' },
    ])('$name', async ({ bottom, expected }) => {
      platformMock.android = true;
      const innerHeight = mockResizableInnerHeight(800);
      const visualViewport = mockVisualViewport(800);

      try {
        const { scroll, input } = await renderAlignmentDrawer(430);
        scroll.getBoundingClientRect = () =>
          ({
            top: bottom - 420,
            bottom,
            height: 420,
            left: 0,
            right: 320,
            width: 320,
            x: 0,
            y: bottom - 420,
            toJSON: () => {},
          }) as DOMRect;
        expect(scroll.style.paddingBottom).toBe('');

        await act(async () => {
          input.focus({ preventScroll: true });
          innerHeight.resize(500);
          visualViewport.resize(500);
        });
        await act(async () => {
          await flushAnimationFrames(10);
        });

        expect(scroll.style.paddingBottom).toBe(expected);
      } finally {
        platformMock.android = false;
        visualViewport.restore();
        innerHeight.restore();
      }
    });

    it('does not treat a rotation as the keyboard on Android', async () => {
      platformMock.android = true;
      const innerHeight = mockResizableInnerHeight(800);
      const visualViewport = mockVisualViewport(800);
      const innerWidthDescriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth');

      try {
        const { scroll, input } = await renderAlignmentDrawer(650);
        const scrollToSpy = vi.fn();
        scroll.scrollTo = scrollToSpy as unknown as typeof scroll.scrollTo;

        await act(async () => {
          input.focus({ preventScroll: true });
          Object.defineProperty(window, 'innerWidth', {
            configurable: true,
            value: window.innerWidth + 400,
          });
          innerHeight.resize(500);
          visualViewport.resize(500);
        });
        await act(async () => {
          await flushAnimationFrames(10);
        });

        expect(scrollToSpy).not.toHaveBeenCalled();
      } finally {
        platformMock.android = false;
        if (innerWidthDescriptor) {
          Object.defineProperty(window, 'innerWidth', innerWidthDescriptor);
        }
        visualViewport.restore();
        innerHeight.restore();
      }
    });
  });
});
