// Port of packages/react/src/dialog/root/DialogRoot.test.tsx. `popupConformanceTests` /
// `popupDismissConformanceTests` / `dialogRootSharedTests` run from `test/` (their headers list
// what they drop).
//
// Solid: `render(<X />)` becomes `render(() => <X />)`, `setProps`/`useState` become signals, `act`
// becomes `flush`, `key` remounts become keyed `<Show>`, `{cond && <X />}` becomes `<Show>`.
// `popupProps.children` becomes `popupChildren` (a function, so each dialog renders its own
// copy), `triggerProps.children` becomes `triggerChildren`, and `triggerWrapper` gets a render
// function since Solid's `render` takes no element. An `autoFocus` input outside a popup becomes
// `AutoFocusInput` (Solid doesn't focus an inserted `autofocus` element); inside a popup,
// `FloatingFocusManager` focuses it.
//
// 'reports nested drawer counts before passive effects' checks React's layout-vs-passive effect
// order; Solid has no such split, so it checks that the counts are reported synchronously on mount
// and unmount.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect, onSettled, Show } from 'solid-js';
import type { CDPSession } from '@vitest/browser-playwright';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, wait, waitFor, waitSingleFrame } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { isJSDOM } from '../../base-utils/testUtils';
import { platform } from '../../base-utils/platform';
import { useTimeout } from '../../base-utils/useTimeout';
import { REASONS } from '../../internals/reasons';
import { Dialog } from '..';
import { AlertDialog } from '../../alert-dialog';
import { Menu } from '../../menu';
import { NumberField } from '../../number-field';
import { Popover } from '../../popover';
import { ScrollArea } from '../../scroll-area';
import { Select } from '../../select';
import { DialogStore } from '../store/DialogStore';
import { DialogInteractions } from './useDialogRoot';
import { useDialogRootContext } from './DialogRootContext';
import { dialogRootSharedTests } from '../../../test/dialogRootSharedTests';
import { popupConformanceTests } from '../../../test/popupConformanceTests';
import type { PopupTestConfig } from '../../../test/popupConformanceTests';
import { popupDismissConformanceTests } from '../../../test/popupDismissConformanceTests';

// Upstream's `flushMicrotasks` (@mui/internal-test-utils) is `await act(async () => {})`, and
// React's async `act` resolves after a macrotask, so this waits for one too.
async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
  flush();
}

