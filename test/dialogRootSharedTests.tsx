// Port of packages/react/test/dialogRootSharedTests.tsx
// Lives in test/ like upstream (packages/react/test).
// Solid: `act` becomes `flush`; user events are followed by `flush()`.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { flush, render, screen, waitFor } from 'test-utils';
import type { Dialog } from '../src/dialog';
import type { AlertDialog } from '../src/alert-dialog';
import { REASONS } from '../src/internals/reasons';

type NumberPayload = { payload: number | undefined };

/**
 * Root behavior that Dialog and AlertDialog share. The alert mode only changes modality,
 * pointer dismissal and the popup role, so these cases run for both namespaces.
 *
 * Solid: there is no `render` in the config; the cases use `render` from 'test-utils'.
 */
export function dialogRootSharedTests(config: DialogRootSharedTestsConfig) {
  const { parts, popupRole } = config;
  // The namespaces share their parts' props; the casts keep the JSX below generic over both.
  const Root = parts.Root as typeof Dialog.Root;
  const Trigger = parts.Trigger as typeof Dialog.Trigger;
  const Portal = parts.Portal as typeof Dialog.Portal;
  const Popup = parts.Popup as typeof Dialog.Popup;
  const Close = parts.Close as typeof Dialog.Close;
  const createHandle = parts.createHandle as typeof Dialog.createHandle;

  const queryPopup = () => screen.queryByRole(popupRole);
  const user = userEvent.setup();
  async function click(element: Element) {
    await user.click(element);
    flush();
  }

  describe('Dialog root shared behavior', () => {
    describe('prop: onOpenChange', () => {
      it('reports the trigger and reason when opened by a trigger and closed by a close button', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <Root onOpenChange={handleOpenChange}>
            <Trigger>Open</Trigger>
            <Portal>
              <Popup>
                <Close>Close</Close>
              </Popup>
            </Portal>
          </Root>
        ));

        const trigger = screen.getByRole('button', { name: 'Open' });
        await click(trigger);

        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          1,
          true,
          expect.objectContaining({ reason: REASONS.triggerPress, trigger }),
        );

        await click(screen.getByRole('button', { name: 'Close' }));

        expect(handleOpenChange).toHaveBeenCalledTimes(2);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          2,
          false,
          expect.objectContaining({ reason: REASONS.closePress, trigger }),
        );
      });

      it('reports the trigger the popup was opened from for an Escape close', async () => {
        const handleOpenChange = vi.fn();

        render(() => (
          <Root onOpenChange={handleOpenChange}>
            <Trigger>Open A</Trigger>
            <Trigger>Open B</Trigger>
            <Portal>
              <Popup />
            </Portal>
          </Root>
        ));

        const triggerB = screen.getByRole('button', { name: 'Open B' });
        await click(triggerB);
        expect(queryPopup()).not.toBe(null);
        await user.keyboard('[Escape]');
        flush();

        expect(handleOpenChange).toHaveBeenCalledTimes(2);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          2,
          false,
          expect.objectContaining({ reason: REASONS.escapeKey, trigger: triggerB }),
        );
      });
    });

    describe('prop: actionsRef', () => {
      it('unmounts the popup when the `unmount` method is called', async () => {
        const actionsRef: { current: Dialog.Root.Actions | null } = { current: null };

        render(() => (
          <Root
            actionsRef={actionsRef}
            onOpenChange={(open, details) => {
              if (!open) {
                details.preventUnmountOnClose();
              }
            }}
          >
            <Trigger>Open</Trigger>
            <Portal>
              <Popup />
            </Portal>
          </Root>
        ));

        const trigger = screen.getByRole('button', { name: 'Open' });
        await click(trigger);
        expect(await screen.findByRole(popupRole)).toBeVisible();

        // A modal popup covers the trigger with its backdrop.
        trigger.click();
        flush();
        await waitFor(() => {
          expect(trigger).toHaveAttribute('aria-expanded', 'false');
        });
        expect(screen.getByRole(popupRole, { hidden: true })).toHaveAttribute('data-closed');

        actionsRef.current?.unmount();
        flush();

        await waitFor(() => {
          expect(screen.queryByRole(popupRole, { hidden: true })).toBe(null);
        });
      });

      it('clears manual unmount state after the `unmount` method is called', async () => {
        const actionsRef: { current: Dialog.Root.Actions | null } = { current: null };
        let shouldPreventUnmount = true;

        render(() => (
          <Root
            actionsRef={actionsRef}
            onOpenChange={(open, details) => {
              if (!open && shouldPreventUnmount) {
                shouldPreventUnmount = false;
                details.preventUnmountOnClose();
              }
            }}
          >
            <Trigger>Open</Trigger>
            <Portal>
              <Popup>
                <Close>Close</Close>
              </Popup>
            </Portal>
          </Root>
        ));

        const trigger = screen.getByRole('button', { name: 'Open' });
        await click(trigger);
        expect(await screen.findByRole(popupRole)).toBeVisible();

        await click(screen.getByRole('button', { name: 'Close' }));
        await waitFor(() => {
          expect(trigger).toHaveAttribute('aria-expanded', 'false');
        });
        expect(screen.getByRole(popupRole, { hidden: true })).toHaveAttribute('data-closed');

        actionsRef.current?.unmount();
        flush();
        await waitFor(() => {
          expect(screen.queryByRole(popupRole, { hidden: true })).toBe(null);
        });

        // The next close unmounts on its own again.
        await click(trigger);
        expect(await screen.findByRole(popupRole)).toBeVisible();

        await click(screen.getByRole('button', { name: 'Close' }));
        await waitFor(() => {
          expect(screen.queryByRole(popupRole, { hidden: true })).toBe(null);
        });
      });

      it('closes the popup when the `close` method is called', async () => {
        const actionsRef: { current: Dialog.Root.Actions | null } = { current: null };
        const handleOpenChange = vi.fn();

        render(() => (
          <Root defaultOpen actionsRef={actionsRef} onOpenChange={handleOpenChange}>
            <Portal>
              <Popup />
            </Portal>
          </Root>
        ));

        expect(screen.getByRole(popupRole)).toBeVisible();

        actionsRef.current?.close();
        flush();

        await waitFor(() => {
          expect(queryPopup()).toBe(null);
        });
        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          1,
          false,
          expect.objectContaining({ reason: REASONS.imperativeAction }),
        );
      });
    });

    describe('imperative actions on the handle', () => {
      it('opens with a payload set programmatically', async () => {
        const handle = createHandle<number>();
        render(() => (
          <div>
            <Trigger handle={handle} id="trigger-1" payload={1}>
              Trigger 1
            </Trigger>
            <Trigger handle={handle} id="trigger-2" payload={2}>
              Trigger 2
            </Trigger>
            <Root handle={handle}>
              {/* Solid: `payload` is a getter, read where it renders. */}
              {(state: NumberPayload) => (
                <Portal>
                  <Popup data-testid="content">{state.payload}</Popup>
                </Portal>
              )}
            </Root>
          </div>
        ));

        const trigger1 = screen.getByRole('button', { name: 'Trigger 1' });
        const trigger2 = screen.getByRole('button', { name: 'Trigger 2' });
        expect(queryPopup()).toBe(null);

        handle.openWithPayload(8);
        flush();
        await waitFor(() => {
          expect(queryPopup()).not.toBe(null);
        });

        expect(screen.getByTestId('content')).toHaveTextContent('8');
        expect(trigger1).toHaveAttribute('aria-expanded', 'false');
        expect(trigger2).toHaveAttribute('aria-expanded', 'false');

        handle.close();
        flush();
        await waitFor(() => {
          expect(queryPopup()).toBe(null);
        });
      });
    });
  });
}

export interface DialogRootSharedTestsConfig {
  /**
   * The component namespace to test.
   */
  parts: typeof Dialog | typeof AlertDialog;
  /**
   * The `role` of the popup element.
   */
  popupRole: 'dialog' | 'alertdialog';
}
