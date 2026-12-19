// Port of packages/react/src/toast/viewport/ToastViewport.test.tsx
//
// Solid: rewritten against `test-utils`. `act(...)` becomes `flush()`, `createRenderer`'s `clock`
// and `user` become `clock` from `../utils/test-utils` and `userEvent.setup()`. The viewport's
// React `onFocus` is `onFocusIn` here. `ReactDOM.createPortal` becomes Solid's `<Portal>`.
// Mouse enter/leave are native `mouseenter`/`mouseleave`, which don't bubble, so they are fired on
// the viewport (upstream fires them on a toast root and relies on React's emulation through
// `mouseover`/`mouseout`).
// Browser-only (`skipIf(isJSDOM)`) cases run in Chromium with `vitest/browser`'s `userEvent` as
// upstream; jsdom-only (`skipIf(!isJSDOM)`) cases keep upstream's gate.
import { For, Show } from 'solid-js';
import { Portal } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  flush,
  isJSDOM,
  render,
  resetBrowserPointer,
  screen,
  waitFor,
  within,
} from 'test-utils';
import { Toast } from '..';
import { Button, List, clock, flushMicrotasks } from '../utils/test-utils';
import type { ToastViewport } from './ToastViewport';
import { describeConformance } from '../../../test/describeConformance';

type UserEvent = ReturnType<typeof userEvent.setup>;

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function IdList() {
  const { toasts } = Toast.useToastManager();
  return (
    <For each={toasts()} keyed={(toast) => toast.id}>
      {(toast) => (
        <Toast.Root toast={toast()} data-testid={toast().id}>
          <Toast.Title data-testid={`${toast().id}-title`} />
        </Toast.Root>
      )}
    </For>
  );
}