describe('<Dialog.Root />', () => {
  const popupConfig: PopupTestConfig = {
    createComponent: (props) => (
      <Dialog.Root {...props.root}>
        <Dialog.Trigger {...props.trigger}>Open dialog</Dialog.Trigger>
        <Dialog.Portal {...props.portal}>
          <Dialog.Popup {...props.popup}>Dialog</Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    ),
    render,
    triggerMouseAction: 'click',
    expectedPopupRole: 'dialog',
    modal: true,
  };

  popupConformanceTests(popupConfig);

  popupDismissConformanceTests({
    ...popupConfig,
    outsidePressEvent: { mouse: 'intentional', touch: 'intentional' },
    // A modal dialog only closes on presses that land on its backdrop.
    getOutsideTarget: () => document.querySelector('[role="presentation"]')!,
    stacksWithOtherInstances: false,
  });

  it.skipIf(isJSDOM || !platform.engine.blink)(
    'ignores a native click whose pointerdown opened the dialog',
    async () => {
      const { cdp } = await import('vitest/browser');
      const openChangeSpy = vi.fn();
      const documentClicks: MouseEvent[] = [];

      function App() {
        const [open, setOpen] = signal(false);

        return (
          <>
            <button type="button" onPointerDown={() => setOpen(true)}>
              Open
            </button>
            <Dialog.Root
              open={open()}
              onOpenChange={(nextOpen, eventDetails) => {
                openChangeSpy(nextOpen, eventDetails.reason);
                setOpen(nextOpen);
              }}
            >
              <Dialog.Portal>
                <Dialog.Backdrop data-testid="backdrop" style={{ position: 'fixed', inset: '0' }} />
                <Dialog.Popup data-testid="popup">Dialog</Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        );
      }

      render(() => <App />);

      const openButton = screen.getByRole('button', { name: 'Open' });
      const frame = window.frameElement as HTMLIFrameElement | null;
      const frameRect = frame?.getBoundingClientRect();
      const buttonRect = openButton.getBoundingClientRect();
      const buttonCenter = {
        x:
          (frameRect?.left ?? 0) +
          (frame?.clientLeft ?? 0) +
          buttonRect.left +
          buttonRect.width / 2,
        y: (frameRect?.top ?? 0) + (frame?.clientTop ?? 0) + buttonRect.top + buttonRect.height / 2,
      };
      const session = cdp() as CDPSession;

      function recordClick(event: MouseEvent) {
        documentClicks.push(event);
      }

      document.addEventListener('click', recordClick, true);

      try {
        await session.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          ...buttonCenter,
        });
        await session.send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          ...buttonCenter,
          button: 'left',
          buttons: 1,
          clickCount: 1,
        });
        flush();

        await waitFor(() => {
          expect(screen.queryByTestId('popup')).not.toBe(null);
        });

        await session.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          ...buttonCenter,
          button: 'left',
          buttons: 0,
          clickCount: 1,
        });
        flush();

        // The browser synthesizes the gesture's click asynchronously after
        // the release; wait for it instead of sleeping a fixed amount.
        await waitFor(() => {
          expect(documentClicks.some((event) => event.isTrusted)).toBe(true);
        });

        const trustedClick = documentClicks.find((event) => event.isTrusted);
        expect(trustedClick?.target).not.toBe(openButton);
        // The click must land outside the popup subtree so it is evaluated as
        // an outside press; a click inside the popup would be ignored for a
        // different reason and stop covering the press-observed guard.
        expect(screen.getByTestId('popup').contains(trustedClick?.target as Node)).toBe(false);
        expect(screen.queryByTestId('popup')).not.toBe(null);
        expect(openChangeSpy).not.toHaveBeenCalledWith(false, REASONS.outsidePress);

        // The guard must only suppress the gesture that opened the dialog. A
        // fresh press observed while open still dismisses — without this the
        // suite would stay green if the press were never recorded for trusted
        // input at all.
        await session.send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          ...buttonCenter,
          button: 'left',
          buttons: 1,
          clickCount: 1,
        });
        await session.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          ...buttonCenter,
          button: 'left',
          buttons: 0,
          clickCount: 1,
        });
        flush();

        await waitFor(() => {
          expect(screen.queryByTestId('popup')).toBe(null);
        });
        expect(openChangeSpy).toHaveBeenCalledWith(false, REASONS.outsidePress);
      } finally {
        document.removeEventListener('click', recordClick, true);
      }
    },
  );

  const user = userEvent.setup();
  async function click(element: Element) {
    await user.click(element);
    flush();
  }
  async function keyboard(keys: string) {
    await user.keyboard(keys);
    flush();
  }

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  dialogRootSharedTests({ parts: Dialog, popupRole: 'dialog' });

  // Solid has no passive/layout effect split; this checks that a drawer's interactions report
  // their nested counts to the parent while open and clear them on unmount.
  it('reports nested drawer counts before passive effects', () => {
    const childStore = new DialogStore(
      {
        open: true,
        mounted: true,
        modal: false,
        disablePointerDismissal: false,
      },
      undefined,
    );
    const parentStore = new DialogStore(undefined, undefined);
    const reports: Array<[number, number]> = [];

    Object.assign(parentStore.context, {
      onNestedDialogOpen(dialogCount: number, drawerCount: number) {
        reports.push([dialogCount, drawerCount]);
      },
    });

    const { unmount } = render(() => (
      <DialogInteractions store={childStore} parentContext={parentStore.context} isDrawer />
    ));

    expect(reports).toEqual([[1, 1]]);

    unmount();
    flush();

    expect(reports).toEqual([
      [1, 1],
      [0, 0],
    ]);
  });

  it('keeps trigger ownership when another trigger mounts while open', async () => {
    const [showSecondTrigger, setShowSecondTrigger] = signal(false);
    render(() => (
      <Dialog.Root modal={false}>
        <Dialog.Trigger id="trigger-1">Trigger 1</Dialog.Trigger>
        <Show when={showSecondTrigger()}>
          <Dialog.Trigger id="trigger-2">Trigger 2</Dialog.Trigger>
        </Show>
        <Dialog.Portal>
          <Dialog.Popup>
            <button onClick={() => setShowSecondTrigger(true)}>Mount trigger 2</button>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    ));

    const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
    await click(trigger1);

    const popup = await screen.findByRole('dialog');
    const trigger1Controls = trigger1.getAttribute('aria-controls');
    expect(trigger1Controls).toBe(popup.getAttribute('id'));

    await click(screen.getByRole('button', { name: 'Mount trigger 2' }));

    const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });
    expect(trigger1).toHaveAttribute('aria-expanded', 'true');
    expect(trigger1.getAttribute('aria-controls')).toBe(trigger1Controls);
    expect(trigger2).toHaveAttribute('aria-expanded', 'false');
    expect(trigger2).not.toHaveAttribute('aria-controls');
  });

  describe.for([
    { name: 'contained triggers', Component: ContainedTriggerDialog },
    { name: 'detached triggers', Component: DetachedTriggerDialog },
    { name: 'multiple detached triggers', Component: MultipleDetachedTriggersDialog },
  ])('when using $name', ({ Component: TestDialog }) => {
    it('rewires dismiss interactions after closing and reopening', async () => {
      render(() => <TestDialog rootProps={{ modal: false }} />);

      const trigger = screen.getByTestId('trigger');

      await click(trigger);
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBe(null);
      });

      await keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });

      await click(trigger);
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBe(null);
      });

      fireEvent.click(document.body);
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });
    });

    it('ARIA attributes', () => {
      render(() => (
        <TestDialog
          rootProps={{ modal: false, open: true }}
          popupChildren={() => (
            <>
              <Dialog.Title>title text</Dialog.Title>
              <Dialog.Description>description text</Dialog.Description>
            </>
          )}
          includeBackdrop
        />
      ));

      const popup = screen.queryByRole('dialog');
      expect(popup).not.toBe(null);

      expect(screen.getByText('title text').getAttribute('id')).toBe(
        popup?.getAttribute('aria-labelledby'),
      );
      expect(screen.getByText('description text').getAttribute('id')).toBe(
        popup?.getAttribute('aria-describedby'),
      );
    });

    it('keeps accessible names and descriptions in sync when label parts change', async () => {
      function DynamicLabels() {
        const [phase, setPhase] = signal(0);

        return (
          <>
            {/* Solid: `key` remounting becomes a keyed `<Show>`. */}
            <Show when={phase() < 2 ? { phase: phase() } : undefined} keyed>
              {(p) => <Dialog.Title>Title {p.phase + 1}</Dialog.Title>}
            </Show>
            <Show when={phase() < 2 ? { phase: phase() } : undefined} keyed>
              {(p) => <Dialog.Description>Description {p.phase + 1}</Dialog.Description>}
            </Show>
            <button onClick={() => setPhase((value) => value + 1)}>Change labels</button>
          </>
        );
      }

      render(() => (
        <TestDialog
          rootProps={{ modal: false, open: true }}
          popupChildren={() => <DynamicLabels />}
        />
      ));

      const popup = screen.getByRole('dialog');
      const firstTitleId = screen.getByText('Title 1').getAttribute('id');
      const firstDescriptionId = screen.getByText('Description 1').getAttribute('id');

      expect(popup.getAttribute('aria-labelledby')).toBe(firstTitleId);
      expect(popup.getAttribute('aria-describedby')).toBe(firstDescriptionId);

      await click(screen.getByRole('button', { name: 'Change labels' }));

      const secondTitleId = screen.getByText('Title 2').getAttribute('id');
      const secondDescriptionId = screen.getByText('Description 2').getAttribute('id');

      await waitFor(() => {
        expect(popup.getAttribute('aria-labelledby')).toBe(secondTitleId);
      });
      await waitFor(() => {
        expect(popup.getAttribute('aria-describedby')).toBe(secondDescriptionId);
      });
      expect(secondTitleId).not.toBe(firstTitleId);
      expect(secondDescriptionId).not.toBe(firstDescriptionId);

      await click(screen.getByRole('button', { name: 'Change labels' }));

      await waitFor(() => {
        expect(popup).not.toHaveAttribute('aria-labelledby');
      });
      await waitFor(() => {
        expect(popup).not.toHaveAttribute('aria-describedby');
      });
    });

    describe('prop: onOpenChange', () => {
      it('reports no trigger when closing with an initial trigger id that is not mounted', () => {
        const handleOpenChange = vi.fn();
        const actionsRef: { current: Dialog.Root.Actions | null } = { current: null };

        render(() => (
          <Dialog.Root
            actionsRef={actionsRef}
            defaultOpen
            defaultTriggerId="missing-trigger"
            modal={false}
            onOpenChange={handleOpenChange}
          >
            <Dialog.Portal>
              <Dialog.Popup>Dialog</Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        ));

        actionsRef.current?.close();
        flush();

        expect(handleOpenChange.mock.calls.length).toBe(1);
        expect(handleOpenChange.mock.calls[0][0]).toBe(false);
        expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.imperativeAction);
        expect(handleOpenChange.mock.calls[0][1].trigger).toBe(undefined);
      });

      it('calls onOpenChange with the reason for change when user clicks backdrop while the modal dialog is open', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestDialog rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange }} />
        ));

        await click(screen.getByRole('presentation', { hidden: true }));

        expect(handleOpenChange.mock.calls.length).toBe(1);
        expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
      });

      it('calls onOpenChange with the reason for change when user clicks outside while the non-modal dialog is open', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestDialog
            rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: false }}
          />
        ));

        await click(document.body);

        expect(handleOpenChange.mock.calls.length).toBe(1);
        expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
      });

      // Upstream skips these in jsdom; they pass here with the backdrop styled `position: fixed`.
      describe.skipIf(isJSDOM)('clicks on user backdrop', () => {
        it('detects clicks on user backdrop', async () => {
          const handleOpenChange = vi.fn();

          render(() => (
            <TestDialog
              rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange }}
              popupProps={{ style: { position: 'fixed', 'z-index': '10' } }}
              includeBackdrop
            />
          ));

          await click(screen.getByTestId('backdrop'));

          expect(handleOpenChange.mock.calls.length).toBe(1);
          expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
        });

        it('does not change open state on non-main button clicks', async () => {
          const handleOpenChange = vi.fn();

          render(() => (
            <TestDialog
              rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange }}
              includeBackdrop
            />
          ));

          const backdrop = screen.getByTestId('backdrop');
          await user.pointer([{ target: backdrop }, { keys: '[MouseRight]', target: backdrop }]);
          flush();

          expect(handleOpenChange.mock.calls.length).toBe(0);
        });
      });

      it('emits a single internal openchange when closing on Escape', async () => {
        const handleInternalOpenChange = vi.fn();
        render(() => (
          <TestDialog
            rootProps={{ defaultOpen: true }}
            popupChildren={() => (
              <>
                <DialogOpenChangeSpy onOpenChange={handleInternalOpenChange} />
                <p>Dialog content</p>
                <Dialog.Close>Close</Dialog.Close>
              </>
            )}
          />
        ));

        await keyboard('[Escape]');
        await flushMicrotasks();

        expect(handleInternalOpenChange.mock.calls.length).toBe(1);
        expect(handleInternalOpenChange.mock.calls[0][0]).toMatchObject({
          open: false,
          reason: REASONS.escapeKey,
        });
      });

      it('does not emit internal openchange when an Escape close is canceled', async () => {
        const handleInternalOpenChange = vi.fn();
        render(() => (
          <TestDialog
            rootProps={{
              defaultOpen: true,
              onOpenChange: (nextOpen, eventDetails) => {
                if (!nextOpen) {
                  eventDetails.cancel();
                }
              },
            }}
            popupChildren={() => (
              <>
                <DialogOpenChangeSpy onOpenChange={handleInternalOpenChange} />
                <p>Dialog content</p>
                <Dialog.Close>Close</Dialog.Close>
              </>
            )}
          />
        ));

        await keyboard('[Escape]');
        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(handleInternalOpenChange.mock.calls.length).toBe(0);
      });
    });

    describe('prop: disablePointerDismissal', () => {
      it.each([
        { disablePointerDismissal: true, expectDismissed: false, outcome: 'does not close' },
        { disablePointerDismissal: false, expectDismissed: true, outcome: 'closes' },
        { disablePointerDismissal: undefined, expectDismissed: true, outcome: 'closes' },
      ])(
        '$outcome the dialog when clicking outside if disablePointerDismissal=$disablePointerDismissal',
        ({ disablePointerDismissal, expectDismissed }) => {
          const handleOpenChange = vi.fn();

          render(() => (
            <div data-testid="outside">
              <TestDialog
                rootProps={{
                  defaultOpen: true,
                  onOpenChange: handleOpenChange,
                  disablePointerDismissal,
                  modal: false,
                }}
              />
            </div>
          ));

          const outside = screen.getByTestId('outside');

          fireEvent.mouseDown(outside);
          fireEvent.click(outside);
          expect(handleOpenChange.mock.calls.length === 1).toBe(expectDismissed);
          expect(screen.queryByRole('dialog') === null).toBe(expectDismissed);
        },
      );

      it.each([
        { disablePointerDismissal: true, expectDismissed: false, outcome: 'does not close' },
        { disablePointerDismissal: false, expectDismissed: true, outcome: 'closes' },
      ])(
        '$outcome a non-modal dialog when Tab moves focus out of it if disablePointerDismissal=$disablePointerDismissal',
        async ({ disablePointerDismissal, expectDismissed }) => {
          render(() => (
            <>
              <TestDialog rootProps={{ modal: false, disablePointerDismissal }} />
              <button>After</button>
            </>
          ));

          await click(screen.getByTestId('trigger'));
          const close = await screen.findByRole('button', { name: 'Close' });
          // Solid: wait for the focus manager's initial focus (queued in an animation frame), so it
          // can't land on the close button after the Tab below.
          await waitFor(() => expect(close).toHaveFocus());
          close.focus();
          flush();
          expect(close).toHaveFocus();

          await user.tab();
          await flushMicrotasks();

          expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
          expect(screen.queryByRole('dialog') === null).toBe(expectDismissed);
        },
      );
    });

    describe('outside press event with backdrops', () => {
      it('uses intentional outside press with user backdrop (mouse): closes on click, not on mousedown', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestDialog
            rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: false }}
            includeBackdrop
          />
        ));

        const backdrop = screen.getByTestId('backdrop');

        fireEvent.mouseDown(backdrop);
        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(handleOpenChange.mock.calls.length).toBe(0);

        fireEvent.click(backdrop);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
      });

      it('closing via intentional outside press with user backdrop (modal=true): works when portaled into a shadow DOM', async () => {
        const handleOpenChange = vi.fn();

        const container = document.body.appendChild(document.createElement('div'));
        const shadowRoot = container.attachShadow({ mode: 'open' });

        try {
          render(() => (
            <TestDialog
              rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: true }}
              portalProps={{ container: shadowRoot }}
              includeBackdrop
            />
          ));

          const backdrop = shadowRoot.querySelector('[data-testid="backdrop"]') as HTMLElement;

          fireEvent.click(backdrop);
          await waitFor(() => {
            expect(shadowRoot.querySelector('[role="dialog"]')).toBe(null);
          });
          expect(handleOpenChange.mock.calls.length).toBe(1);
        } finally {
          container.remove();
        }
      });

      it('closing via outside press: works when clicking another element inside the same shadow root', async () => {
        const handleOpenChange = vi.fn();

        const host = document.body.appendChild(document.createElement('div'));
        const shadowRoot = host.attachShadow({ mode: 'open' });
        const container = document.createElement('div');
        shadowRoot.appendChild(container);

        try {
          render(
            () => (
              <>
                <button data-testid="outside">Outside</button>
                <TestDialog
                  rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: false }}
                  portalProps={{ container: shadowRoot }}
                />
              </>
            ),
            { container },
          );

          const outsideButton = shadowRoot.querySelector('[data-testid="outside"]') as HTMLElement;

          fireEvent.click(outsideButton);

          await waitFor(() => {
            expect(shadowRoot.querySelector('[role="dialog"]')).toBe(null);
          });

          expect(handleOpenChange.mock.calls.length).toBe(1);
          expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
        } finally {
          host.remove();
          flush();
        }
      });

      it('closes when the outside press targets the document', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestDialog
            rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: true }}
          />
        ));

        fireEvent.click(document);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
        expect(handleOpenChange.mock.calls.length).toBe(1);
        expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
      });

      it('suppresses only the click of a press that starts inside and ends on the document', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestDialog
            rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: true }}
          />
        ));

        const popup = screen.getByTestId('dialog-popup');

        fireEvent.pointerDown(popup, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseDown(popup, { button: 0 });
        fireEvent.pointerUp(document, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseUp(document, { button: 0 });
        fireEvent.click(document);
        await flushMicrotasks();

        expect(screen.queryByRole('dialog')).not.toBe(null);
        expect(handleOpenChange.mock.calls.length).toBe(0);

        fireEvent.pointerDown(document, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseDown(document, { button: 0 });
        fireEvent.pointerUp(document, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseUp(document, { button: 0 });
        fireEvent.click(document);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
        expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
      });

      it('closing via outside press: works when clicking outside the shadow root', async () => {
        const handleOpenChange = vi.fn();

        const host = document.body.appendChild(document.createElement('div'));
        const shadowRoot = host.attachShadow({ mode: 'open' });
        const container = document.createElement('div');
        shadowRoot.appendChild(container);

        try {
          render(
            () => (
              <TestDialog
                rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: false }}
                portalProps={{ container: shadowRoot }}
              />
            ),
            { container },
          );

          fireEvent.click(document.body);

          await waitFor(() => {
            expect(shadowRoot.querySelector('[role="dialog"]')).toBe(null);
          });

          expect(handleOpenChange.mock.calls.length).toBe(1);
          expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
        } finally {
          host.remove();
          flush();
        }
      });

      it('closing via outside press: works for a modal dialog when clicking outside the shadow root', async () => {
        const handleOpenChange = vi.fn();

        const host = document.body.appendChild(document.createElement('div'));
        const shadowRoot = host.attachShadow({ mode: 'open' });
        const container = document.createElement('div');
        shadowRoot.appendChild(container);

        try {
          render(
            () => (
              <TestDialog
                rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: true }}
                portalProps={{ container: shadowRoot }}
              />
            ),
            { container },
          );

          fireEvent.click(document.body);

          await waitFor(() => {
            expect(shadowRoot.querySelector('[role="dialog"]')).toBe(null);
          });

          expect(handleOpenChange.mock.calls.length).toBe(1);
          expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
        } finally {
          host.remove();
          flush();
        }
      });
    });

    it.skipIf(isJSDOM)('waits for the exit transition to finish before unmounting', async () => {
      const css = `
    .dialog {
      opacity: 0;
      transition: opacity 200ms;
    }
    .dialog[data-open] {
      opacity: 1;
    }
  `;

      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const notifyTransitionEnd = vi.fn();
      const [open, setOpen] = signal(true);

      function TransitionTest(props: { open: boolean }) {
        return (
          <>
            <style>{css}</style>
            <TestDialog
              rootProps={{
                get open() {
                  return props.open;
                },
                modal: false,
              }}
              portalProps={{ keepMounted: true }}
              popupProps={{
                class: 'dialog',
                onTransitionEnd: notifyTransitionEnd,
              }}
              popupChildren={() => null}
            />
          </>
        );
      }

      render(() => <TransitionTest open={open()} />);
      // Upstream's `render` is async and lets mount-time frames run (the initial focus, which
      // computes the open style the exit transition starts from); ours is synchronous.
      await waitSingleFrame();
      flush();

      setOpen(false);
      flush();
      expect(screen.queryByRole('dialog')).not.toBe(null);

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });
      // Upstream's `waitFor` resolves inside an async `act`, a macrotask later: the popup's
      // `transitionend` is dispatched by then.
      await flushMicrotasks();

      expect(notifyTransitionEnd.mock.calls.length).toBe(1);
    });

    describe('prop: modal', () => {
      it('makes other interactive elements on the page inert when a modal dialog is open', () => {
        render(() => <TestDialog rootProps={{ defaultOpen: true, modal: true }} />);

        expect(screen.getByRole('presentation', { hidden: true })).not.toBe(null);
      });

      it('does not make other interactive elements on the page inert when a non-modal dialog is open', () => {
        render(() => <TestDialog rootProps={{ defaultOpen: true, modal: false }} />);

        expect(screen.queryByRole('presentation')).toBe(null);
      });

      it('should render an internal backdrop when `true`', async () => {
        render(() => (
          <div>
            <TestDialog rootProps={{ modal: true }} />
            <button>Outside</button>
          </div>
        ));

        await click(screen.getByTestId('trigger'));

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const popup = screen.getByRole('dialog');

        // focus guard -> internal backdrop
        expect(popup.previousElementSibling?.previousElementSibling).toHaveAttribute(
          'role',
          'presentation',
        );
      });

      it('should not render an internal backdrop when `false`', async () => {
        render(() => (
          <div>
            <TestDialog rootProps={{ modal: false }} />
            <button>Outside</button>
          </div>
        ));

        await click(screen.getByTestId('trigger'));

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const popup = screen.getByRole('dialog');

        // focus guard -> internal backdrop
        expect(popup.previousElementSibling?.previousElementSibling).toBe(null);
      });
    });

    it('does not dismiss previous modal dialog when clicking new modal dialog', async () => {
      const [openNested, setOpenNested] = signal(false);
      const [openNested2, setOpenNested2] = signal(false);

      render(() => (
        <div>
          <TestDialog
            triggerChildren="Open base"
            popupChildren={() => <button onClick={() => setOpenNested(true)}>Open nested 1</button>}
          />
          <TestDialog
            rootProps={{
              get open() {
                return openNested();
              },
              onOpenChange: setOpenNested,
            }}
            popupChildren={() => (
              <button onClick={() => setOpenNested2(true)}>Open nested 2</button>
            )}
          />
          <TestDialog
            rootProps={{
              get open() {
                return openNested2();
              },
              onOpenChange: setOpenNested2,
            }}
            popupChildren={() => 'Final nested'}
          />
        </div>
      ));

      await click(screen.getByRole('button', { name: 'Open base' }));
      await click(screen.getByRole('button', { name: 'Open nested 1' }));
      await click(screen.getByRole('button', { name: 'Open nested 2' }));

      expect(screen.getByText('Final nested')).not.toBe(null);
      expect(screen.getByRole('button', { name: 'Open nested 1', hidden: true })).not.toBe(null);
    });
    it('dismisses non-nested dialogs one by one', async () => {
      const [openNested, setOpenNested] = signal(false);
      const [openNested2, setOpenNested2] = signal(false);

      render(() => (
        <div>
          <TestDialog
            triggerChildren="Open base"
            popupProps={{ 'data-testid': 'level-1' } as Dialog.Popup.Props}
            popupChildren={() => <button onClick={() => setOpenNested(true)}>Open nested 1</button>}
          />
          <TestDialog
            rootProps={{
              get open() {
                return openNested();
              },
              onOpenChange: setOpenNested,
            }}
            popupProps={{ 'data-testid': 'level-2' } as Dialog.Popup.Props}
            popupChildren={() => <button onClick={() => setOpenNested2(true)}>Open nested 2</button>}
          />
          <TestDialog
            rootProps={{
              get open() {
                return openNested2();
              },
              onOpenChange: setOpenNested2,
            }}
            popupProps={{ 'data-testid': 'level-3' } as Dialog.Popup.Props}
            popupChildren={() => 'Final nested'}
          />
        </div>
      ));

      fireEvent.click(screen.getByRole('button', { name: 'Open base' }));
      fireEvent.click(screen.getByRole('button', { name: 'Open nested 1' }));
      fireEvent.click(screen.getByRole('button', { name: 'Open nested 2' }));

      const backdrops = Array.from(document.querySelectorAll('[role="presentation"]'));
      fireEvent.click(backdrops[backdrops.length - 1]);

      await waitFor(() => {
        expect(screen.queryByTestId('level-3')).toBe(null);
      });

      expect(screen.getByTestId('level-2')).toBeInTheDocument();
      expect(screen.getByTestId('level-1')).toBeInTheDocument();

      fireEvent.click(backdrops[backdrops.length - 2]);

      await waitFor(() => {
        expect(screen.queryByTestId('level-2')).toBe(null);
      });

      expect(screen.getByTestId('level-1')).toBeInTheDocument();

      fireEvent.click(backdrops[backdrops.length - 3]);

      await waitFor(() => {
        expect(screen.queryByTestId('level-1')).toBe(null);
      });
    });

    describe.skipIf(isJSDOM)('nested popups', () => {
      it('should not dismiss the dialog when dismissing outside a nested modal menu', async () => {
        render(() => (
          <TestDialog
            popupChildren={() => (
              <Menu.Root>
                <Menu.Trigger>Open menu</Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner data-testid="menu-positioner">
                    <Menu.Popup>
                      <Menu.Item>Item</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            )}
          />
        ));

        const dialogTrigger = screen.getByRole('button', { name: 'Open' });
        await click(dialogTrigger);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const menuTrigger = screen.getByRole('button', { name: 'Open menu' });

        await click(menuTrigger);

        await waitFor(() => {
          expect(screen.queryByRole('menu')).not.toBe(null);
        });

        const menuPositioner = screen.getByTestId('menu-positioner');
        const menuInternalBackdrop = menuPositioner.previousElementSibling as HTMLElement;

        await click(menuInternalBackdrop);

        await waitFor(() => {
          expect(screen.queryByRole('menu')).toBe(null);
        });
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const dialogPopup = screen.getByTestId('dialog-popup');
        const dialogInternalBackdrop = dialogPopup.previousElementSibling
          ?.previousElementSibling as HTMLElement;

        await click(dialogInternalBackdrop);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
      });

      it('should not dismiss the dialog when dismissing outside a nested select popup', async () => {
        render(() => (
          <TestDialog
            popupChildren={() => (
              <Select.Root>
                <Select.Trigger data-testid="select-trigger">Open select</Select.Trigger>
                <Select.Portal>
                  <Select.Positioner data-testid="select-positioner">
                    <Select.Popup>
                      <Select.Item>Item</Select.Item>
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            )}
          />
        ));

        const dialogTrigger = screen.getByRole('button', { name: 'Open' });
        await click(dialogTrigger);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const selectTrigger = screen.getByTestId('select-trigger');

        await click(selectTrigger);

        await waitFor(() => {
          expect(screen.queryByRole('listbox')).not.toBe(null);
        });

        const selectPositioner = screen.getByTestId('select-positioner');
        const selectInternalBackdrop = selectPositioner.previousElementSibling as HTMLElement;

        await click(selectInternalBackdrop);

        await waitFor(() => {
          expect(screen.queryByRole('listbox')).toBe(null);
        });
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        const dialogPopup = screen.getByTestId('dialog-popup');
        const dialogInternalBackdrop = dialogPopup.previousElementSibling
          ?.previousElementSibling as HTMLElement;

        await click(dialogInternalBackdrop);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
      });

      it('should not close the parent menu when Escape is pressed in a nested dialog', async () => {
        render(() => (
          <Menu.Root>
            <Menu.Trigger>Open menu</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <TestDialog
                    triggerChildren="Open dialog"
                    triggerWrapper={(trigger) => (
                      <Menu.Item closeOnClick={false} render={trigger} nativeButton />
                    )}
                  />
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ));

        const menuTrigger = screen.getByRole('button', { name: 'Open menu' });
        await click(menuTrigger);

        await waitFor(() => {
          expect(screen.queryByRole('menu')).not.toBe(null);
        });

        const dialogTrigger = screen.getByRole('menuitem', { name: 'Open dialog' });
        await click(dialogTrigger);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBe(null);
        });

        await keyboard('[Escape]');

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
        await waitFor(() => {
          expect(screen.queryByRole('menu')).not.toBe(null);
        });
      });
    });

    describe.skipIf(isJSDOM)('pointerdown removal', () => {
      it('moves focus to the popup when a focused child is removed on pointerdown and outside press still dismisses', async () => {
        function Test() {
          const [showButton, setShowButton] = signal(true);
          return (
            <TestDialog
              rootProps={{ defaultOpen: true, modal: 'trap-focus' }}
              popupChildren={() => (
                <Show when={showButton()}>
                  <button data-testid="remove" onPointerDown={() => setShowButton(false)}>
                    Remove on pointer down
                  </button>
                </Show>
              )}
            />
          );
        }

        render(() => <Test />);

        const removeButton = screen.getByTestId('remove');
        await waitFor(() => {
          expect(removeButton).toHaveFocus();
        });
        fireEvent.pointerDown(removeButton);

        const popup = screen.getByTestId('dialog-popup');
        await waitFor(() => {
          expect(popup).toHaveFocus();
        });

        await click(document.body);

        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
      });

      it('dismisses on first outside click after NumberField scrub interaction (pointer lock path)', async () => {
        const originalRequestPointerLock = Element.prototype.requestPointerLock;
        const requestPointerLockSpy = vi.fn(() => Promise.resolve());

        try {
          Element.prototype.requestPointerLock =
            requestPointerLockSpy as typeof originalRequestPointerLock;

          render(() => (
            <ContainedTriggerDialog
              rootProps={{ defaultOpen: true, modal: false }}
              popupChildren={() => (
                <NumberField.Root defaultValue={100}>
                  <NumberField.ScrubArea data-testid="scrub-area">
                    <span>Amount</span>
                  </NumberField.ScrubArea>
                  <NumberField.Input aria-label="Amount" />
                </NumberField.Root>
              )}
            />
          ));

          const scrubArea = screen.getByTestId('scrub-area');

          fireEvent.pointerDown(scrubArea, { pointerType: 'mouse', button: 0 });
          fireEvent.mouseDown(scrubArea, { button: 0 });
          fireEvent.pointerUp(document.body, { pointerType: 'mouse', button: 0 });
          fireEvent.mouseUp(document.body, { button: 0 });
          await flushMicrotasks();

          fireEvent.click(document.body);

          await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBe(null);
          });
          expect(requestPointerLockSpy.mock.calls.length).toBe(1);
        } finally {
          Element.prototype.requestPointerLock = originalRequestPointerLock;
        }
      });
    });

    describe.skipIf(isJSDOM)('prop: onOpenChangeComplete', () => {
      it('waits for a restarted enter animation to finish', async () => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        const onOpenChangeComplete = vi.fn();

        function Test() {
          const style = `
            @keyframes test-enter-a {
              from {
                opacity: 0;
              }
            }

            @keyframes test-enter-b {
              from {
                opacity: 0;
              }
            }

            .animation-test-indicator.animation-a[data-open] {
              animation: test-enter-a 50ms linear;
            }

            .animation-test-indicator.animation-b[data-open] {
              animation: test-enter-b 50ms linear;
            }
          `;

          const [open, setOpen] = signal(false);
          const [variant, setVariant] = signal<'a' | 'b'>('a');

          return (
            <div>
              <style>{style}</style>
              <button onClick={() => setOpen(true)}>Open externally</button>
              <button onClick={() => setVariant((v) => (v === 'a' ? 'b' : 'a'))}>
                Swap animation
              </button>
              <TestDialog
                rootProps={{
                  get open() {
                    return open();
                  },
                  onOpenChange: setOpen,
                  onOpenChangeComplete,
                }}
                popupProps={{
                  get class() {
                    return `animation-test-indicator animation-${variant()}`;
                  },
                }}
              />
            </div>
          );
        }

        render(() => <Test />);

        const openButton = screen.getByText('Open externally');
        await click(openButton);

        const popup = screen.getByTestId('dialog-popup');
        await waitFor(() => {
          expect(popup.getAnimations().length).not.toBe(0);
        });

        const swapButton = screen.getByText('Swap animation');
        await click(swapButton);

        await flushMicrotasks();
        expect(onOpenChangeComplete.mock.calls.length).toBe(0);

        await waitFor(() => {
          expect(onOpenChangeComplete.mock.calls.length).toBe(1);
        });
        expect(onOpenChangeComplete.mock.calls[0][0]).toBe(true);
      });

      it('does not get called on open when dismissed during the enter animation', async () => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

        const onOpenChangeComplete = vi.fn();

        function Test() {
          const style = `
            .animation-test-indicator {
              opacity: 0;
              transition: opacity 200ms linear;
            }

            .animation-test-indicator[data-open] {
              opacity: 1;
            }

            .animation-test-indicator[data-open][data-starting-style] {
              opacity: 0;
            }

            .animation-test-indicator[data-ending-style] {
              opacity: 0;
            }
          `;

          const [open, setOpen] = signal(false);

          return (
            <div>
              <style>{style}</style>
              <button onClick={() => setOpen(true)}>Open externally</button>
              <TestDialog
                rootProps={{
                  get open() {
                    return open();
                  },
                  onOpenChange: setOpen,
                  onOpenChangeComplete,
                }}
                popupProps={{
                  class: 'animation-test-indicator',
                }}
              />
            </div>
          );
        }

        render(() => <Test />);

        const openButton = screen.getByText('Open externally');
        await click(openButton);

        await waitFor(() => {
          expect(screen.queryByTestId('dialog-popup')).not.toBe(null);
        });

        const popup = screen.getByTestId('dialog-popup');
        await waitFor(() => {
          // A running animation implies at least one animation exists.
          expect(popup.getAnimations().some((anim) => anim.playState !== 'finished')).toBe(true);
        });

        await click(document.body);

        await waitFor(() => {
          expect(screen.queryByTestId('dialog-popup')).toBe(null);
        });

        expect(onOpenChangeComplete.mock.calls.length).toBe(1);
        expect(onOpenChangeComplete.mock.calls[0][0]).toBe(false);
      });
    });
  });

  it('does not close on a right-button outside press', async () => {
    const handleOpenChange = vi.fn();

    render(() => (
      <div>
        <button data-testid="outside">Outside</button>
        <Dialog.Root defaultOpen modal="trap-focus" onOpenChange={handleOpenChange}>
          <Dialog.Portal>
            <Dialog.Popup>Dialog</Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    ));

    fireEvent.pointerDown(screen.getByTestId('outside'), {
      bubbles: true,
      button: 2,
      pointerType: 'mouse',
    });

    await flushMicrotasks();

    expect(screen.getByRole('dialog')).not.toBe(null);
    expect(handleOpenChange.mock.calls.length).toBe(0);
  });

  it('closes one sibling dialog per Escape press when several open together', async () => {
    function SiblingDialog(props: { name: string }) {
      return (
        <Dialog.Root defaultOpen>
          <Dialog.Portal>
            <Dialog.Popup data-testid={props.name}>
              <Dialog.Close>Close {props.name}</Dialog.Close>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      );
    }

    render(() => (
      <>
        <SiblingDialog name="a" />
        <SiblingDialog name="b" />
        <SiblingDialog name="c" />
      </>
    ));

    await keyboard('[Escape]');
    await waitFor(() => {
      expect(screen.queryByTestId('c')).toBe(null);
    });
    expect(screen.queryByTestId('b')).not.toBe(null);

    await keyboard('[Escape]');
    await waitFor(() => {
      expect(screen.queryByTestId('b')).toBe(null);
    });
    expect(screen.queryByTestId('a')).not.toBe(null);

    await keyboard('[Escape]');
    await waitFor(() => {
      expect(screen.queryByTestId('a')).toBe(null);
    });
  });

  it('closes the newest sibling dialog on Escape after an older one remounts its popup', async () => {
    const [popupKey, setPopupKey] = signal(0);

    function Test() {
      return (
        <>
          <Dialog.Root defaultOpen>
            <Dialog.Portal>
              <Show when={popupKey() + 1} keyed>
                {(_key) => <Dialog.Popup initialFocus={false} data-testid="a" />}
              </Show>
            </Dialog.Portal>
          </Dialog.Root>
          <Dialog.Root defaultOpen>
            <Dialog.Portal>
              <Dialog.Popup initialFocus={false} data-testid="b" />
            </Dialog.Portal>
          </Dialog.Root>
        </>
      );
    }

    // Neither popup takes focus, so the remount can't move it and Escape reaches the document.
    render(() => <Test />);
    const popupA = screen.getByTestId('a');

    setPopupKey(1);
    flush();
    expect(screen.getByTestId('a')).not.toBe(popupA);
    expect(document.activeElement).toBe(document.body);

    await keyboard('[Escape]');

    await waitFor(() => {
      expect(screen.queryByTestId('b')).toBe(null);
    });
    expect(screen.queryByTestId('a')).not.toBe(null);
  });

  it('closes a popover opened during a nested dialog, not the parent, on Escape after the nested dialog closes', async () => {
    const onPopoverOpenChange = vi.fn();
    const [nestedOpen, setNestedOpen] = signal(true);
    const [popoverOpen, setPopoverOpen] = signal(false);

    // The parent dialog stops handling Escape while its nested dialog is open.
    function Test() {
      return (
        <>
          <Dialog.Root defaultOpen modal={false}>
            <Dialog.Portal>
              <Dialog.Popup initialFocus={false} data-testid="parent">
                <Dialog.Root open={nestedOpen()} modal={false}>
                  <Dialog.Portal>
                    <Dialog.Popup initialFocus={false} data-testid="nested" />
                  </Dialog.Portal>
                </Dialog.Root>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
          <Popover.Root open={popoverOpen()} onOpenChange={onPopoverOpenChange}>
            <Popover.Portal>
              <Popover.Positioner>
                <Popover.Popup initialFocus={false} data-testid="popover" />
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </>
      );
    }

    render(() => <Test />);
    expect(screen.getByTestId('nested')).not.toBe(null);

    setPopoverOpen(true);
    flush();
    expect(screen.getByTestId('popover')).not.toBe(null);

    setNestedOpen(false);
    flush();
    await waitFor(() => {
      expect(screen.queryByTestId('nested')).toBe(null);
    });
    expect(document.activeElement).toBe(document.body);

    await keyboard('[Escape]');

    expect(onPopoverOpenChange.mock.calls.length).toBe(1);
    expect(onPopoverOpenChange.mock.calls[0][0]).toBe(false);
    expect(onPopoverOpenChange.mock.calls[0][1].reason).toBe(REASONS.escapeKey);
    expect(screen.queryByTestId('parent')).not.toBe(null);
  });

  describe('closed shadow root', () => {
    let host: HTMLElement;
    let shadowRoot: ShadowRoot;
    let container: HTMLElement;

    beforeEach(() => {
      host = document.body.appendChild(document.createElement('div'));
      shadowRoot = host.attachShadow({ mode: 'closed' });
      container = shadowRoot.appendChild(document.createElement('div'));
    });

    afterEach(() => {
      host.remove();
      flush();
    });

    async function query(testId: string) {
      const selector = `[data-testid="${testId}"]`;
      return waitFor(() => {
        const element = shadowRoot.querySelector(selector) ?? document.querySelector(selector);
        expect(element).not.toBe(null);
        return element as HTMLElement;
      });
    }

    // Solid: no React act environment to step around; the click is followed by a flush.
    async function clickTestId(testId: string) {
      const element = await query(testId);
      element.click();
      flush();
      await flushMicrotasks();
    }

    type PortalContainer = 'shadow root' | 'body' | undefined;

    const resolveContainer = (target: PortalContainer) =>
      target && { 'shadow root': shadowRoot, body: document.body }[target];

    const nestedKinds = [
      {
        name: 'modal dialog',
        modal: true,
        render: (portalContainer: ShadowRoot | HTMLElement | undefined) => (
          <Dialog.Root>
            <Dialog.Trigger data-testid="open-nested">Open nested</Dialog.Trigger>
            <Dialog.Portal container={portalContainer}>
              <Dialog.Backdrop />
              <Dialog.Popup data-testid="nested">
                <Dialog.Close data-testid="close-nested">Close</Dialog.Close>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        ),
      },
      {
        name: 'non-modal dialog',
        modal: false,
        render: (portalContainer: ShadowRoot | HTMLElement | undefined) => (
          <Dialog.Root modal={false}>
            <Dialog.Trigger data-testid="open-nested">Open nested</Dialog.Trigger>
            <Dialog.Portal container={portalContainer}>
              <Dialog.Popup data-testid="nested">
                <Dialog.Close data-testid="close-nested">Close</Dialog.Close>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        ),
      },
      {
        name: 'alert dialog',
        modal: true,
        render: (portalContainer: ShadowRoot | HTMLElement | undefined) => (
          <AlertDialog.Root>
            <AlertDialog.Trigger data-testid="open-nested">Open nested</AlertDialog.Trigger>
            <AlertDialog.Portal container={portalContainer}>
              <AlertDialog.Backdrop />
              <AlertDialog.Popup data-testid="nested">
                <AlertDialog.Close data-testid="close-nested">Close</AlertDialog.Close>
              </AlertDialog.Popup>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        ),
      },
    ];

    // `undefined` means the portal's default: the parent portal's node, else the body.
    const portalSetups: Array<{ outer: PortalContainer; nested: PortalContainer }> = [
      { outer: 'shadow root', nested: undefined },
      { outer: 'shadow root', nested: 'shadow root' },
      { outer: 'shadow root', nested: 'body' },
      { outer: undefined, nested: undefined },
      { outer: undefined, nested: 'shadow root' },
    ];

    describe.for(nestedKinds)('nested $name', (nestedKind) => {
      it.for(portalSetups)(
        'keeps the parent open on close (outer: $outer, nested: $nested)',
        async ({ outer, nested }) => {
          const handleOpenChange = vi.fn();

          render(
            () => (
              <Dialog.Root defaultOpen modal={nestedKind.modal} onOpenChange={handleOpenChange}>
                <Dialog.Portal container={resolveContainer(outer)}>
                  <Show when={nestedKind.modal}>
                    <Dialog.Backdrop />
                  </Show>
                  <Dialog.Popup data-testid="outer">
                    {nestedKind.render(resolveContainer(nested))}
                  </Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            ),
            { container },
          );

          await clickTestId('open-nested');
          await query('nested');

          await clickTestId('close-nested');

          expect(await query('outer')).not.toBe(null);
          expect(shadowRoot.querySelector('[data-testid="nested"]')).toBe(null);
          expect(document.querySelector('[data-testid="nested"]')).toBe(null);
          expect(handleOpenChange).not.toHaveBeenCalled();
        },
      );
    });

    it('still dismisses on a press outside the popup', async () => {
      const handleOpenChange = vi.fn();

      render(
        () => (
          <>
            <div data-testid="outside">Outside</div>
            <Dialog.Root defaultOpen modal={false} onOpenChange={handleOpenChange}>
              <Dialog.Portal container={shadowRoot}>
                <Dialog.Popup data-testid="outer" />
              </Dialog.Portal>
            </Dialog.Root>
          </>
        ),
        { container },
      );

      await query('outer');
      await clickTestId('outside');

      expect(shadowRoot.querySelector('[data-testid="outer"]')).toBe(null);
      expect(handleOpenChange.mock.calls.length).toBe(1);
      expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
    });
  });

  describe.skipIf(isJSDOM)('touch outside press', () => {
    function createTouch(
      target: EventTarget,
      point: { clientX: number; clientY: number },
      identifier = 1,
    ) {
      return new Touch({ identifier, target, ...point });
    }

    // Simulates a finger tapping outside the dialog: a `touchstart`, a small
    // (~6px) `touchmove` that marks the press as a dismiss without crossing the
    // 10px threshold that would dismiss during the move itself, and a `touchend`
    // whose lifted point is reported in `changedTouches` (`touches` is empty),
    // mirroring real browsers.
    function tapOutside(element: HTMLElement) {
      const start = { clientX: 50, clientY: 50 };
      const end = { clientX: 50, clientY: 56 };

      fireEvent.touchStart(element, {
        bubbles: true,
        touches: [createTouch(element, start)],
      });

      fireEvent.touchMove(element, {
        bubbles: true,
        touches: [createTouch(element, end)],
      });

      fireEvent.touchEnd(element, {
        bubbles: true,
        changedTouches: [createTouch(element, end)],
      });
    }

    async function expectClosesOnTouchTapOutside(modal: false | 'trap-focus') {
      const handleOpenChange = vi.fn();

      render(() => (
        <div>
          <button data-testid="outside">Outside</button>
          <Dialog.Root defaultOpen modal={modal} onOpenChange={handleOpenChange}>
            <Dialog.Portal>
              <Dialog.Popup>Dialog</Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      ));

      expect(screen.queryByRole('dialog')).not.toBe(null);

      tapOutside(screen.getByTestId('outside'));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });
      expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
    }

    it('closes a non-modal dialog without a backdrop', async () => {
      await expectClosesOnTouchTapOutside(false);
    });

    it('closes a trap-focus dialog without a backdrop', async () => {
      await expectClosesOnTouchTapOutside('trap-focus');
    });

    it('does not close when another touch is still active on touchend', async () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <div>
          <button data-testid="outside">Outside</button>
          <Dialog.Root defaultOpen modal={false} onOpenChange={handleOpenChange}>
            <Dialog.Portal>
              <Dialog.Popup>Dialog</Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      ));

      const outside = screen.getByTestId('outside');
      const touch1Start = createTouch(outside, { clientX: 50, clientY: 50 });
      const touch2Start = createTouch(outside, { clientX: 70, clientY: 70 });
      const touch1End = createTouch(outside, { clientX: 50, clientY: 56 });

      fireEvent.touchStart(outside, {
        bubbles: true,
        touches: [touch1Start, touch2Start],
      });

      fireEvent.touchMove(outside, {
        bubbles: true,
        touches: [touch1End, touch2Start],
      });

      fireEvent.touchEnd(outside, {
        bubbles: true,
        changedTouches: [touch1End],
        touches: [touch2Start],
      });

      await flushMicrotasks();

      expect(screen.queryByRole('dialog')).not.toBe(null);
      expect(handleOpenChange.mock.calls.length).toBe(0);
    });

    it('does not close when two touches are lifted simultaneously on touchend', async () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <div>
          <button data-testid="outside">Outside</button>
          <Dialog.Root defaultOpen modal={false} onOpenChange={handleOpenChange}>
            <Dialog.Portal>
              <Dialog.Popup>Dialog</Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      ));

      const outside = screen.getByTestId('outside');
      const touch1Start = createTouch(outside, { clientX: 50, clientY: 50 });
      const touch2Start = createTouch(outside, { clientX: 70, clientY: 70 });
      const touch1End = createTouch(outside, { clientX: 50, clientY: 56 });
      const touch2End = createTouch(outside, { clientX: 70, clientY: 76 });

      fireEvent.touchStart(outside, {
        bubbles: true,
        touches: [touch1Start, touch2Start],
      });

      fireEvent.touchMove(outside, {
        bubbles: true,
        touches: [touch1End, touch2End],
      });

      fireEvent.touchEnd(outside, {
        bubbles: true,
        changedTouches: [touch1End, touch2End],
        touches: [],
      });

      await flushMicrotasks();

      expect(screen.queryByRole('dialog')).not.toBe(null);
      expect(handleOpenChange.mock.calls.length).toBe(0);
    });

    it('does not close when multiple touches move past the drag dismissal threshold', async () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <div>
          <button data-testid="outside">Outside</button>
          <Dialog.Root defaultOpen modal={false} onOpenChange={handleOpenChange}>
            <Dialog.Portal>
              <Dialog.Popup>Dialog</Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      ));

      const outside = screen.getByTestId('outside');
      const touch1Start = createTouch(outside, { clientX: 50, clientY: 50 });
      const touch2Start = createTouch(outside, { clientX: 70, clientY: 70 }, 2);
      const touch1Move = createTouch(outside, { clientX: 50, clientY: 70 });
      const touch2Move = createTouch(outside, { clientX: 70, clientY: 90 }, 2);

      fireEvent.touchStart(outside, {
        bubbles: true,
        touches: [touch1Start, touch2Start],
      });

      fireEvent.touchMove(outside, {
        bubbles: true,
        touches: [touch1Move, touch2Move],
      });

      await flushMicrotasks();

      expect(screen.queryByRole('dialog')).not.toBe(null);
      expect(handleOpenChange.mock.calls.length).toBe(0);
    });

    it('closes as soon as a single touch moves past the drag dismissal threshold', async () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <div>
          <button data-testid="outside">Outside</button>
          <Dialog.Root defaultOpen modal={false} onOpenChange={handleOpenChange}>
            <Dialog.Portal>
              <Dialog.Popup>Dialog</Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      ));

      const outside = screen.getByTestId('outside');
      const touchStart = createTouch(outside, { clientX: 50, clientY: 50 });
      const touchMove = createTouch(outside, { clientX: 50, clientY: 70 });

      fireEvent.touchStart(outside, {
        bubbles: true,
        touches: [touchStart],
      });

      fireEvent.touchMove(outside, {
        bubbles: true,
        touches: [touchMove],
      });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });
      expect(handleOpenChange.mock.calls.length).toBe(1);
      expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
    });
  });

  describe('external scroll lock handoff', () => {
    afterEach(() => {
      document.documentElement.removeAttribute('style');
      document.body.removeAttribute('style');
      document.body.removeAttribute('data-scroll-locked');
    });

    // Each entry reproduces a real third-party locker's exact DOM mechanism. Their cleanup is
    // deferred past our own deferred lock, which is what an exit animation does in practice.
    describe.skipIf(isJSDOM)('when a third-party overlay is still unlocking', () => {
      describe.for([
        {
          name: 'react-remove-scroll, via an attribute and a stylesheet',
          lock: () => {
            const style = document.createElement('style');
            style.textContent = 'body[data-scroll-locked]{overflow:hidden!important;}';
            document.head.appendChild(style);
            document.body.setAttribute('data-scroll-locked', '1');
            return () => {
              style.remove();
              document.body.removeAttribute('data-scroll-locked');
            };
          },
        },
        {
          name: 'silk-hq, via the <body> overflow shorthand',
          lock: () => {
            document.body.style.setProperty('overflow', 'hidden');
            return () => document.body.style.removeProperty('overflow');
          },
        },
        {
          name: 'Ariakit, via <html> overflow longhands',
          lock: () => {
            const { style } = document.documentElement;
            style.setProperty('scrollbar-gutter', 'stable');
            style.setProperty('overflow-x', 'hidden');
            style.setProperty('overflow-y', 'hidden');
            return () => {
              style.removeProperty('scrollbar-gutter');
              style.removeProperty('overflow-x');
              style.removeProperty('overflow-y');
            };
          },
        },
      ])('$name', ({ lock }) => {
        it('keeps the page locked until it takes over, and unlocks on close', async () => {
          function App() {
            const [open, setOpen] = signal(false);
            const timeout = useTimeout();

            return (
              <>
                <button
                  onClick={() => {
                    timeout.start(200, lock());
                    setOpen(true);
                  }}
                >
                  Open dialog
                </button>
                <Dialog.Root open={open()} onOpenChange={setOpen}>
                  <Dialog.Portal>
                    <Dialog.Popup>
                      <Dialog.Close>Close dialog</Dialog.Close>
                    </Dialog.Popup>
                  </Dialog.Portal>
                </Dialog.Root>
              </>
            );
          }

          render(() => <App />);
          expect(`initial: ${isPageLocked()}`).toBe('initial: false');

          fireEvent.click(screen.getByRole('button', { name: 'Open dialog' }));
          await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBe(null);
          });

          // Spans the external unlock at 200ms: there must be no gap where the page scrolls.
          for (const at of [0, 120, 260, 400]) {
            // eslint-disable-next-line no-await-in-loop
            await wait(at === 0 ? 0 : 140);
            flush();
            expect(`t${at}: ${isPageLocked()}`).toBe(`t${at}: true`);
          }

          fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
          await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBe(null);
          });
          await waitFor(() => {
            expect(`after close: ${isPageLocked()}`).toBe('after close: false');
          });
        });
      });
    });

    it('locks immediately when an external <body> lock cannot affect the page', async () => {
      // <html> owns the viewport scroll, so `overflow: hidden` on <body> leaves the page
      // scrollable and must not be mistaken for an effective lock.
      document.documentElement.style.overflowY = 'scroll';
      document.body.style.overflowY = 'hidden';

      render(() => (
        <Dialog.Root defaultOpen>
          <Dialog.Portal>
            <Dialog.Popup>
              <Dialog.Close>Close dialog</Dialog.Close>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      // Flush the scroll locker's deferred lock, scheduled on a 0ms timeout.
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
      flush();

      expect(hasOwnScrollLock(document)).toBe(true);

      fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
      await waitFor(() => {
        expect(hasOwnScrollLock(document)).toBe(false);
      });
    });
  });

  it.skipIf(isJSDOM)(
    'returns focus to the menu trigger when a detached dialog trigger unmounts',
    async () => {
      function MenuDialog() {
        const dialogHandle = Dialog.createHandle();

        return (
          <>
            <Menu.Root>
              <Menu.Trigger>Open menu</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup>
                    <Menu.Item
                      render={(props: Record<string, any>) => (
                        <Dialog.Trigger handle={dialogHandle} {...props} />
                      )}
                      nativeButton
                    >
                      Open dialog
                    </Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>

            <Dialog.Root handle={dialogHandle}>
              <Dialog.Portal>
                <Dialog.Popup>Dialog content</Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        );
      }

      render(() => <MenuDialog />);

      const menuTrigger = screen.getByRole('button', { name: 'Open menu' });
      await click(menuTrigger);

      const menu = await screen.findByRole('menu');
      await waitFor(() => {
        expect(menu).toHaveFocus();
      });

      const dialogTrigger = await screen.findByRole('menuitem', { name: 'Open dialog' });
      await click(dialogTrigger);

      await screen.findByRole('dialog');
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });

      await keyboard('[Escape]');

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });
      await waitFor(() => {
        expect(menuTrigger).toHaveFocus();
      });
    },
  );

  it.skipIf(isJSDOM).each([
    { name: 'an autofocused element', autoFocus: true },
    { name: 'an element that does not take focus', autoFocus: false },
  ])(
    'does not return focus when unmounting the popup also replaces a focused outside element with $name',
    async ({ autoFocus }) => {
      function App() {
        const [editing, setEditing] = signal(false);

        return (
          <>
            <div>
              <Dialog.Root
                modal={false}
                onOpenChange={(nextOpen, eventDetails) => {
                  // Keeps the dialog open while focus is outside.
                  if (!nextOpen) {
                    eventDetails.cancel();
                  }
                }}
              >
                <Dialog.Trigger>Open dialog</Dialog.Trigger>
                <Show when={!editing()}>
                  <Dialog.Portal>
                    <Dialog.Popup>Dialog content</Dialog.Popup>
                  </Dialog.Portal>
                </Show>
              </Dialog.Root>
            </div>
            <div>
              <Show
                when={editing()}
                fallback={<button onKeyDown={() => setEditing(true)}>Edit</button>}
              >
                <AutoFocusInput autofocus={autoFocus} aria-label="Editor" />
              </Show>
            </div>
          </>
        );
      }

      render(() => <App />);

      await click(screen.getByRole('button', { name: 'Open dialog' }));
      const dialog = await screen.findByRole('dialog');
      await waitFor(() => {
        expect(dialog).toContainElement(document.activeElement as HTMLElement);
      });

      const edit = screen.getByRole('button', { name: 'Edit' });
      edit.focus();
      flush();
      expect(edit).toHaveFocus();
      expect(screen.queryByRole('dialog')).not.toBe(null);

      await keyboard('[Enter]');

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });
      await flushMicrotasks();
      expect(
        autoFocus ? screen.getByRole('textbox', { name: 'Editor' }) : document.body,
      ).toHaveFocus();
    },
  );

  it.skipIf(isJSDOM).each([
    { name: 'an autofocused element', autoFocus: true },
    { name: 'an element that does not take focus', autoFocus: false },
  ])(
    'does not return focus when the popup unmounts together with an unrelated popover that has focus, mounting $name',
    async ({ autoFocus }) => {
      function App() {
        const [editing, setEditing] = signal(false);
        const [actionsOpen, setActionsOpen] = signal(false);

        return (
          <>
            <div>
              <Dialog.Root modal={false} disablePointerDismissal>
                <Dialog.Trigger>Open dialog</Dialog.Trigger>
                <Show when={!editing()}>
                  <Dialog.Portal>
                    <Dialog.Popup>Dialog content</Dialog.Popup>
                  </Dialog.Portal>
                </Show>
              </Dialog.Root>
            </div>
            <div>
              <Popover.Root open={actionsOpen() && !editing()} onOpenChange={setActionsOpen}>
                <Popover.Trigger>Actions</Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner>
                    <Popover.Popup initialFocus={false} finalFocus={false}>
                      <button onClick={() => setEditing(true)}>Edit</button>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            </div>
            <Show when={editing()}>
              <AutoFocusInput autofocus={autoFocus} aria-label="Editor" />
            </Show>
          </>
        );
      }

      render(() => <App />);

      await click(screen.getByRole('button', { name: 'Open dialog' }));
      const dialog = await screen.findByRole('dialog');
      await waitFor(() => {
        expect(dialog).toContainElement(document.activeElement as HTMLElement);
      });

      await click(screen.getByRole('button', { name: 'Actions' }));
      const edit = await screen.findByRole('button', { name: 'Edit' });
      edit.focus();
      flush();
      expect(edit).toHaveFocus();
      expect(dialog).toBeInTheDocument();

      await keyboard('[Enter]');

      const editor = await screen.findByRole('textbox', { name: 'Editor' });
      await waitFor(() => {
        expect(edit.isConnected).toBe(false);
      });
      await flushMicrotasks();
      expect(autoFocus ? editor : document.body).toHaveFocus();
    },
  );

  describe.skipIf(isJSDOM).each([
    { name: 'a controlled dialog opened from a menu item', detached: false },
    { name: 'a dialog opened by a detached trigger in a menu', detached: true },
  ])('focus return to the menu trigger from $name', ({ detached }) => {
    function MenuDialog(props: { popup: () => JSX.Element }) {
      const dialogHandle = Dialog.createHandle();
      const [open, setOpen] = signal(false);

      return (
        <>
          <Menu.Root>
            <Menu.Trigger>Open menu</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  {detached ? (
                    <Menu.Item
                      render={(itemProps: Record<string, any>) => (
                        <Dialog.Trigger handle={dialogHandle} {...itemProps} />
                      )}
                      nativeButton
                    >
                      Open dialog
                    </Menu.Item>
                  ) : (
                    <Menu.Item onClick={() => setOpen(true)}>Open dialog</Menu.Item>
                  )}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>

          <Dialog.Root
            {...(detached
              ? { handle: dialogHandle }
              : {
                  get open() {
                    return open();
                  },
                  onOpenChange: setOpen,
                })}
          >
            <Dialog.Portal>
              <Dialog.Popup>{props.popup()}</Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </>
      );
    }

    async function openDialog(ui: () => JSX.Element) {
      render(ui);

      const menuTrigger = screen.getByRole('button', { name: 'Open menu' });
      await click(menuTrigger);
      await click(await screen.findByRole('menuitem', { name: 'Open dialog' }));

      await screen.findByRole('dialog');
      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBe(null);
      });

      return { menuTrigger };
    }

    async function expectFocusReturn(menuTrigger: HTMLElement) {
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBe(null);
      });
      await waitFor(() => {
        expect(menuTrigger).toHaveFocus();
      });
    }

    function NestedPopover(props: { keepMounted?: boolean; openOnHover?: boolean }) {
      return (
        <Popover.Root>
          <Popover.Trigger openOnHover={props.openOnHover} delay={0}>
            Open popover
          </Popover.Trigger>
          <Popover.Portal keepMounted={props.keepMounted}>
            <Popover.Positioner>
              <Popover.Popup data-testid="popover">
                <Dialog.Close>Close all</Dialog.Close>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    it('returns focus when an autofocused input has focus', async () => {
      const { menuTrigger } = await openDialog(() => (
        <MenuDialog popup={() => <input autofocus />} />
      ));

      // Closing the menu moves focus to its trigger after the input is autofocused.
      const input = screen.getByRole('textbox');
      await click(input);
      expect(input).toHaveFocus();

      await keyboard('[Escape]');

      await expectFocusReturn(menuTrigger);
    });

    it.each([
      { name: 'a nested popover', keepMounted: false },
      { name: 'a nested popover that stays mounted', keepMounted: true },
    ])('returns focus when the dialog closes together with $name', async ({ keepMounted }) => {
      const { menuTrigger } = await openDialog(() => (
        <MenuDialog popup={() => <NestedPopover keepMounted={keepMounted} />} />
      ));

      await click(screen.getByRole('button', { name: 'Open popover' }));
      const closeAll = await screen.findByRole('button', { name: 'Close all' });
      await waitFor(() => {
        expect(screen.getByTestId('popover')).toContainElement(
          document.activeElement as HTMLElement,
        );
      });

      await click(closeAll);

      await expectFocusReturn(menuTrigger);
    });

    it('returns focus after a nested popover that stays mounted closed first', async () => {
      const { menuTrigger } = await openDialog(() => (
        <MenuDialog popup={() => <NestedPopover keepMounted />} />
      ));

      const popoverTrigger = screen.getByRole('button', { name: 'Open popover' });
      await click(popoverTrigger);
      await waitFor(() => {
        expect(screen.getByTestId('popover')).toContainElement(
          document.activeElement as HTMLElement,
        );
      });

      await keyboard('[Escape]');
      await waitFor(() => {
        expect(popoverTrigger).toHaveFocus();
      });
      expect(screen.queryByRole('dialog')).not.toBe(null);

      await keyboard('[Escape]');

      await expectFocusReturn(menuTrigger);
    });

    it('returns focus when the dialog closes from a nested popover opened by hover', async () => {
      const { menuTrigger } = await openDialog(() => (
        <MenuDialog popup={() => <NestedPopover openOnHover />} />
      ));

      await user.hover(screen.getByRole('button', { name: 'Open popover' }));
      flush();
      // A popover opened by hover does not manage focus, so nothing else returns it.
      const closeAll = await screen.findByRole('button', { name: 'Close all' });
      closeAll.focus();
      flush();
      expect(closeAll).toHaveFocus();

      await keyboard('[Enter]');

      await expectFocusReturn(menuTrigger);
    });
  });

  it.skipIf(isJSDOM)(
    'keeps focus trapped when dialog content contains a non-scrollable scroll area',
    async () => {
      render(() => (
        <div>
          <button data-testid="outside-before">Outside before</button>
          <ContainedTriggerDialog
            rootProps={{ defaultOpen: true, modal: 'trap-focus' }}
            popupChildren={() => (
              <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
                <ScrollArea.Viewport
                  data-testid="viewport"
                  style={{ width: '100%', height: '100%' }}
                >
                  <div style={{ width: '100px', height: '100px' }}>Non-scrollable content</div>
                </ScrollArea.Viewport>
              </ScrollArea.Root>
            )}
            omitTrigger
          />
          <button data-testid="outside-after">Outside after</button>
        </div>
      ));

      const popup = screen.getByRole('dialog');
      const outsideBefore = screen.getByTestId('outside-before');
      const outsideAfter = screen.getByTestId('outside-after');

      await waitFor(() => {
        expect(popup.contains(document.activeElement)).toBe(true);
      });

      await keyboard('[Tab]');
      expect(popup.contains(document.activeElement)).toBe(true);

      await keyboard('[Tab]');
      expect(popup.contains(document.activeElement)).toBe(true);

      await keyboard('[ShiftLeft>][Tab][/ShiftLeft]');
      expect(popup.contains(document.activeElement)).toBe(true);

      expect(outsideBefore).not.toHaveFocus();
      expect(outsideAfter).not.toHaveFocus();
    },
  );

  it.skipIf(isJSDOM)(
    'returns focus into the dialog when a close confirmation opened by an outside press closes',
    async () => {
      function App() {
        const [open, setOpen] = signal(false);
        const [confirmationOpen, setConfirmationOpen] = signal(false);
        const [value, setValue] = signal('');

        return (
          <Dialog.Root
            open={open()}
            onOpenChange={(nextOpen, eventDetails) => {
              if (!nextOpen && value()) {
                eventDetails.cancel();
                setConfirmationOpen(true);
                return;
              }
              setOpen(nextOpen);
            }}
          >
            <Dialog.Trigger data-testid="trigger">Tweet</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Backdrop data-testid="backdrop" />
              <Dialog.Popup>
                <textarea
                  data-testid="textarea"
                  value={value()}
                  onInput={(event) => setValue(event.currentTarget.value)}
                />
              </Dialog.Popup>
            </Dialog.Portal>
            <AlertDialog.Root open={confirmationOpen()} onOpenChange={setConfirmationOpen}>
              <AlertDialog.Portal>
                <AlertDialog.Popup>
                  <AlertDialog.Close data-testid="go-back">Go back</AlertDialog.Close>
                </AlertDialog.Popup>
              </AlertDialog.Portal>
            </AlertDialog.Root>
          </Dialog.Root>
        );
      }

      render(() => <App />);

      await click(screen.getByTestId('trigger'));
      await screen.findByRole('dialog');

      const textarea = screen.getByTestId('textarea');
      await click(textarea);
      await keyboard('x');
      expect(textarea).toHaveFocus();

      // Pressing the backdrop moves focus to the body before the close is
      // canceled and the confirmation dialog opens.
      await click(screen.getByTestId('backdrop'));

      const goBack = await screen.findByTestId('go-back');
      await waitFor(() => {
        expect(goBack).toHaveFocus();
      });

      await keyboard('[Enter]');

      await waitFor(() => {
        expect(screen.queryByTestId('go-back')).toBe(null);
      });
      await waitFor(() => {
        expect(textarea).toHaveFocus();
      });
    },
  );

  it.skipIf(isJSDOM)(
    'does not leak a non-modal popup field into an unrelated dialog return focus',
    async () => {
      function App() {
        const [confirmationOpen, setConfirmationOpen] = signal(false);

        return (
          <>
            {/* Clicking this non-focusable surface blurs the field to the body and
                opens the confirmation while the body is focused. */}
            <div
              data-testid="surface"
              onClick={() => setConfirmationOpen(true)}
              style={{ width: '100px', height: '100px' }}
            >
              surface
            </div>

            {/* A non-modal dialog held open (controlled, no `onOpenChange`). Its field
                blurs to the body on the outside press, but because it is non-modal it
                must not feed the shared focus stack. */}
            <Dialog.Root open modal={false}>
              <Dialog.Portal>
                <Dialog.Popup>
                  <textarea data-testid="nonmodal-field" />
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>

            <AlertDialog.Root open={confirmationOpen()} onOpenChange={setConfirmationOpen}>
              <AlertDialog.Portal>
                <AlertDialog.Popup>
                  <AlertDialog.Close data-testid="go-back">Go back</AlertDialog.Close>
                </AlertDialog.Popup>
              </AlertDialog.Portal>
            </AlertDialog.Root>
          </>
        );
      }

      render(() => <App />);

      const field = screen.getByTestId('nonmodal-field');
      await click(field);
      expect(field).toHaveFocus();

      // Blur the field to the body and open the confirmation while it is focused.
      await click(screen.getByTestId('surface'));

      const goBack = await screen.findByTestId('go-back');
      await waitFor(() => {
        expect(goBack).toHaveFocus();
      });

      await keyboard('[Enter]');

      await waitFor(() => {
        expect(screen.queryByTestId('go-back')).toBe(null);
      });

      // The modal gate keeps the non-modal field out of the shared stack, so the
      // confirmation must not restore focus into the unrelated dialog.
      await flushMicrotasks();
      expect(field).not.toHaveFocus();
    },
  );
});

