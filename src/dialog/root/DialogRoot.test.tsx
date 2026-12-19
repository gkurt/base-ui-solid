// Port of packages/react/src/dialog/root/DialogRoot.test.tsx, with the dialog cases of
// packages/react/test/popupDismissConformanceTests. `popupConformanceTests` runs from `test/` (its
// header lists what it drops).
// Solid: `setProps` becomes signals, `act` becomes `flush`, `key` remounts become keyed `<Show>`.
// Some upstream `skipIf(isJSDOM)` cases run here (user backdrop clicks, touch outside presses with
// plain touch-point objects). Dropped:
// - React-only: 'ignores a native click whose pointerdown opened the dialog' (CDP input).
// - Browser-only (real layout, CSS transitions/animations or focus behaviour jsdom lacks):
//   'waits for the exit transition to finish before unmounting' (CSS transition; see the
//   `transitions` case with mocked animations), 'pointerdown removal' (jsdom fires no focusout when
//   a focused element is removed), 'prop: onOpenChangeComplete' (CSS keyframes), the third-party
//   scroll lock handoff cases (computed overflow), the 'does not return focus when ... replaces a
//   focused outside element' / '... unrelated popover' cases (autofocus on mount), 'returns focus
//   into the dialog when a close confirmation opened by an outside press closes' and 'does not leak
//   a non-modal popup field into an unrelated dialog return focus' (browser focus on press).
// - Need other ports (Menu, Select, NumberField, ScrollArea), and are browser-only upstream too:
//   'nested popups', the NumberField scrub case, the Menu focus-return cases and the ScrollArea
//   focus-trap case.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { REASONS } from '../../internals/reasons';
import { Dialog } from '..';
import { AlertDialog } from '../../alert-dialog';
import { Popover } from '../../popover';
import { DialogStore } from '../store/DialogStore';
import { DialogInteractions } from './useDialogRoot';
import { useDialogRootContext } from './DialogRootContext';
import { dialogRootSharedTests } from '../../../test/dialogRootSharedTests';
import { popupConformanceTests } from '../../../test/popupConformanceTests';

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