describe('<Toast.Viewport />', () => {
  describeConformance((props) => <Toast.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Toast.Provider>{node()}</Toast.Provider>);
    },
  }));

  it.skipIf(isJSDOM)('sets the measured frontmost toast height CSS variable', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    await user.click(screen.getByRole('button', { name: 'add' }));

    await waitFor(() =>
      expect(
        screen.getByTestId('viewport').style.getPropertyValue('--toast-frontmost-height'),
      ).not.toBe(''),
    );
  });

  it.skipIf(!isJSDOM)('rebinds owner-document listeners once across empty store cycles', async () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const iframeWindow = iframe.contentWindow;
    const iframeDocument = iframe.contentDocument;
    if (!iframeWindow || !iframeDocument) {
      throw new Error('Expected iframe window and document.');
    }
    const iframeGlobal = iframeWindow as Window & typeof globalThis;

    const portalContainer = iframeDocument.createElement('div');
    iframeDocument.body.appendChild(portalContainer);
    const addWindowListener = vi.spyOn(iframeWindow, 'addEventListener');
    const removeWindowListener = vi.spyOn(iframeWindow, 'removeEventListener');
    const addDocumentListener = vi.spyOn(iframeDocument, 'addEventListener');
    const removeDocumentListener = vi.spyOn(iframeDocument, 'removeEventListener');
    const liveWindowListeners = (type: string) =>
      addWindowListener.mock.calls.filter((call) => call[0] === type).length -
      removeWindowListener.mock.calls.filter((call) => call[0] === type).length;

    function Controls() {
      const { add, close, toasts } = Toast.useToastManager();
      return (
        <>
          <button type="button" onClick={() => add({ title: 'title' })}>
            add alternate toast
          </button>
          <button type="button" onClick={() => close(toasts()[0]?.id)}>
            close alternate toast
          </button>
        </>
      );
    }

    try {
      const user = userEvent.setup();
      render(() => (
        <Toast.Provider timeout={0}>
          <Portal mount={portalContainer}>
            <Toast.Viewport data-testid="alternate-viewport">
              <List />
            </Toast.Viewport>
          </Portal>
          <Controls />
        </Toast.Provider>
      ));

      const add = screen.getByRole('button', { name: 'add alternate toast' });
      const close = screen.getByRole('button', { name: 'close alternate toast' });

      await user.click(add);
      await waitFor(() =>
        expect(iframeDocument.querySelector('[data-testid="root"]')).not.toBe(null),
      );

      expect(addWindowListener.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
      expect(liveWindowListeners('blur')).toBe(1);
      expect(liveWindowListeners('focus')).toBe(1);
      expect(
        addDocumentListener.mock.calls.filter(([type]) => type === 'pointerdown'),
      ).toHaveLength(1);

      iframeWindow.dispatchEvent(new iframeGlobal.KeyboardEvent('keydown', { key: 'F6' }));
      flush();
      expect(iframeDocument.activeElement).toBe(
        iframeDocument.querySelector('[data-testid="alternate-viewport"]'),
      );

      await user.click(close);
      await waitFor(() => expect(iframeDocument.querySelector('[data-testid="root"]')).toBe(null));
      expect(removeWindowListener.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(
        1,
      );
      // Window focus tracking stays attached while the viewport is empty.
      expect(liveWindowListeners('blur')).toBe(1);
      expect(liveWindowListeners('focus')).toBe(1);
      expect(
        removeDocumentListener.mock.calls.filter(([type]) => type === 'pointerdown'),
      ).toHaveLength(1);

      await user.click(add);
      await waitFor(() =>
        expect(iframeDocument.querySelector('[data-testid="root"]')).not.toBe(null),
      );
      expect(addWindowListener.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(2);
      expect(liveWindowListeners('blur')).toBe(1);
      expect(liveWindowListeners('focus')).toBe(1);
      expect(
        addDocumentListener.mock.calls.filter(([type]) => type === 'pointerdown'),
      ).toHaveLength(2);
    } finally {
      addWindowListener.mockRestore();
      removeWindowListener.mockRestore();
      addDocumentListener.mockRestore();
      removeDocumentListener.mockRestore();
      iframe.remove();
    }
  });

  it('throws a descriptive error when rendered outside <Toast.Provider>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Toast.Viewport />)).toThrow(
        'useToastManager must be used within <Toast.Provider>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('gets focused when F6 is pressed', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });

    await user.click(button);
    await user.keyboard('{F6}');

    expect(screen.getByTestId('viewport')).toHaveFocus();
  });

  it('focuses first toast upon tab after viewport is focused', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });

    await user.click(button);
    await user.keyboard('{F6}');
    await user.keyboard('{Tab}');

    expect(screen.getByTestId('root')).toHaveFocus();
  });

  it('returns focus to previous element when pressing shift+Tab on first toast', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });

    await user.click(button);
    await user.keyboard('{F6}');
    await user.tab();
    await user.tab({ shift: true });

    expect(button).toHaveFocus();
  });

  it('returns focus to previous element when pressing shift+Tab on last toast', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });

    await user.click(button);
    await user.click(button);

    await user.keyboard('{F6}');
    await user.tab(); // first toast
    await user.tab(); // first toast close button
    await user.tab(); // first toast action button
    await user.tab(); // last toast
    await user.tab(); // last toast close button
    await user.tab(); // last toast action button
    await user.tab();

    expect(button).toHaveFocus();
  });

  it('returns focus to previous element when F6 is pressed from inside the viewport', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });

    await user.click(button);
    await user.keyboard('{F6}');
    await user.tab();
    expect(screen.getByTestId('root')).toHaveFocus();

    await user.keyboard('{F6}');

    expect(button).toHaveFocus();
  });

  describe.skipIf(isJSDOM)('closing with the pointer', () => {
    // Real browser input is needed: `:focus-visible` only stays off for genuine pointer presses.
    async function press(element: HTMLElement) {
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      await browserUserEvent.click(element);
      flush();
    }

    function Fixture() {
      return (
        <Toast.Provider>
          <Toast.Viewport>
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      );
    }

    it('returns focus to the previously focused element', async ({ onTestFinished }) => {
      onTestFinished(resetBrowserPointer);
      render(() => <Fixture />);

      const addButton = screen.getByRole('button', { name: 'add' });
      await press(addButton);
      expect(addButton).toHaveFocus();

      await press(screen.getByLabelText('close-press'));

      expect(screen.queryByTestId('root')).toBe(null);
      expect(addButton).toHaveFocus();
    });

    it('returns focus to the previously focused element after every close', async ({
      onTestFinished,
    }) => {
      onTestFinished(resetBrowserPointer);
      render(() => <Fixture />);

      const addButton = screen.getByRole('button', { name: 'add' });
      await press(addButton);
      await press(addButton);
      await press(addButton);
      expect(screen.getAllByTestId('root')).toHaveLength(3);

      for (let remaining = 3; remaining > 0; remaining -= 1) {
        // eslint-disable-next-line no-await-in-loop
        await press(screen.getAllByLabelText('close-press')[0]);
        expect(addButton).toHaveFocus();
      }
    });

    it('returns focus to the element focused before the toast was first pressed', async ({
      onTestFinished,
    }) => {
      onTestFinished(resetBrowserPointer);
      render(() => <Fixture />);

      const addButton = screen.getByRole('button', { name: 'add' });
      await press(addButton);

      // Pressing the toast text moves focus into the toast; the close button is pressed next.
      await press(screen.getByTestId('title'));
      expect(screen.getByTestId('root')).toHaveFocus();
      // Remembering the origin must not render the F6 focus guards.
      expect(document.querySelectorAll('[data-base-ui-focus-guard]')).toHaveLength(0);

      await press(screen.getByLabelText('close-press'));

      expect(addButton).toHaveFocus();
    });

    it('keeps focus in a pressed toast while another toast closes', async ({ onTestFinished }) => {
      onTestFinished(resetBrowserPointer);
      const manager = Toast.createToastManager();
      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <Toast.Viewport>
            <IdList />
          </Toast.Viewport>
          <button type="button">origin</button>
        </Toast.Provider>
      ));

      manager.add({ id: 'a', title: 'a' });
      manager.add({ id: 'b', title: 'b' });
      flush();

      const origin = screen.getByRole('button', { name: 'origin' });
      await press(origin);
      await press(screen.getByTestId('a-title'));
      expect(screen.getByTestId('a')).toHaveFocus();

      manager.close('b');
      flush();
      expect(screen.getByTestId('a')).toHaveFocus();

      manager.close('a');
      flush();
      expect(origin).toHaveFocus();
    });

    it('returns focus to the previously focused element when all toasts close', async ({
      onTestFinished,
    }) => {
      onTestFinished(resetBrowserPointer);
      const manager = Toast.createToastManager();
      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <Toast.Viewport>
            <IdList />
          </Toast.Viewport>
          <button type="button">origin</button>
        </Toast.Provider>
      ));

      manager.add({ id: 'a', title: 'a' });
      manager.add({ id: 'b', title: 'b' });
      flush();

      const origin = screen.getByRole('button', { name: 'origin' });
      await press(origin);
      await press(screen.getByTestId('a-title'));
      expect(screen.getByTestId('a')).toHaveFocus();

      manager.close();
      flush();
      expect(origin).toHaveFocus();
    });

    it('returns focus to the F6 origin when a toast reached with F6 is closed with the pointer', async ({
      onTestFinished,
    }) => {
      onTestFinished(resetBrowserPointer);
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      render(() => <Fixture />);

      const addButton = screen.getByRole('button', { name: 'add' });
      await press(addButton);

      await browserUserEvent.keyboard('{F6}{Tab}');
      flush();
      expect(screen.getByTestId('root')).toHaveFocus();

      await press(screen.getByLabelText('close-press'));

      expect(addButton).toHaveFocus();
    });
  });
  it('keeps focus where the viewport moves it on F6 and returns it to the F6 origin', async () => {
    const manager = Toast.createToastManager();
    const otherManager = Toast.createToastManager();
    const user = userEvent.setup();
    render(() => (
      <>
        <button type="button">origin</button>
        <button type="button">other</button>
        <Toast.Provider toastManager={manager}>
          <Toast.Viewport
            onFocusIn={(event) => {
              if (event.target === event.currentTarget) {
                event.currentTarget.querySelector<HTMLElement>('[data-testid="root"]')?.focus();
              }
            }}
          >
            <List />
          </Toast.Viewport>
        </Toast.Provider>
        <Toast.Provider toastManager={otherManager}>
          <Toast.Viewport>
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      </>
    ));

    manager.add({ title: 'title' });
    flush();
    // The other viewport's F6 listener is registered second, so it only acts if the first
    // listener leaves the press unhandled.
    otherManager.add({ title: 'other' });
    flush();

    const origin = screen.getByRole('button', { name: 'origin' });
    origin.focus();
    flush();

    await user.keyboard('{F6}');
    expect(screen.getAllByTestId('root')[0]).toHaveFocus();

    await user.tab({ shift: true });

    expect(origin).toHaveFocus();
  });

  it('returns focus to the F6 origin when focusing the viewport closes the last toast', async () => {
    const manager = Toast.createToastManager();
    const otherManager = Toast.createToastManager();
    const user = userEvent.setup();
    render(() => (
      <>
        <button type="button">origin</button>
        <Toast.Provider toastManager={manager}>
          <Toast.Viewport data-testid="viewport" onFocusIn={() => manager.close()}>
            <List />
          </Toast.Viewport>
        </Toast.Provider>
        <Toast.Provider toastManager={otherManager}>
          <Toast.Viewport>
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      </>
    ));

    manager.add({ title: 'title' });
    flush();
    // The other viewport's F6 listener is registered second, so it only acts if the first
    // listener leaves the press unhandled.
    otherManager.add({ title: 'other' });
    flush();

    const origin = screen.getByRole('button', { name: 'origin' });
    origin.focus();
    flush();

    await user.keyboard('{F6}');

    expect(origin).toHaveFocus();
  });

  it('does not restore focus on an F6 press prevented by the consumer', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport" onKeyDown={(event) => event.preventDefault()}>
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));
    await user.click(screen.getByRole('button', { name: 'add' }));
    await user.keyboard('{F6}');
    const viewport = screen.getByTestId('viewport');
    expect(viewport).toHaveFocus();

    await user.keyboard('{F6}');

    expect(viewport).toHaveFocus();
  });

  it('leaves F6 to the browser when the viewport was entered without F6', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    await user.click(screen.getByRole('button', { name: 'add' }));

    const root = screen.getByTestId('root');
    root.focus();
    flush();

    expect(fireEvent.keyDown(root, { key: 'F6' })).toBe(true);
    expect(root).toHaveFocus();
  });

  it('leaves F6 to the browser when the viewport was entered without F6 after an earlier F6 visit', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });
    await user.click(button);

    await user.keyboard('{F6}');
    expect(screen.getByTestId('viewport')).toHaveFocus();
    await user.tab({ shift: true });
    expect(button).toHaveFocus();

    const root = screen.getByTestId('root');
    root.focus();
    flush();

    expect(fireEvent.keyDown(root, { key: 'F6' })).toBe(true);
    expect(root).toHaveFocus();
  });

  it('leaves F6 to the browser when the element focused before F6 was removed', async ({
    onTestFinished,
  }) => {
    const manager = Toast.createToastManager();
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider toastManager={manager}>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
      </Toast.Provider>
    ));

    manager.add({ title: 'title' });
    flush();

    const origin = document.createElement('button');
    document.body.appendChild(origin);
    onTestFinished(() => origin.remove());
    origin.focus();
    flush();

    await user.keyboard('{F6}');
    expect(screen.getByTestId('viewport')).toHaveFocus();
    origin.remove();

    expect(fireEvent.keyDown(screen.getByTestId('viewport'), { key: 'F6' })).toBe(true);
    expect(screen.getByTestId('viewport')).toHaveFocus();
  });

  it('ignores F6 while the viewport is empty', () => {
    render(() => (
      <>
        <button type="button">page</button>
        <Toast.Provider>
          <Toast.Viewport>
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      </>
    ));

    const button = screen.getByRole('button', { name: 'page' });
    button.focus();
    flush();

    expect(fireEvent.keyDown(button, { key: 'F6' })).toBe(true);
    expect(button).toHaveFocus();
  });

  it.each([
    { name: 'with an F6 origin', enterWithF6: true },
    { name: 'without an F6 origin', enterWithF6: false },
  ])('handles F6 in the focused viewport $name before other providers', async ({ enterWithF6 }) => {
    const firstManager = Toast.createToastManager();
    const secondManager = Toast.createToastManager();
    const user = userEvent.setup();
    render(() => (
      <>
        <button type="button">origin</button>
        <Toast.Provider toastManager={firstManager}>
          <Toast.Viewport data-testid="first-viewport">
            <List />
          </Toast.Viewport>
        </Toast.Provider>
        <Toast.Provider toastManager={secondManager}>
          <Toast.Viewport data-testid="second-viewport">
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      </>
    ));
    const origin = screen.getByRole('button', { name: 'origin' });
    firstManager.add({ title: 'first' });
    flush();
    secondManager.add({ title: 'second' });
    origin.focus();
    flush();
    // The first viewport's global listener was registered first, so F6 enters it.
    const firstViewport = screen.getByTestId('first-viewport');
    if (enterWithF6) {
      await user.keyboard('{F6}');
    } else {
      firstViewport.focus();
      flush();
    }
    expect(firstViewport).toHaveFocus();

    expect(fireEvent.keyDown(firstViewport, { key: 'F6' })).toBe(!enterWithF6);
    expect(enterWithF6 ? origin : firstViewport).toHaveFocus();
  });

  it('returns focus to the body on F6 when nothing had focus before entering', async () => {
    const manager = Toast.createToastManager();
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider toastManager={manager}>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
      </Toast.Provider>
    ));

    manager.add({ title: 'title' });
    flush();
    expect(document.activeElement).toBe(document.body);

    await user.keyboard('{F6}');
    await user.tab();
    expect(screen.getByTestId('root')).toHaveFocus();

    await user.keyboard('{F6}');

    expect(document.activeElement).toBe(document.body);
  });

  it('leaves shift+Tab to the browser on a viewport focused without F6 after an earlier F6 visit', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });
    await user.click(button);

    await user.keyboard('{F6}');
    await user.tab({ shift: true });
    expect(button).toHaveFocus();

    const viewport = screen.getByTestId('viewport');
    viewport.focus();
    flush();

    expect(fireEvent.keyDown(viewport, { key: 'Tab', shiftKey: true })).toBe(true);
  });

  it.each([
    { name: 'F6', exit: (user: UserEvent) => user.keyboard('{F6}') },
    { name: 'shift+Tab', exit: (user: UserEvent) => user.tab({ shift: true }) },
  ])('returns focus to the page on $name after F6 with two providers', async ({ exit }) => {
    const firstManager = Toast.createToastManager();
    const secondManager = Toast.createToastManager();
    const user = userEvent.setup();
    render(() => (
      <>
        <Toast.Provider toastManager={firstManager}>
          <Toast.Viewport data-testid="first-viewport">
            <List />
          </Toast.Viewport>
        </Toast.Provider>
        <Toast.Provider toastManager={secondManager}>
          <Toast.Viewport data-testid="second-viewport">
            <List />
          </Toast.Viewport>
        </Toast.Provider>
        <button type="button">page</button>
      </>
    ));

    firstManager.add({ title: 'first' });
    secondManager.add({ title: 'second' });
    flush();

    const button = screen.getByRole('button', { name: 'page' });
    button.focus();
    flush();

    await user.keyboard('{F6}');
    expect([screen.getByTestId('first-viewport'), screen.getByTestId('second-viewport')]).toContain(
      document.activeElement,
    );

    await exit(user);

    expect(button).toHaveFocus();
  });

  it('removes expanded on mouseleave when focus-visible not inside', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });

    await user.click(button);
    await screen.findByTestId('root');
    const viewport = screen.getByTestId('viewport');

    fireEvent.mouseEnter(viewport);
    expect(viewport).toHaveAttribute('data-expanded');

    fireEvent.mouseLeave(viewport);
    expect(viewport).not.toHaveAttribute('data-expanded');
  });

  it('collapses when the pointer moves away after the hovered toast was closed', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });
    await user.click(button);
    await user.click(button);
    const [hoveredRoot] = await screen.findAllByTestId('root');
    const viewport = screen.getByTestId('viewport');

    fireEvent.mouseEnter(viewport);
    expect(viewport).toHaveAttribute('data-expanded');

    fireEvent.click(within(hoveredRoot).getByRole('button', { name: 'close-press' }));
    await waitFor(() => expect(screen.getAllByTestId('root')).toHaveLength(1));

    // The closed toast was under the pointer, so no `mouseout` reaches the viewport. The next
    // pointer movement only produces a `mouseover` on whatever is now under the pointer.
    fireEvent.mouseOver(document.body);
    expect(viewport).not.toHaveAttribute('data-expanded');
  });

  it('keeps expanded on mouseleave when focus-visible is inside', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });
    await user.click(button);
    await screen.findByTestId('root');
    const viewport = screen.getByTestId('viewport');

    await user.keyboard('{F6}');
    await user.tab();

    fireEvent.mouseEnter(viewport);
    expect(viewport).toHaveAttribute('data-expanded');
    fireEvent.mouseLeave(viewport);
    expect(viewport).toHaveAttribute('data-expanded');
  });

  it('keeps expanded during an active touch swipe even if mouseleave fires', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });
    await user.click(button);

    const root = await screen.findByTestId('root');
    const viewport = screen.getByTestId('viewport');

    Object.defineProperty(root, 'setPointerCapture', {
      value: () => {},
      configurable: true,
    });
    Object.defineProperty(root, 'releasePointerCapture', {
      value: () => {},
      configurable: true,
    });

    fireEvent.pointerDown(root, {
      clientX: 100,
      clientY: 100,
      button: 0,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });
    fireEvent.pointerMove(root, {
      clientX: 100,
      clientY: 120,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });

    expect(viewport).toHaveAttribute('data-expanded');

    fireEvent.mouseLeave(viewport);

    expect(viewport).toHaveAttribute('data-expanded');

    fireEvent.pointerUp(root, {
      clientX: 100,
      clientY: 120,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });

    expect(viewport).not.toHaveAttribute('data-expanded');
  });

  it('keeps expanded when a touch swipe is canceled without leaving the viewport', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });
    await user.click(button);

    const root = await screen.findByTestId('root');
    const viewport = screen.getByTestId('viewport');

    Object.defineProperty(root, 'setPointerCapture', {
      value: () => {},
      configurable: true,
    });

    fireEvent.pointerDown(root, {
      clientX: 100,
      clientY: 100,
      button: 0,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });
    fireEvent.pointerMove(root, {
      clientX: 100,
      clientY: 120,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });

    expect(root).toHaveAttribute('data-swiping');
    expect(viewport).toHaveAttribute('data-expanded');

    fireEvent.pointerCancel(root, {
      clientX: 100,
      clientY: 120,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });

    expect(root).not.toHaveAttribute('data-swiping');
    expect(viewport).toHaveAttribute('data-expanded');
  });

  it('collapses after a touch swipe is canceled if mouseleave already fired', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });
    await user.click(button);

    const root = await screen.findByTestId('root');
    const viewport = screen.getByTestId('viewport');

    Object.defineProperty(root, 'setPointerCapture', {
      value: () => {},
      configurable: true,
    });

    fireEvent.pointerDown(root, {
      clientX: 100,
      clientY: 100,
      button: 0,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });
    fireEvent.pointerMove(root, {
      clientX: 100,
      clientY: 120,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });

    fireEvent.mouseLeave(viewport);
    fireEvent.pointerCancel(root, {
      clientX: 100,
      clientY: 120,
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
    });

    expect(root).not.toHaveAttribute('data-swiping');
    expect(viewport).not.toHaveAttribute('data-expanded');
  });

  describe('timers', () => {
    clock.withFakeTimers();

    function dispatchWindowEvent(type: 'blur' | 'focus') {
      const event = new FocusEvent(type);
      // jsdom reports an empty `composedPath()` for events dispatched on the window.
      Object.defineProperty(event, 'composedPath', { value: () => [window] });
      window.dispatchEvent(event);
      flush();
    }

    it('pauses timers when hovering', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      fireEvent.click(button);
      fireEvent.mouseEnter(screen.getByTestId('viewport'));

      clock.tick(5001);

      expect(screen.queryByTestId('root')).not.toBe(null);
    });

    it('resumes timers when not hovering', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      fireEvent.click(button);
      fireEvent.mouseEnter(screen.getByTestId('viewport'));

      clock.tick(5000);

      fireEvent.mouseLeave(screen.getByTestId('viewport'));

      clock.tick(4999);

      expect(screen.queryByTestId('root')).not.toBe(null);

      clock.tick(2);

      expect(screen.queryByTestId('root')).toBe(null);
    });

    it('pauses timers when the viewport is focused', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      fireEvent.click(button);
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'F6' });

      clock.tick(5001);

      expect(screen.queryByTestId('root')).not.toBe(null);
    });

    it('runs timers when onFocus redirects focus outside the viewport', () => {
      const manager = Toast.createToastManager();
      let origin: HTMLButtonElement | undefined;
      render(() => (
        <Toast.Provider toastManager={manager}>
          <button
            ref={(element) => {
              origin = element;
            }}
            type="button"
          >
            origin
          </button>
          <Toast.Viewport data-testid="viewport" onFocusIn={() => origin?.focus()}>
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      manager.add({ title: 'title' });
      origin?.focus();
      flush();
      expect(origin).toHaveFocus();
      expect(screen.getByTestId('root')).toBeInTheDocument();

      fireEvent.keyDown(screen.getByRole('button', { name: 'origin' }), { key: 'F6' });

      expect(origin).toHaveFocus();
      expect(screen.getByTestId('viewport')).not.toHaveAttribute('data-expanded');
      clock.tick(5001);
      expect(screen.queryByTestId('root')).not.toBeInTheDocument();
    });

    it('runs new toast timers after onFocus closes the last toast', () => {
      const manager = Toast.createToastManager();
      render(() => (
        <Toast.Provider toastManager={manager}>
          <button type="button">origin</button>
          <Toast.Viewport data-testid="viewport" onFocusIn={() => manager.close()}>
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      const origin = screen.getByRole('button', { name: 'origin' });
      manager.add({ title: 'first' });
      origin.focus();
      flush();
      expect(origin).toHaveFocus();
      expect(screen.getByTestId('root')).toBeInTheDocument();

      fireEvent.keyDown(screen.getByRole('button', { name: 'origin' }), { key: 'F6' });
      clock.tick(100);
      expect(origin).toHaveFocus();
      expect(screen.queryByTestId('root')).not.toBeInTheDocument();

      manager.add({ title: 'second' });
      flush();
      const viewport = screen.getByTestId('viewport');
      expect(viewport).not.toHaveAttribute('data-expanded');
      fireEvent.mouseEnter(viewport);
      expect(viewport).toHaveAttribute('data-expanded');
      clock.tick(5001);
      expect(screen.getByTestId('root')).toBeInTheDocument();

      fireEvent.mouseLeave(viewport);
      clock.tick(5001);
      expect(screen.queryByTestId('root')).not.toBeInTheDocument();
    });

    it.each(['hovering', 'focused'] as const)(
      'keeps timers paused while still %s after the other interaction ends',
      (remainingInteraction) => {
        render(() => (
          <Toast.Provider>
            <Toast.Viewport data-testid="viewport">
              <List />
            </Toast.Viewport>
            <Button />
          </Toast.Provider>
        ));

        const addButton = screen.getByRole('button', { name: 'add' });
        addButton.focus();
        flush();
        fireEvent.click(addButton);
        clock.tick(1000);

        fireEvent.keyDown(addButton, { key: 'F6' });

        const action = screen.getByRole('button', { name: 'action' });
        const viewport = screen.getByTestId('viewport');
        action.focus();
        flush();
        expect(action).toHaveFocus();
        fireEvent.mouseEnter(viewport);

        if (remainingInteraction === 'hovering') {
          addButton.focus();
          flush();
        } else {
          fireEvent.mouseLeave(viewport);
        }
        expect(remainingInteraction === 'hovering' ? addButton : action).toHaveFocus();

        clock.tick(5001);
        expect(screen.getByTestId('root')).toBeInTheDocument();

        if (remainingInteraction === 'hovering') {
          fireEvent.mouseLeave(viewport);
        } else {
          addButton.focus();
          flush();
        }
        expect(addButton).toHaveFocus();

        clock.tick(3999);
        expect(screen.getByTestId('root')).toBeInTheDocument();

        clock.tick(2);
        expect(screen.queryByTestId('root')).not.toBeInTheDocument();
      },
    );

    it('restores focus and resumes timers on shift+Tab out of the focused viewport', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      button.focus();
      flush();
      fireEvent.click(button);
      fireEvent.keyDown(button, { key: 'F6' });

      const viewport = screen.getByTestId('viewport');
      expect(viewport).toHaveFocus();

      clock.tick(5001);
      expect(screen.queryByTestId('root')).not.toBe(null);

      fireEvent.keyDown(viewport, { key: 'Tab', shiftKey: true });

      expect(button).toHaveFocus();

      clock.tick(5001);
      expect(screen.queryByTestId('root')).toBe(null);
    });

    it('keeps the viewport focused when Tab is pressed without shift', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      button.focus();
      flush();
      fireEvent.click(button);
      fireEvent.keyDown(button, { key: 'F6' });

      const viewport = screen.getByTestId('viewport');
      fireEvent.keyDown(viewport, { key: 'Tab' });

      // Forward Tab moves into the toasts, so the viewport must not hand focus back.
      expect(button).not.toHaveFocus();

      clock.tick(5001);
      expect(screen.queryByTestId('root')).not.toBe(null);
    });

    it('collapses and resumes timers on a touch outside the viewport', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      fireEvent.click(button);
      const viewport = screen.getByTestId('viewport');
      fireEvent.mouseEnter(viewport);

      expect(viewport).toHaveAttribute('data-expanded');

      clock.tick(5001);
      expect(screen.queryByTestId('root')).not.toBe(null);

      fireEvent.pointerDown(document.body, { pointerType: 'touch' });

      expect(viewport).not.toHaveAttribute('data-expanded');

      clock.tick(5001);
      expect(screen.queryByTestId('root')).toBe(null);
    });

    it('stays expanded on a touch inside the viewport', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      fireEvent.click(button);
      const viewport = screen.getByTestId('viewport');
      fireEvent.mouseEnter(viewport);

      fireEvent.pointerDown(viewport, { pointerType: 'touch' });

      expect(viewport).toHaveAttribute('data-expanded');

      clock.tick(5001);
      expect(screen.queryByTestId('root')).not.toBe(null);
    });

    it('ignores a mouse pointerdown outside the viewport', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      fireEvent.click(button);
      fireEvent.mouseEnter(screen.getByTestId('viewport'));

      // Only touch activity ends the paused interaction; a mouse press outside
      // is followed by a `mouseleave`, which handles the collapse instead.
      fireEvent.pointerDown(document.body, { pointerType: 'mouse' });

      expect(screen.getByTestId('viewport')).toHaveAttribute('data-expanded');

      clock.tick(5001);
      expect(screen.queryByTestId('root')).not.toBe(null);
    });

    it('keeps a toast added while the window is blurred paused until the window regains focus', () => {
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager}>
          <Toast.Portal>
            <Toast.Viewport>
              <List />
            </Toast.Viewport>
          </Toast.Portal>
        </Toast.Provider>
      ));

      dispatchWindowEvent('blur');
      manager.add({ title: 'title' });
      flush();

      clock.tick(5001);
      expect(screen.getByTestId('root')).toBeInTheDocument();

      dispatchWindowEvent('focus');
      clock.tick(5001);

      expect(screen.queryByTestId('root')).toBe(null);
    });

    it('keeps timers paused when the window blurs again before its focus settles', () => {
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager}>
          <Toast.Portal>
            <Toast.Viewport>
              <List />
            </Toast.Viewport>
          </Toast.Portal>
        </Toast.Provider>
      ));

      manager.add({ title: 'title' });
      flush();
      dispatchWindowEvent('blur');
      dispatchWindowEvent('focus');
      dispatchWindowEvent('blur');

      clock.tick(5001);
      expect(screen.getByTestId('root')).toBeInTheDocument();

      dispatchWindowEvent('focus');
      clock.tick(5001);

      expect(screen.queryByTestId('root')).toBe(null);
    });

    it('runs the timer of a toast added after the window regained focus while empty', () => {
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager}>
          <Toast.Portal>
            <Toast.Viewport>
              <List />
            </Toast.Viewport>
          </Toast.Portal>
        </Toast.Provider>
      ));

      manager.add({ id: 'manual', title: 'manual', timeout: 0 });
      flush();
      dispatchWindowEvent('blur');
      manager.close('manual');
      flush();
      clock.tick(100);
      expect(screen.queryByTestId('root')).toBe(null);

      dispatchWindowEvent('focus');
      clock.tick(1);
      manager.add({ title: 'title' });
      flush();
      clock.tick(5001);

      expect(screen.queryByTestId('root')).toBe(null);
    });

    it('runs the timer of a toast added by a window focus listener after the window blurred while empty', ({
      onTestFinished,
    }) => {
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager}>
          <Toast.Viewport>
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      dispatchWindowEvent('blur');
      // Registered after the viewport's listener, so it runs before the deferred focus update.
      const addToast = () => manager.add({ title: 'title' });
      window.addEventListener('focus', addToast);
      onTestFinished(() => window.removeEventListener('focus', addToast));

      dispatchWindowEvent('focus');
      expect(screen.getByTestId('root')).toBeInTheDocument();

      clock.tick(5001);

      expect(screen.queryByTestId('root')).toBe(null);
    });

    it.skipIf(!isJSDOM)('resumes timers when the viewport is blurred', () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      fireEvent.click(button);
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'F6' });

      clock.tick(5001);

      button.focus();
      flush();

      clock.tick(5001);

      expect(screen.queryByTestId('root')).toBe(null);
    });

    it('keeps timers paused on F6 after the outer focus guard returned focus to the page', () => {
      const manager = Toast.createToastManager();
      render(() => (
        <Toast.Provider toastManager={manager}>
          <button type="button">origin</button>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      ));
      manager.add({ title: 'title' });
      flush();
      const origin = screen.getByRole('button', { name: 'origin' });
      const viewport = screen.getByTestId('viewport');

      origin.focus();
      flush();
      fireEvent.keyDown(origin, { key: 'F6' });
      expect(viewport).toHaveFocus();

      // Leaving without the keyboard keeps the guards rendered, so tabbing forward from
      // the page reaches the outer guard, which returns focus to the F6 origin.
      origin.focus();
      flush();
      const outerGuard = viewport.previousElementSibling as HTMLElement;
      outerGuard.focus();
      flush();
      expect(origin).toHaveFocus();

      fireEvent.keyDown(origin, { key: 'F6' });
      expect(viewport).toHaveFocus();
      expect(viewport).toHaveAttribute('data-expanded');

      clock.tick(5001);

      expect(screen.queryByTestId('root')).not.toBe(null);
    });

    it('resumes timers after tabbing past the last toast when the F6 origin was disabled', () => {
      const manager = Toast.createToastManager();
      render(() => (
        <Toast.Provider toastManager={manager}>
          <button type="button">origin</button>
          <button type="button">other</button>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      ));
      manager.add({ title: 'title' });
      flush();
      const origin = screen.getByRole<HTMLButtonElement>('button', { name: 'origin' });
      const viewport = screen.getByTestId('viewport');

      origin.focus();
      flush();
      fireEvent.keyDown(origin, { key: 'F6' });
      expect(viewport).toHaveAttribute('data-expanded');

      screen.getByTestId('root').focus();
      flush();
      origin.disabled = true;
      // Tabbing past the last toast lands on the trailing guard, which can't restore focus.
      const trailingGuard = viewport.lastElementChild as HTMLElement;
      trailingGuard.focus();
      flush();

      screen.getByRole('button', { name: 'other' }).focus();
      flush();
      expect(viewport).not.toHaveAttribute('data-expanded');

      clock.tick(5001);

      expect(screen.queryByTestId('root')).toBe(null);
    });

    function captureWindowListeners() {
      const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
      return {
        restore: () => addEventListenerSpy.mockRestore(),
        find(type: 'blur' | 'focus') {
          // The viewport's effect re-registers its listeners when the viewport fills, so the
          // last capture-phase registration is the live one.
          const call = [...addEventListenerSpy.mock.calls]
            .reverse()
            .find((c) => c[0] === type && c[2] === true);
          return call?.[1] as EventListener | undefined;
        },
      };
    }

    function windowFocusEvent(type: 'blur' | 'focus') {
      const event = new FocusEvent(type);
      Object.defineProperty(event, 'composedPath', { value: () => [window] });
      return event;
    }

    it.skipIf(!isJSDOM)('resumes timers when the window regains focus', () => {
      const listeners = captureWindowListeners();

      render(() => (
        <Toast.Provider>
          <Toast.Viewport>
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });

      fireEvent.click(button);

      expect(screen.queryByTestId('root')).not.toBe(null);
      const blurListener = listeners.find('blur');
      const focusListener = listeners.find('focus');

      listeners.restore();

      expect(blurListener).toBeDefined();
      expect(focusListener).toBeDefined();

      if (!blurListener || !focusListener) {
        throw new Error('Expected window focus and blur listeners to be registered.');
      }

      clock.tick(1000);

      blurListener(windowFocusEvent('blur'));
      flush();

      clock.tick(5000);

      expect(screen.queryByTestId('root')).not.toBe(null);

      focusListener(windowFocusEvent('focus'));
      flush();

      clock.tick(3999);

      expect(screen.queryByTestId('root')).not.toBe(null);

      clock.tick(2);

      expect(screen.queryByTestId('root')).toBe(null);
    });

    it.skipIf(!isJSDOM)('keeps timers paused on mouseleave while the window is blurred', () => {
      const listeners = captureWindowListeners();

      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });
      fireEvent.click(button);

      const viewport = screen.getByTestId('viewport');

      const blurListener = listeners.find('blur');
      listeners.restore();

      if (!blurListener) {
        throw new Error('Expected window blur listener to be registered.');
      }

      // Hovering pauses the timer.
      fireEvent.mouseEnter(viewport);
      clock.tick(1000);

      // The window loses focus while still hovering.
      blurListener(windowFocusEvent('blur'));
      flush();

      // Leaving with the pointer must not resume the timer while the window is
      // blurred, otherwise the toast could expire off-screen.
      fireEvent.mouseLeave(viewport);
      clock.tick(10000);

      expect(screen.queryByTestId('root')).not.toBe(null);
    });

    it.skipIf(!isJSDOM)('keeps timers paused on viewport blur while the window is blurred', () => {
      const listeners = captureWindowListeners();

      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));

      const button = screen.getByRole('button', { name: 'add' });
      fireEvent.click(button);

      const blurListener = listeners.find('blur');
      listeners.restore();

      if (!blurListener) {
        throw new Error('Expected window blur listener to be registered.');
      }

      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'F6' });
      expect(screen.getByTestId('viewport')).toHaveFocus();

      clock.tick(1000);

      blurListener(windowFocusEvent('blur'));
      flush();

      button.focus();
      flush();

      clock.tick(10000);

      expect(screen.queryByTestId('root')).not.toBe(null);
    });

    it.skipIf(!isJSDOM)(
      'collapses a deferred mouseleave after a closing toast is removed while blurred',
      async () => {
        const listeners = captureWindowListeners();
        const animationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        try {
          function CloseNewestButton() {
            const { close, toasts } = Toast.useToastManager();

            return (
              <button
                onClick={() => {
                  close(toasts()[0]?.id);
                }}
              >
                close newest
              </button>
            );
          }

          render(() => (
            <Toast.Provider>
              <Toast.Viewport data-testid="viewport">
                <List />
              </Toast.Viewport>
              <Button />
              <CloseNewestButton />
            </Toast.Provider>
          ));

          const button = screen.getByRole('button', { name: 'add' });
          fireEvent.click(button);
          fireEvent.click(button);

          const viewport = screen.getByTestId('viewport');
          const newestRoot = screen.getAllByTestId('root')[0];
          let finishAnimation!: () => void;
          const animationFinished = new Promise<void>((resolve) => {
            finishAnimation = resolve;
          });

          Object.defineProperty(newestRoot, 'getAnimations', {
            value: () => [{ finished: animationFinished }],
            configurable: true,
          });

          fireEvent.mouseEnter(viewport);
          expect(viewport).toHaveAttribute('data-expanded');

          fireEvent.click(screen.getByRole('button', { name: 'close newest' }));
          expect(newestRoot).toHaveAttribute('data-ending-style');

          const blurListener = listeners.find('blur');

          if (!blurListener) {
            throw new Error('Expected window blur listener to be registered.');
          }

          fireEvent.mouseLeave(viewport);

          blurListener(windowFocusEvent('blur'));
          flush();

          clock.tick(20);
          finishAnimation();
          await Promise.resolve();
          await clock.tickAsync(0);

          expect(screen.queryAllByTestId('root')).toHaveLength(1);
          expect(viewport).not.toHaveAttribute('data-expanded');
        } finally {
          listeners.restore();
          globalThis.BASE_UI_ANIMATIONS_DISABLED = animationsDisabled;
        }
      },
    );
  });

  describe('focus management', () => {
    clock.withFakeTimers();

    it.skipIf(!isJSDOM)('skips toasts animating out when tabbing into the viewport', async () => {
      render(() => (
        <Toast.Provider>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));
      // Upstream awaits `render`.
      await flushMicrotasks();

      const button = screen.getByRole('button', { name: 'add' });
      fireEvent.click(button); // oldest toast
      fireEvent.click(button); // newest toast (toasts[0])

      const roots = screen.getAllByTestId('root');
      const newest = roots[0];
      const survivor = roots[1];

      // Close the newest toast. It enters the `ending` state and stays mounted
      // because the exit animation hasn't completed (no clock tick). The close
      // button is `aria-hidden` until expanded, so query it by attribute.
      const newestCloseButton = document.querySelectorAll(
        '[aria-label="close-press"]',
      )[0] as HTMLElement;
      fireEvent.click(newestCloseButton);

      // F6 focuses the viewport and renders the focus guards.
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'F6' });

      const viewport = screen.getByTestId('viewport');
      const guard = document.querySelector('[data-base-ui-focus-guard]') as HTMLElement;
      fireEvent.focus(guard, { relatedTarget: viewport });
      // Solid: React Testing Library's `fireEvent.focus` also dispatches `focusin`, which the
      // guard's `onFocus` listens to.
      fireEvent.focusIn(guard, { relatedTarget: viewport });

      expect(survivor).toHaveFocus();
      expect(newest).not.toHaveFocus();
    });

    it.skipIf(!isJSDOM)('returns focus when no toast can receive focus', async () => {
      render(() => (
        <Toast.Provider limit={0}>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));
      // Upstream awaits `render`.
      await flushMicrotasks();

      const button = screen.getByRole('button', { name: 'add' });
      button.focus();
      flush();
      fireEvent.click(button);

      fireEvent.keyDown(button, { key: 'F6' });

      const viewport = screen.getByTestId('viewport');
      expect(viewport).toHaveFocus();

      const guard = document.querySelector('[data-base-ui-focus-guard]') as HTMLElement;
      fireEvent.focus(guard, { relatedTarget: viewport });
      // Solid: React Testing Library's `fireEvent.focus` also dispatches `focusin`, which the
      // guard's `onFocus` listens to.
      fireEvent.focusIn(guard, { relatedTarget: viewport });

      expect(button).toHaveFocus();
    });

    it.skipIf(!isJSDOM)('returns focus to the trigger when every toast is closed', async () => {
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));
      // Upstream awaits `render`.
      await flushMicrotasks();

      const button = screen.getByRole('button', { name: 'add' });
      button.focus();
      flush();
      fireEvent.click(button);

      fireEvent.keyDown(button, { key: 'F6' });
      const viewport = screen.getByTestId('viewport');
      const guard = document.querySelector('[data-base-ui-focus-guard]') as HTMLElement;
      fireEvent.focus(guard, { relatedTarget: viewport });
      // Solid: React Testing Library's `fireEvent.focus` also dispatches `focusin`, which the
      // guard's `onFocus` listens to.
      fireEvent.focusIn(guard, { relatedTarget: viewport });

      expect(screen.getByTestId('root')).toHaveFocus();

      // Closing everything leaves no toast to hand focus to.
      manager.close();
      flush();

      expect(button).toHaveFocus();
    });

    it.skipIf(!isJSDOM)('moves focus past toasts animating out when one is closed', async () => {
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));
      // Upstream awaits `render`.
      await flushMicrotasks();

      const button = screen.getByRole('button', { name: 'add' });
      button.focus();
      flush();

      manager.add({ title: 'oldest' });
      flush();
      manager.add({ id: 'middle', title: 'middle' });
      flush();
      manager.add({ id: 'newest', title: 'newest' });
      flush();

      const [newest, middle, oldest] = screen.getAllByTestId('root');
      expect(middle).toHaveTextContent('middle');

      fireEvent.keyDown(button, { key: 'F6' });
      const viewport = screen.getByTestId('viewport');
      const guard = document.querySelector('[data-base-ui-focus-guard]') as HTMLElement;
      fireEvent.focus(guard, { relatedTarget: viewport });
      // Solid: React Testing Library's `fireEvent.focus` also dispatches `focusin`, which the
      // guard's `onFocus` listens to.
      fireEvent.focusIn(guard, { relatedTarget: viewport });

      expect(newest).toHaveFocus();

      // Dismissing both in one go leaves the middle toast animating out while
      // the focused toast closes, so focus has to skip over it.
      manager.close('middle');
      manager.close('newest');
      flush();

      expect(middle).toHaveAttribute('data-ending-style');
      expect(oldest).toHaveFocus();
    });

    it.skipIf(!isJSDOM)('leaves focus alone when it is outside the viewport', async () => {
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
          <Button />
        </Toast.Provider>
      ));
      // Upstream awaits `render`.
      await flushMicrotasks();

      const button = screen.getByRole('button', { name: 'add' });
      button.focus();
      flush();
      fireEvent.click(button);
      fireEvent.click(button);

      // Focus never entered the viewport, so closing a toast must not steal it.
      manager.close();
      flush();

      expect(button).toHaveFocus();
    });
  });

  describe.skipIf(isJSDOM)('real browser input', () => {
    function TitleList() {
      const { toasts } = Toast.useToastManager();
      return (
        <For each={toasts()} keyed={(toast) => toast.id}>
          {(toast) => (
            <Toast.Root toast={toast()} data-testid={toast().id}>
              <Toast.Title data-testid={`${toast().id}-title`} />
            </Toast.Root>
          )}
        </For>
      );
    }

    it('returns focus to the origin when onClose adds an unmounted replacement toast', async () => {
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      const manager = Toast.createToastManager();
      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <button type="button">origin</button>
          <Toast.Viewport data-testid="viewport">
            <TitleList />
          </Toast.Viewport>
        </Toast.Provider>
      ));
      const origin = screen.getByRole('button', { name: 'origin' });
      manager.add({
        id: 'first',
        title: 'first',
        onClose: () => manager.add({ id: 'replacement', title: 'replacement' }),
      });
      origin.focus();
      flush();
      await browserUserEvent.keyboard('{F6}{Tab}');
      flush();
      expect(screen.getByTestId('first')).toHaveFocus();
      await browserUserEvent.keyboard('{Escape}');
      flush();
      expect(await screen.findByTestId('replacement')).toBeInTheDocument();
      expect(screen.queryByTestId('first')).not.toBeInTheDocument();
      expect(origin).toHaveFocus();
    });

    it.each([
      {
        name: 'hidden',
        disable: (element: HTMLButtonElement) => {
          element.hidden = true;
        },
      },
      {
        name: 'disabled',
        disable: (element: HTMLButtonElement) => {
          element.disabled = true;
        },
      },
      {
        name: 'inert',
        disable: (element: HTMLButtonElement) => {
          element.inert = true;
        },
      },
    ])('leaves F6 to the browser when its origin becomes $name', async ({ disable }) => {
      const manager = Toast.createToastManager();
      const user = userEvent.setup();
      render(() => (
        <Toast.Provider toastManager={manager}>
          <button type="button">origin</button>
          <Toast.Viewport data-testid="viewport">
            <List />
          </Toast.Viewport>
        </Toast.Provider>
      ));
      const origin = screen.getByRole<HTMLButtonElement>('button', { name: 'origin' });
      manager.add({ title: 'title' });
      origin.focus();
      flush();
      await user.keyboard('{F6}');
      const viewport = screen.getByTestId('viewport');
      expect(viewport).toHaveFocus();
      disable(origin);

      expect(fireEvent.keyDown(viewport, { key: 'F6' })).toBe(true);
    });

    it('keeps timers paused when a hovered toast is clicked while nothing had focus', async ({
      onTestFinished,
    }) => {
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      onTestFinished(resetBrowserPointer);
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} timeout={300}>
          <Toast.Viewport>
            <TitleList />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      manager.add({ id: 'toast', title: 'title' });
      flush();
      expect(document.activeElement).toBe(document.body);

      await browserUserEvent.click(screen.getByTestId('toast-title'));
      flush();
      expect(screen.getByTestId('toast')).toHaveFocus();

      await wait(600);
      flush();

      expect(screen.getByTestId('toast')).toBeInTheDocument();
    });

    it('keeps timers paused when the window regains focus while a toast is hovered', async ({
      onTestFinished,
    }) => {
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      onTestFinished(resetBrowserPointer);
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} timeout={300}>
          <Toast.Viewport data-testid="viewport">
            <TitleList />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      manager.add({ id: 'toast', title: 'title' });
      flush();

      await browserUserEvent.hover(screen.getByTestId('toast'));
      flush();
      expect(screen.getByTestId('viewport')).toHaveAttribute('data-expanded');

      // Focusing an element in the parent frame blurs this window for real.
      const parentInput = window.parent.document.createElement('input');
      // Keep the parent layout unchanged so the pointer stays over the toast.
      parentInput.style.position = 'fixed';
      parentInput.style.left = '-1000px';
      window.parent.document.body.appendChild(parentInput);
      onTestFinished(() => parentInput.remove());

      parentInput.focus();
      await wait(50);
      flush();
      expect(document.hasFocus()).toBe(false);

      window.focus();
      await wait(50);
      flush();
      expect(document.hasFocus()).toBe(true);

      await wait(600);
      flush();

      expect(screen.getByTestId('toast')).toBeInTheDocument();
    });

    it('moves focus to a visible toast when the next one was limited', async () => {
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} limit={2} timeout={0}>
          <Toast.Viewport data-testid="viewport">
            <TitleList />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      manager.add({ id: 'oldest', title: 'oldest' });
      manager.add({ id: 'middle', title: 'middle' });
      manager.add({ id: 'newest', title: 'newest' });
      flush();

      const middle = screen.getByTestId('middle');
      expect(screen.getByTestId('oldest')).toHaveAttribute('inert');

      await browserUserEvent.keyboard('{F6}');
      flush();
      expect(screen.getByTestId('viewport')).toHaveFocus();

      middle.focus();
      flush();
      expect(middle).toHaveFocus();
      expect(middle.matches(':focus-visible')).toBe(true);

      await browserUserEvent.keyboard('{Escape}');
      flush();
      await waitFor(() => {
        expect(middle).not.toBeInTheDocument();
      });

      expect(screen.getByTestId('newest')).toHaveFocus();
    });

    it('moves focus to a toast that stays open when onClose closes another', async () => {
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <Toast.Viewport data-testid="viewport">
            <TitleList />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      manager.add({ id: 'oldest', title: 'oldest' });
      manager.add({
        id: 'middle',
        title: 'middle',
        onClose: () => manager.close('oldest'),
      });
      manager.add({ id: 'newest', title: 'newest' });
      flush();

      const middle = screen.getByTestId('middle');
      const oldest = screen.getByTestId('oldest');

      await browserUserEvent.keyboard('{F6}');
      flush();
      middle.focus();
      flush();
      expect(middle.matches(':focus-visible')).toBe(true);

      await browserUserEvent.keyboard('{Escape}');
      flush();
      await waitFor(() => {
        expect(middle).not.toBeInTheDocument();
      });
      await waitFor(() => {
        expect(oldest).not.toBeInTheDocument();
      });

      expect(screen.getByTestId('newest')).toHaveFocus();
    });

    it('moves focus to the next toast when the closed toast adds one in onClose', async () => {
      const { userEvent: browserUserEvent } = await import('vitest/browser');
      const manager = Toast.createToastManager();

      render(() => (
        <Toast.Provider toastManager={manager} timeout={0}>
          <Toast.Viewport data-testid="viewport">
            <TitleList />
          </Toast.Viewport>
        </Toast.Provider>
      ));

      manager.add({ id: 'oldest', title: 'oldest' });
      manager.add({
        id: 'middle',
        title: 'middle',
        onClose: () => manager.add({ id: 'added', title: 'added' }),
      });
      manager.add({ id: 'newest', title: 'newest' });
      flush();

      const middle = screen.getByTestId('middle');

      await browserUserEvent.keyboard('{F6}');
      flush();
      middle.focus();
      flush();
      expect(middle.matches(':focus-visible')).toBe(true);

      await browserUserEvent.keyboard('{Escape}');
      flush();
      await waitFor(() => {
        expect(middle).not.toBeInTheDocument();
      });

      expect(screen.getByTestId('added')).toBeInTheDocument();
      expect(screen.getByTestId('oldest')).toHaveFocus();
    });
  });
});