// The viewport takes its overflow from <html>, falling back to <body> when <html> doesn't
// establish its own scroll container. Whichever one propagates decides if the user can scroll.
function isPageLocked() {
  const html = document.documentElement;
  const { overflow, overflowX, overflowY } = getComputedStyle(html);
  const htmlScrolls = /auto|scroll|overlay|hidden|clip/.test(overflow + overflowY + overflowX);
  return /hidden|clip/.test(getComputedStyle(htmlScrolls ? html : document.body).overflowY);
}

// React focuses an `autoFocus` element when it mounts; Solid only sets the attribute, which
// browsers ignore on inserted elements, so this input focuses itself once mounted.
function AutoFocusInput(props: { autofocus: boolean; 'aria-label': string }) {
  let element!: HTMLInputElement;
  onSettled(() => {
    if (props.autofocus) {
      element.focus();
    }
  });
  return <input ref={element} autofocus={props.autofocus} aria-label={props['aria-label']} />;
}

// When <html> is the viewport scroller, Base UI hides its overflow to lock the page. An external
// <body> lock never touches <html>, so this distinguishes a lock Base UI applied itself from one
// it is still waiting to take over.
function hasOwnScrollLock(doc: Document) {
  return doc.documentElement.style.overflowX === 'hidden';
}