describe('<Dialog.Root />', () => {
  popupConformanceTests({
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
  });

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

  describe('popup conformance', () => {
    describe('controlled mode', () => {
      it('opens the popup with the `open` prop', () => {
        const [open, setOpen] = signal(false);
        render(() => <TestDialog rootProps={{ get open() { return open(); } }} />);
        expect(screen.queryByRole('dialog')).toBe(null);

        setOpen(true);
        flush();
        expect(screen.getByRole('dialog')).not.toBe(null);

        setOpen(false);
        flush();
        expect(screen.queryByRole('dialog')).toBe(null);
      });

      it('reports every close request while `open={true}` keeps the popup open', async () => {
        const handleOpenChange = vi.fn();
        render(() => (
          <TestDialog rootProps={{ open: true, modal: false, onOpenChange: handleOpenChange }} />
        ));

        await keyboard('[Escape]');
        await keyboard('[Escape]');

        expect(handleOpenChange).toHaveBeenCalledTimes(2);
        expect(handleOpenChange.mock.calls[1][0]).toBe(false);
        expect(screen.getByRole('dialog')).not.toBe(null);
      });
    });

    describe('prop: defaultOpen', () => {
      it('opens initially and remains uncontrolled', async () => {
        render(() => <TestDialog rootProps={{ defaultOpen: true }} />);
        expect(screen.getByRole('dialog')).not.toBe(null);

        await click(screen.getByRole('button', { name: 'Close' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
      });

      it('is ignored when `open={false}` is passed', () => {
        render(() => <TestDialog rootProps={{ defaultOpen: true, open: false }} />);
        expect(screen.queryByRole('dialog')).toBe(null);
      });

      it('is ignored when `open={true}` is passed, so Escape cannot close', async () => {
        render(() => <TestDialog rootProps={{ defaultOpen: false, open: true }} />);
        await keyboard('[Escape]');
        expect(screen.getByRole('dialog')).not.toBe(null);
      });
    });

    describe('prop: onOpenChange', () => {
      it('keeps the popup closed when the open change is canceled', async () => {
        const handleOpenChange = vi.fn((open: boolean, details: Dialog.Root.ChangeEventDetails) => {
          if (open) {
            details.cancel();
          }
        });
        render(() => <TestDialog rootProps={{ onOpenChange: handleOpenChange }} />);

        await click(screen.getByTestId('trigger'));
        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('dialog')).toBe(null);
      });

      it('is not called when the `close` action is called while closed', () => {
        const handleOpenChange = vi.fn();
        const actionsRef: { current: Dialog.Root.Actions | null } = { current: null };
        render(() => <TestDialog rootProps={{ actionsRef, onOpenChange: handleOpenChange }} />);

        actionsRef.current!.close();
        flush();
        expect(handleOpenChange).not.toHaveBeenCalled();
      });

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
    });

    describe('ARIA attributes', () => {
      it('has the dialog role and wires the trigger to the popup', async () => {
        render(() => <TestDialog />);
        const trigger = screen.getByTestId('trigger');
        expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
        expect(trigger).toHaveAttribute('aria-expanded', 'false');

        await click(trigger);
        const popup = screen.getByRole('dialog');
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        expect(trigger).toHaveAttribute('data-popup-open');
        expect(trigger.getAttribute('aria-controls')).toBe(popup.id);
      });
    });

    it('calls onOpenChangeComplete without animations', async () => {
      const handleOpenChangeComplete = vi.fn();
      render(() => (
        <TestDialog rootProps={{ onOpenChangeComplete: handleOpenChangeComplete }} />
      ));
      expect(handleOpenChangeComplete).not.toHaveBeenCalled();

      await click(screen.getByTestId('trigger'));
      await waitFor(() => expect(handleOpenChangeComplete).toHaveBeenCalledWith(true));

      await click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(handleOpenChangeComplete).toHaveBeenLastCalledWith(false));
      expect(handleOpenChangeComplete).toHaveBeenCalledTimes(2);
    });
  });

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

  describe.each([
    { name: 'contained triggers', Component: ContainedTriggerDialog },
    { name: 'detached triggers', Component: DetachedTriggerDialog },
    { name: 'multiple detached triggers', Component: MultipleDetachedTriggersDialog },
  ])('when using $name', ({ Component: TestDialogComponent }) => {
    it('rewires dismiss interactions after closing and reopening', async () => {
      render(() => <TestDialogComponent rootProps={{ modal: false }} />);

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
        <TestDialogComponent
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
        <TestDialogComponent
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
      it('calls onOpenChange with the reason for change when user clicks backdrop while the modal dialog is open', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestDialogComponent rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange }} />
        ));

        await click(screen.getByRole('presentation', { hidden: true }));

        expect(handleOpenChange.mock.calls.length).toBe(1);
        expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
      });

      it('calls onOpenChange with the reason for change when user clicks outside while the non-modal dialog is open', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <TestDialogComponent
            rootProps={{ defaultOpen: true, onOpenChange: handleOpenChange, modal: false }}
          />
        ));

        await click(document.body);

        expect(handleOpenChange.mock.calls.length).toBe(1);
        expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
      });

      // Upstream skips these in jsdom; they pass here with the backdrop styled `position: fixed`.
      describe('clicks on user backdrop', () => {
        it('detects clicks on user backdrop', async () => {
          const handleOpenChange = vi.fn();

          render(() => (
            <TestDialogComponent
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
            <TestDialogComponent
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
          <TestDialogComponent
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
          <TestDialogComponent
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
              <TestDialogComponent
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
              <TestDialogComponent rootProps={{ modal: false, disablePointerDismissal }} />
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
          <TestDialogComponent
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
            <TestDialogComponent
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
                <TestDialogComponent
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
          <TestDialogComponent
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
          <TestDialogComponent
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
              <TestDialogComponent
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
              <TestDialogComponent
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

    describe('prop: modal', () => {
      it('makes other interactive elements on the page inert when a modal dialog is open', () => {
        render(() => <TestDialogComponent rootProps={{ defaultOpen: true, modal: true }} />);

        expect(screen.getByRole('presentation', { hidden: true })).not.toBe(null);
      });

      it('does not make other interactive elements on the page inert when a non-modal dialog is open', () => {
        render(() => <TestDialogComponent rootProps={{ defaultOpen: true, modal: false }} />);

        expect(screen.queryByRole('presentation')).toBe(null);
      });

      it('should render an internal backdrop when `true`', async () => {
        render(() => (
          <div>
            <TestDialogComponent rootProps={{ modal: true }} />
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
            <TestDialogComponent rootProps={{ modal: false }} />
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
          <TestDialogComponent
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

  describe('nested dialogs', () => {
    function NestedDialogs(props: { onParentOpenChange?: (open: boolean) => void }) {
      return (
        <Dialog.Root onOpenChange={(open) => props.onParentOpenChange?.(open)}>
          <Dialog.Trigger>Open parent</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup data-testid="parent">
              <Dialog.Root>
                <Dialog.Trigger>Open child</Dialog.Trigger>
                <Dialog.Portal>
                  <Dialog.Popup data-testid="child">
                    <Dialog.Close>Close child</Dialog.Close>
                  </Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      );
    }

    it('closes only the topmost dialog on Escape', async () => {
      const handleParentOpenChange = vi.fn();
      render(() => <NestedDialogs onParentOpenChange={handleParentOpenChange} />);

      await click(screen.getByRole('button', { name: 'Open parent' }));
      await click(screen.getByRole('button', { name: 'Open child' }));
      expect(screen.getByTestId('child')).not.toBe(null);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Close child' })).toHaveFocus());

      await keyboard('[Escape]');
      await waitFor(() => expect(screen.queryByTestId('child')).toBe(null));
      expect(screen.getByTestId('parent')).not.toBe(null);
      expect(handleParentOpenChange).toHaveBeenCalledTimes(1);

      await keyboard('[Escape]');
      await waitFor(() => expect(screen.queryByTestId('parent')).toBe(null));
      expect(handleParentOpenChange).toHaveBeenLastCalledWith(false);
    });

    it('returns focus to the nested trigger, then to the parent trigger', async () => {
      render(() => <NestedDialogs />);

      const parentTrigger = screen.getByRole('button', { name: 'Open parent' });
      await click(parentTrigger);
      const childTrigger = screen.getByRole('button', { name: 'Open child' });
      await click(childTrigger);

      await click(screen.getByRole('button', { name: 'Close child' }));
      await waitFor(() => expect(childTrigger).toHaveFocus());

      await keyboard('[Escape]');
      await waitFor(() => expect(parentTrigger).toHaveFocus());
    });

    it('does not close the parent on an outside press of the nested dialog', async () => {
      render(() => <NestedDialogs />);

      await click(screen.getByRole('button', { name: 'Open parent' }));
      await click(screen.getByRole('button', { name: 'Open child' }));

      const backdrops = Array.from(document.querySelectorAll('[role="presentation"]'));
      fireEvent.mouseDown(backdrops[backdrops.length - 1]);
      fireEvent.click(backdrops[backdrops.length - 1]);

      await waitFor(() => expect(screen.queryByTestId('child')).toBe(null));
      expect(screen.getByTestId('parent')).not.toBe(null);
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

  // Upstream skips these in jsdom. jsdom has no `Touch` constructor; plain touch-point objects
  // stand in for it.
  describe('touch outside press', () => {
    function createTouch(
      target: EventTarget,
      point: { clientX: number; clientY: number },
      identifier = 1,
    ) {
      return { identifier, target, ...point } as unknown as Touch;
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

    function renderTouchDialog(
      modal: boolean | 'trap-focus',
      handleOpenChange: (open: boolean, eventDetails: Dialog.Root.ChangeEventDetails) => void,
    ) {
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
    }

    async function expectClosesOnTouchTapOutside(modal: false | 'trap-focus') {
      const handleOpenChange = vi.fn();

      renderTouchDialog(modal, handleOpenChange);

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

      renderTouchDialog(false, handleOpenChange);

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

      renderTouchDialog(false, handleOpenChange);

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

      renderTouchDialog(false, handleOpenChange);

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

      renderTouchDialog(false, handleOpenChange);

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

  describe('scroll lock', () => {
    afterEach(() => {
      document.documentElement.removeAttribute('style');
      document.body.removeAttribute('style');
    });

    function isLocked() {
      return (
        document.documentElement.style.overflow === 'hidden' ||
        document.documentElement.style.overflowY === 'hidden' ||
        document.body.style.overflow === 'hidden' ||
        document.documentElement.hasAttribute('data-base-ui-scroll-locked')
      );
    }

    it('locks the page scroll while a modal dialog is open', async () => {
      render(() => <TestDialog />);
      expect(isLocked()).toBe(false);

      await click(screen.getByTestId('trigger'));
      expect(isLocked()).toBe(true);

      await click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(isLocked()).toBe(false));
    });

    it.each([{ modal: false as const }, { modal: 'trap-focus' as const }])(
      'does not lock the page scroll when modal=$modal',
      async ({ modal }) => {
        render(() => <TestDialog rootProps={{ modal }} />);
        await click(screen.getByTestId('trigger'));
        expect(screen.getByRole('dialog')).not.toBe(null);
        expect(isLocked()).toBe(false);
      },
    );
  });

  describe('prop: modal="trap-focus"', () => {
    it('traps focus but does not render an internal backdrop', async () => {
      render(() => (
        <>
          <TestDialog rootProps={{ modal: 'trap-focus' }} />
          <button>After</button>
        </>
      ));

      await click(screen.getByTestId('trigger'));
      const close = screen.getByRole('button', { name: 'Close' });
      await waitFor(() => expect(close).toHaveFocus());
      expect(screen.queryByRole('presentation')).toBe(null);

      // The page outside the popup is hidden from assistive technology while focus is trapped.
      expect(screen.getByRole('button', { name: 'After', hidden: true })).not.toBe(null);
      await user.tab();
      flush();
      expect(screen.getByRole('button', { name: 'After', hidden: true })).not.toHaveFocus();
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    });
  });

  describe('transitions', () => {
    it('keeps the popup mounted while its exit animation runs, then unmounts it', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      let finishAnimation: () => void = () => {};
      const animation = {
        finished: new Promise<void>((resolve) => {
          finishAnimation = resolve;
        }),
      };
      const handleOpenChangeComplete = vi.fn();
      const [open, setOpen] = signal(true);

      render(() => (
        <Dialog.Root
          open={open()}
          modal={false}
          onOpenChangeComplete={handleOpenChangeComplete}
        >
          <Dialog.Portal>
            <Dialog.Popup
              data-testid="popup"
              ref={(node: HTMLElement) => {
                (node as any).getAnimations = () =>
                  node.hasAttribute('data-ending-style') ? [animation] : [];
              }}
            />
          </Dialog.Portal>
        </Dialog.Root>
      ));

      setOpen(false);
      flush();
      const popup = screen.getByTestId('popup');
      await waitFor(() => expect(popup).toHaveAttribute('data-ending-style'));
      expect(popup).toHaveAttribute('data-closed');
      expect(handleOpenChangeComplete).not.toHaveBeenCalledWith(false);

      finishAnimation();
      await waitFor(() => expect(screen.queryByTestId('popup')).toBe(null));
      expect(handleOpenChangeComplete).toHaveBeenCalledWith(false);
    });
  });
});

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
};

function ContainedTriggerDialog(props: TestDialogProps) {
  return (
    <Dialog.Root {...props.rootProps}>
      <Show when={!props.omitTrigger}>
        <Dialog.Trigger data-testid="trigger">{props.triggerChildren ?? 'Open'}</Dialog.Trigger>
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

const TestDialog = ContainedTriggerDialog;

function DetachedTriggerDialog(props: Omit<TestDialogProps, 'omitTrigger'>) {
  const dialogHandle = Dialog.createHandle();

  return (
    <>
      <Dialog.Trigger data-testid="trigger" handle={dialogHandle}>
        {props.triggerChildren ?? 'Open'}
      </Dialog.Trigger>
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
      <Dialog.Trigger data-testid="trigger" handle={dialogHandle}>
        {props.triggerChildren ?? 'Open'}
      </Dialog.Trigger>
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

