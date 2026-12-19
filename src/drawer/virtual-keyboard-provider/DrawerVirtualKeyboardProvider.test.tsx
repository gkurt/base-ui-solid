// Port of packages/react/src/drawer/virtual-keyboard-provider/DrawerVirtualKeyboardProvider.test.tsx
// Solid: `setProps` becomes signals, `act` becomes `flush`. Upstream runs every case only in real
// browsers (`skipIf(isJSDOM)`); here they run in jsdom with the same geometry stubs upstream uses
// (`getBoundingClientRect`, `clientHeight`/`scrollHeight`, a mocked `visualViewport` and
// `innerHeight`), plus an `offsetHeight` stub for the provider's `100svh` probe (jsdom has no
// layout, so the probe would read 0 and look like a layout viewport that follows the keyboard).
// `render` is synchronous, so tests let the popup's mount-time initial focus frame run
// (`settleMount`) before moving focus, as upstream's async `render` does.
//
// A representative core is ported: keyboard inset and scroll slack, centering, restore on blur /
// close / removal, tap-to-focus and its guards (no touchstart, touchcancel, nested drawer, already
// focused, disabled controls, outside targets), and the Android-vs-iOS alignment table.
// Dropped (about 70 cases), grouped:
// - WebKit reveal-scroll handling: preempted focus geometry, window scroll pinning, the
//   `focus`-before-`focusin` iOS 27 path and the delayed realign passes (need real scroll/focus
//   timing of WebKit to be meaningful).
// - Settle / stall detection of in-flight smooth scrolls and their re-issue counters on Android
//   (rely on frame-accurate smooth scrolling).
// - 'layout viewport resized for the keyboard (Chrome on iOS)' group (needs `svh` resolving
//   differently from `innerHeight` over time).
// - Shadow-root focus capture and point hit-testing cases, label/contentEditable/picker/range
//   tap variants beyond the disabled-control and label-redirect guards, pinch-zoom variants other
//   than 'does not add keyboard scroll slack while pinch-zoomed', and the first-tap activation case
//   that hit-tests a real fixed-position layout.
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { flush, fireEvent, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Drawer } from '..';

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

function rect(top: number, height: number): DOMRect {
  return {
    top,
    bottom: top + height,
    height,
    left: 0,
    right: 320,
    width: 320,
    x: 0,
    y: top,
    toJSON: () => {},
  } as DOMRect;
}

function createTouch(target: EventTarget, point: { clientX: number; clientY: number }) {
  return { identifier: 1, target, ...point };
}

function createNativeTouchEvent(
  type: 'touchend' | 'touchcancel',
  target: EventTarget,
  point: { clientX: number; clientY: number },
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'changedTouches', {
    value: [createTouch(target, point)],
    configurable: true,
  });
  Object.defineProperty(event, 'touches', { value: [], configurable: true });
  return event;
}

function touchStart(element: Element) {
  fireEvent.touchStart(element, { touches: [createTouch(element, { clientX: 0, clientY: 0 })] });
}

function touchEnd(element: Element) {
  const event = createNativeTouchEvent('touchend', element, { clientX: 0, clientY: 0 });
  element.dispatchEvent(event);
  flush();
  return event;
}

function mockVisualViewport(height: number) {
  const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const listeners = new Map<string, Set<EventListener>>();

  const visualViewport = {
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
    value: visualViewport as unknown as VisualViewport,
  });

  function emit(type: string) {
    listeners.get(type)?.forEach((listener) => listener(new Event(type)));
  }

  return {
    restore() {
      if (originalDescriptor) {
        Object.defineProperty(window, 'visualViewport', originalDescriptor);
      } else {
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: undefined });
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
  };
}

function mockWindowInnerHeight(innerHeight: number) {
  const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: innerHeight });
  return () => {
    if (originalDescriptor) {
      Object.defineProperty(window, 'innerHeight', originalDescriptor);
    }
  };
}

/**
 * Solid: `render` is synchronous, so the popup's mount-time initial focus frame (which upstream's
 * async `render` lets run first) is still pending. Let it run before a test moves focus.
 */