function DialogOpenChangeSpy(props: {
  onOpenChange: (details: { open: boolean; reason: string | null | undefined }) => void;
}) {
  const store = useDialogRootContext();

  createEffect(
    () => props.onOpenChange,
    (onOpenChange) => {
      function handleOpenChange(details: { open: boolean; reason: string | null | undefined }) {
        onOpenChange(details);
      }

      store.context.events.on('openChange', handleOpenChange);
      return () => {
        store.context.events.off('openChange', handleOpenChange);
      };
    },
  );

  return null;
}

type TestDialogProps = {
  rootProps?: Omit<Dialog.Root.Props, 'children'>;
  triggerChildren?: JSX.Element;
  portalProps?: Dialog.Portal.Props;
  popupProps?: Dialog.Popup.Props;
  // Solid: children are passed as a function so each dialog renders its own copy.
  popupChildren?: () => JSX.Element;
  omitTrigger?: boolean;
  includeBackdrop?: boolean;
  // Solid: `render` takes a function, so the wrapper gets a render function for the trigger.
  triggerWrapper?: (trigger: (props: Record<string, any>) => JSX.Element) => JSX.Element;
};

function wrapTrigger(
  props: Pick<TestDialogProps, 'triggerWrapper'>,
  trigger: (triggerProps: Record<string, any>) => JSX.Element,
) {
  return props.triggerWrapper ? props.triggerWrapper(trigger) : trigger({});
}

function ContainedTriggerDialog(props: TestDialogProps) {
  return (
    <Dialog.Root {...props.rootProps}>
      <Show when={!props.omitTrigger}>
        {wrapTrigger(props, (triggerProps) => (
          <Dialog.Trigger data-testid="trigger" {...triggerProps}>
            {props.triggerChildren ?? 'Open'}
          </Dialog.Trigger>
        ))}
      </Show>
      <Dialog.Portal {...props.portalProps}>
        <Show when={props.includeBackdrop}>
          <Dialog.Backdrop
            data-testid="backdrop"
            style={{ position: 'fixed', 'z-index': '10', inset: '0' }}
          />
        </Show>
        <Dialog.Popup
          data-testid="dialog-popup"
          style={{ position: 'fixed', 'z-index': '10' }}
          {...props.popupProps}
        >
          {props.popupChildren ? (
            props.popupChildren()
          ) : (
            <>
              <p>Dialog content</p>
              <Dialog.Close>Close</Dialog.Close>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}


function DetachedTriggerDialog(props: Omit<TestDialogProps, 'omitTrigger'>) {
  const dialogHandle = Dialog.createHandle();

  return (
    <>
      {wrapTrigger(props, (triggerProps) => (
        <Dialog.Trigger data-testid="trigger" {...triggerProps} handle={dialogHandle}>
          {props.triggerChildren ?? 'Open'}
        </Dialog.Trigger>
      ))}
      <ContainedTriggerDialog
        {...props}
        rootProps={{ ...props.rootProps, handle: dialogHandle }}
        omitTrigger
      />
    </>
  );
}

function MultipleDetachedTriggersDialog(props: Omit<TestDialogProps, 'omitTrigger'>) {
  const dialogHandle = Dialog.createHandle();

  return (
    <>
      {wrapTrigger(props, (triggerProps) => (
        <Dialog.Trigger data-testid="trigger" {...triggerProps} handle={dialogHandle}>
          {props.triggerChildren ?? 'Open'}
        </Dialog.Trigger>
      ))}
      <Dialog.Trigger data-testid="trigger-2" handle={dialogHandle}>
        Open another
      </Dialog.Trigger>
      <ContainedTriggerDialog
        {...props}
        rootProps={{ ...props.rootProps, handle: dialogHandle }}
        omitTrigger
      />
    </>
  );
}