async function settleMount() {
  await flushAnimationFrames(2);
}

async function flushAnimationFrames(count: number) {
  for (let i = 0; i < count; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      requestAnimationFrame(resolve);
    });
  }
  flush();
}

function stubScrollGeometry(scroll: HTMLElement, input: HTMLElement, inputTop: number) {
  Object.defineProperties(scroll, {
    clientHeight: { configurable: true, value: 420 },
    scrollHeight: { configurable: true, value: 1200 },
  });
  scroll.getBoundingClientRect = () => rect(300, 420);
  input.getBoundingClientRect = () => rect(inputTop - scroll.scrollTop, 40);
}

function ScrollDrawer(props: { open?: () => boolean; provider?: boolean }) {
  // A function: the parts must be created under `Drawer.Root`.
  const content = () => (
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
            <button data-testid="item" type="button">
              Item
            </button>
          </Drawer.Content>
        </Drawer.Popup>
      </Drawer.Viewport>
    </Drawer.Portal>
  );
  // A plain call, not a conditional expression: the compiler would wrap that in a memo created
  // on first read, which can happen inside a ref callback.
  const open = () => (props.open ? props.open() : true);
  return (
    <Drawer.Root open={open()} modal={false}>
      {props.provider === false ? (
        content()
      ) : (
        <Drawer.VirtualKeyboardProvider>{content()}</Drawer.VirtualKeyboardProvider>
      )}
    </Drawer.Root>
  );
}

function TapDrawer(props: { children?: any }) {
  return (
    <Drawer.Root open modal={false}>
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Viewport>
            <Drawer.Popup data-testid="popup">
              {props.children ?? <input data-testid="input" type="text" />}
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}

describe('<Drawer.VirtualKeyboardProvider />', () => {
  const offsetHeightDescriptor = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'offsetHeight',
  )!;
  const originalElementFromPoint = document.elementFromPoint;
  let restoreInnerHeight: () => void;

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    restoreInnerHeight = mockWindowInnerHeight(800);
    // The provider's `100svh` probe: a browser lays it out at the small viewport height.
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.style.height === '100svh') {
          return window.innerHeight;
        }
        return offsetHeightDescriptor.get!.call(this);
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeightDescriptor);
    document.elementFromPoint = originalElementFromPoint;
    restoreInnerHeight();
    platformMock.android = false;
  });

  it('compensates for keyboard overlap without adding extra spacing and centers the focused input', async () => {
    const visualViewport = mockVisualViewport(800);

    try {
      render(() => <ScrollDrawer />);
      await settleMount();

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');
      stubScrollGeometry(scroll, input, 650);
      scroll.scrollTo = ((options?: ScrollToOptions | number) => {
        if (typeof options === 'object' && options !== null && options.top !== undefined) {
          scroll.scrollTop = options.top;
        }
      }) as typeof scroll.scrollTo;

      const keyboardViewportHeight = 500;
      input.focus();
      scroll.scrollTop = 0;
      visualViewport.resize(keyboardViewportHeight);
      flush();

      await waitFor(() => {
        expect(scroll.style.paddingBottom).toBe('240px');
      });
      expect(scroll.style.scrollPaddingBottom).not.toBe('');
      expect(scroll.style.overflowAnchor).toBe('none');
      expect(
        screen.getByTestId('viewport').style.getPropertyValue('--drawer-keyboard-inset'),
      ).toBe('300px');
      await waitFor(() => {
        const scrollRect = scroll.getBoundingClientRect();
        const inputRect = input.getBoundingClientRect();
        const inputCenter = (inputRect.top + inputRect.bottom) / 2;
        const visibleCenter = (scrollRect.top + keyboardViewportHeight) / 2;
        expect(inputCenter).toBeCloseTo(visibleCenter, 0);
      });

      input.blur();
      flush();

      await waitFor(() => {
        expect(scroll.style.paddingBottom).toBe('20px');
      });
      expect(scroll.style.scrollPaddingBottom).toBe('');
      expect(scroll.style.overflowAnchor).toBe('auto');
    } finally {
      visualViewport.restore();
    }
  });

  it('does not add keyboard scroll slack by default', async () => {
    const visualViewport = mockVisualViewport(800);

    try {
      render(() => <ScrollDrawer provider={false} />);
      await settleMount();

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');
      stubScrollGeometry(scroll, input, 650);

      input.focus();
      visualViewport.resize(500);
      await flushAnimationFrames(3);

      expect(scroll.style.paddingBottom).toBe('20px');
      expect(scroll.style.scrollPaddingBottom).toBe('');
      expect(scroll.scrollTop).toBe(0);
    } finally {
      visualViewport.restore();
    }
  });

  it('restores keyboard scroll slack when the drawer closes', async () => {
    const visualViewport = mockVisualViewport(800);
    const [open, setOpen] = signal(true);

    try {
      render(() => <ScrollDrawer open={open} />);
      await settleMount();

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');
      stubScrollGeometry(scroll, input, 650);
      scroll.scrollTo = (() => {}) as typeof scroll.scrollTo;

      input.focus();
      visualViewport.resize(500);
      flush();

      await waitFor(() => {
        expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(20);
      });
      expect(scroll.style.overflowAnchor).toBe('none');

      setOpen(false);
      flush();

      await waitFor(() => {
        expect(scroll.style.paddingBottom).toBe('20px');
      });
      expect(scroll.style.scrollPaddingBottom).toBe('');
      expect(scroll.style.overflowAnchor).toBe('auto');
    } finally {
      visualViewport.restore();
    }
  });

  it('releases keyboard inset and scroll slack on the next frame after focus leaves the field', async () => {
    const visualViewport = mockVisualViewport(800);

    try {
      render(() => <ScrollDrawer />);
      await settleMount();

      const viewport = screen.getByTestId('viewport');
      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');
      const item = screen.getByTestId('item');
      stubScrollGeometry(scroll, input, 650);
      scroll.scrollTo = (() => {}) as typeof scroll.scrollTo;

      input.focus();
      visualViewport.resize(500);
      flush();

      await waitFor(() => {
        expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(20);
      });

      const paddingBottom = scroll.style.paddingBottom;
      const inset = viewport.style.getPropertyValue('--drawer-keyboard-inset');

      // A tap's `mousedown` moves focus, and its `mouseup` and `click` are hit-tested at the
      // same point in the same task, so nothing under the finger may move synchronously.
      item.focus();
      flush();

      expect(scroll.style.paddingBottom).toBe(paddingBottom);
      expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe(inset);

      await flushAnimationFrames(1);

      expect(scroll.style.paddingBottom).toBe('20px');
      expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
    } finally {
      visualViewport.restore();
    }
  });

  it('does not add keyboard scroll slack while pinch-zoomed', async () => {
    const visualViewport = mockVisualViewport(800);

    try {
      render(() => <ScrollDrawer />);
      await settleMount();

      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');
      stubScrollGeometry(scroll, input, 650);

      visualViewport.setScale(2);
      input.focus();
      visualViewport.resize(500);
      await flushAnimationFrames(3);

      expect(scroll.style.paddingBottom).toBe('20px');
      expect(
        screen.getByTestId('viewport').style.getPropertyValue('--drawer-keyboard-inset'),
      ).toBe('0px');
    } finally {
      visualViewport.restore();
    }
  });

  it('clears inset and slack when the focused field is removed', async () => {
    const visualViewport = mockVisualViewport(500);

    try {
      render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport data-testid="viewport">
                <Drawer.Popup initialFocus={false}>
                  <div
                    data-testid="scroll"
                    style={{ 'overflow-y': 'auto', 'padding-bottom': '10px' }}
                  >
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
      scroll.getBoundingClientRect = () => rect(300, 400);
      input.getBoundingClientRect = () => rect(620, 40);
      scroll.scrollTo = (() => {}) as typeof scroll.scrollTo;

      input.focus();
      visualViewport.resize(500);
      flush();
      await waitFor(() => {
        expect(Number.parseFloat(scroll.style.paddingBottom)).toBeGreaterThan(10);
      });

      const nativeContains = viewport.contains.bind(viewport);
      viewport.contains = (candidate) => (candidate === input ? false : nativeContains(candidate));
      visualViewport.resize(490);
      await flushAnimationFrames(2);

      expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('0px');
      expect(scroll.style.paddingBottom).toBe('10px');
    } finally {
      visualViewport.restore();
    }
  });

  it('does not align inputs when visualViewport is unavailable', async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: undefined });

    try {
      render(() => (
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

      screen.getByTestId('input').focus();
      await flushAnimationFrames(2);

      expect(screen.getByTestId('viewport').style.getPropertyValue('--drawer-keyboard-inset')).toBe(
        '0px',
      );
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'visualViewport', originalDescriptor);
      }
    }
  });

  it('removes the keyboard inset variable when the drawer unmounts', async () => {
    const visualViewport = mockVisualViewport(800);
    const [open, setOpen] = signal(true);

    try {
      render(() => <ScrollDrawer open={open} />);
      await settleMount();
      const viewport = screen.getByTestId('viewport');
      const scroll = screen.getByTestId('scroll');
      const input = screen.getByTestId('input');
      stubScrollGeometry(scroll, input, 650);
      scroll.scrollTo = (() => {}) as typeof scroll.scrollTo;

      input.focus();
      visualViewport.resize(500);
      flush();
      await waitFor(() => {
        expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('300px');
      });

      setOpen(false);
      flush();
      expect(viewport.style.getPropertyValue('--drawer-keyboard-inset')).toBe('');
      expect(document.querySelectorAll('[style*="100svh"]')).toHaveLength(0);
    } finally {
      visualViewport.restore();
    }
  });

  describe('tap to focus', () => {
    it('focuses a keyboard input on touchend and suppresses the native tap', () => {
      // jsdom rejects the provider's `view: window` (vitest's global `window` is not jsdom's own
      // Window object), so the replacement click is built without it here.
      const OriginalPointerEvent = window.PointerEvent;
      window.PointerEvent = class extends OriginalPointerEvent {
        constructor(type: string, init?: PointerEventInit) {
          const { view: _view, ...rest } = init ?? {};
          super(type, rest);
        }
      } as typeof PointerEvent;
      onTestFinished(() => {
        window.PointerEvent = OriginalPointerEvent;
      });
      render(() => <TapDrawer />);

      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      const onClick = vi.fn();
      input.addEventListener('click', onClick);
      document.elementFromPoint = () => input;

      touchStart(input);
      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(true);
      expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
      expect(input).toHaveFocus();
      // Preventing touchend drops the compatibility click, so an untrusted replacement is sent.
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('focuses a keyboard input with data-base-ui-swipe-ignore without starting drawer swipe', () => {
      render(() => (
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
      document.elementFromPoint = () => input;

      touchStart(input);
      expect(backdrop).not.toHaveAttribute('data-swiping');

      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(true);
      expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
      expect(backdrop).not.toHaveAttribute('data-swiping');
    });

    it('focuses the control of a tapped label', () => {
      render(() => (
        <TapDrawer>
          <label data-testid="label">
            Name
            <input data-testid="input" type="text" />
          </label>
        </TapDrawer>
      ));

      const label = screen.getByTestId('label');
      const input = screen.getByTestId('input');
      document.elementFromPoint = () => label;

      touchStart(label);
      // A tap on a label resolves to its keyboard control, which is focused synchronously.
      const event = touchEnd(label);
      expect(event.defaultPrevented).toBe(true);
      expect(input).toHaveFocus();
    });

    it('does not focus a keyboard input on touchend without touchstart', () => {
      render(() => <TapDrawer />);

      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      document.elementFromPoint = () => input;

      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    });

    it('does not focus a keyboard input after touchcancel', () => {
      render(() => <TapDrawer />);

      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      document.elementFromPoint = () => input;

      touchStart(input);
      input.dispatchEvent(
        createNativeTouchEvent('touchcancel', input, { clientX: 0, clientY: 0 }),
      );
      flush();
      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    });

    it('does not focus a keyboard input after the touch moved past the tap threshold', () => {
      render(() => <TapDrawer />);

      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      document.elementFromPoint = () => input;

      touchStart(input);
      fireEvent.touchMove(input, {
        touches: [createTouch(input, { clientX: 0, clientY: 40 })],
      });
      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    });

    it('does not focus a keyboard input while a nested drawer is open', async () => {
      render(() => (
        <TapDrawer>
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
        </TapDrawer>
      ));

      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      document.elementFromPoint = () => input;

      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-nested-drawer-open', '');
      });

      touchStart(input);
      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    });

    it('preserves native taps on an already-focused keyboard input', () => {
      const visualViewport = mockVisualViewport(500);

      try {
        render(() => <TapDrawer />);

        const input = screen.getByTestId('input');
        input.focus();
        flush();

        const focusSpy = vi.spyOn(input, 'focus');
        document.elementFromPoint = () => input;

        touchStart(input);
        const event = touchEnd(input);

        expect(event.defaultPrevented).toBe(false);
        expect(focusSpy).not.toHaveBeenCalled();
      } finally {
        visualViewport.restore();
      }
    });

    it.each([
      ['disabled inputs', <input data-testid="input" type="text" disabled />],
      ['disabled textareas', <textarea data-testid="input" disabled />],
      ['picker inputs', <input data-testid="input" type="date" />],
    ])('preserves native taps on %s', (_name, control) => {
      render(() => <TapDrawer>{control}</TapDrawer>);

      const input = screen.getByTestId('input');
      const focusSpy = vi.spyOn(input, 'focus');
      document.elementFromPoint = () => input;

      touchStart(input);
      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    });

    it('does not focus a lift-point target outside the drawer', () => {
      render(() => (
        <>
          <input data-testid="outside" type="text" />
          <TapDrawer />
        </>
      ));

      const input = screen.getByTestId('input');
      const outside = screen.getByTestId('outside');
      const focusSpy = vi.spyOn(outside, 'focus');
      document.elementFromPoint = () => outside;

      touchStart(input);
      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(false);
      expect(focusSpy).not.toHaveBeenCalled();
    });

    it('falls back to the touch target when point lookup misses', () => {
      render(() => <TapDrawer />);

      const input = screen.getByTestId('input');
      document.elementFromPoint = () => null;

      touchStart(input);
      const event = touchEnd(input);

      expect(event.defaultPrevented).toBe(true);
      expect(input).toHaveFocus();
    });

    it('preserves native taps on keyboard inputs while pinch-zoomed', () => {
      const visualViewport = mockVisualViewport(800);

      try {
        render(() => <TapDrawer />);
        visualViewport.setScale(2);

        const input = screen.getByTestId('input');
        const focusSpy = vi.spyOn(input, 'focus');
        document.elementFromPoint = () => input;

        touchStart(input);
        const event = touchEnd(input);

        expect(event.defaultPrevented).toBe(false);
        expect(focusSpy).not.toHaveBeenCalled();
      } finally {
        visualViewport.restore();
      }
    });
  });

  describe('alignment on Android', () => {
    // Visible band above a 500px keyboard: [300, 500].
    async function renderAlignmentDrawer(inputTop: number, textareaHeight?: number) {
      const inputHeight = textareaHeight ?? 40;
      render(() => (
        <Drawer.Root open modal={false}>
          <Drawer.VirtualKeyboardProvider>
            <Drawer.Portal>
              <Drawer.Viewport>
                <Drawer.Popup>
                  <Drawer.Content
                    data-testid="scroll"
                    style={{ height: '420px', 'overflow-y': 'auto' }}
                  >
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
      scroll.getBoundingClientRect = () => rect(300, 420);
      input.getBoundingClientRect = () => rect(inputTop - scroll.scrollTop, inputHeight);

      await settleMount();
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

        input.focus({ preventScroll: true });
        visualViewport.resize(500);
        flush();
        await flushAnimationFrames(10);

        expect(scrollToSpy.mock.calls.map(([options]) => (options as ScrollToOptions).top)).toEqual(
          expected,
        );
      } finally {
        visualViewport.restore();
      }
    });
  });
});
